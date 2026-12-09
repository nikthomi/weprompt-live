'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from 'react'
import { Stage } from '@/components/Stage'
import { BoardEditor } from '@/components/board/BoardEditor'
import { useCountdown } from '@/lib/clock'
import { ExportPng, pngName } from '@/components/ExportPng'
import { PresentationWindowButton } from '@/components/PresentationWindowButton'
import { FloatingPortal, useFloatingWindow, usePipSupported } from '@/components/FloatingControl'
import { LaunchHint } from '@/components/LaunchHint'
import { StatusTag } from '@/components/StatusTag'
import { createClient } from '@/lib/supabase/browser'
import { throttle, useLiveChannel } from '@/lib/realtime'
import { addTeacherWords, removeTeacherWord } from '../../../actions'
import { typeLabel, type OpenItem, type Question, type Session, type Snapshot, type WordResult } from '@/lib/types'

/** Fragen, die die Kursleitung selbst füllt (Leinwand, Kursleitungs-Wortwolke). */
function isManual(q: Pick<Question, 'type' | 'config'>) {
  return q.type === 'board' || (q.type === 'wordcloud' && Boolean(q.config.teacherOnly))
}

type Step = { label: string; hint: string; run: () => void }

type Patch = Partial<Pick<Session, 'status' | 'current_question_id' | 'voting_open' | 'results_visible' | 'show_qr'>> & { reveal?: boolean; leaderboard?: boolean }

export function LiveControl({ session, questions, initial, joinUrl, joinLabel, presentUrl }: {
  session: Session
  questions: Question[]
  initial: Snapshot
  joinUrl: string
  joinLabel: string
  presentUrl: string
}) {
  const router = useRouter()
  const supabase = useMemo(() => createClient(), [])
  const [snap, setSnap] = useState(initial)
  const [error, setError] = useState<string | null>(null)
  const [pending, start] = useTransition()
  const stageRef = useRef<HTMLDivElement>(null)
  const actionsRef = useRef<HTMLDetailsElement>(null)
  const pipSupported = usePipSupported()
  const { pipWindow, open: openFloating, close: closeFloating } = useFloatingWindow()

  const load = useCallback(async () => {
    const { data } = await supabase.rpc('live_admin_snapshot', { p_session_id: session.id })
    if (data) setSnap(prev => ((data as Snapshot).version < prev.version ? prev : (data as Snapshot)))
  }, [supabase, session.id])
  const loadThrottled = useMemo(() => throttle(load, 700), [load])

  const connection = useLiveChannel({
    client: () => supabase,
    topics: [`live:${session.id}`, `live-results:${session.id}`],
    handlers: { state: () => load(), response: () => loadThrottled() },
    onResync: load,
    fallbackMs: 3000,
  })

  // Frage wurde in einem anderen Tab hinzugefügt oder aktiviert: Liste neu laden.
  useEffect(() => {
    if (snap.question && !questions.some(q => q.id === snap.question!.id)) router.refresh()
  }, [snap.question, questions, router])

  const update = useCallback((patch: Patch) => {
    setError(null)
    start(async () => {
      const { error } = await supabase.from('live_sessions').update(patch).eq('id', session.id)
      if (error) setError('Das hat nicht geklappt. Prüfe die Verbindung und versuche es nochmals.')
      await load()
    })
  }, [supabase, session.id, load])

  // Alle Antworten löschen und zurück auf Entwurf, z. B. nach einem Probedurchlauf.
  const reset = useCallback(() => {
    if (!confirm('Session zurücksetzen? Alle Antworten und Teilnehmenden werden gelöscht, die Session steht wieder auf Entwurf. Fragen und vorbereitete Kategorien bleiben. Das lässt sich nicht rückgängig machen.')) return
    setError(null)
    start(async () => {
      const { error } = await supabase.rpc('live_reset_session', { p_session_id: session.id })
      if (error) setError('Zurücksetzen fehlgeschlagen. Prüfe die Verbindung und versuche es nochmals.')
      await load()
    })
  }, [supabase, session.id, load])

  const index = questions.findIndex(q => q.id === snap.question?.id)
  const isLive = snap.status === 'live'
  const qType = snap.question?.type
  const isQuiz = qType === 'quiz'
  const isBoard = qType === 'board'
  const hasQuiz = questions.some(q => q.type === 'quiz')
  const board = snap.leaderboard
  const showPodium = useCallback(() => update({ leaderboard: true, show_qr: false }), [update])

  // Quiz: bei Zeitablauf automatisch auflösen.
  // Ist die Mini-Steuerung offen, liegt dieses Fenster meist verdeckt im Hintergrund:
  // Zeitgeber dann im sichtbaren Mini-Fenster laufen lassen, sonst drosselt der Browser sie.
  const left = useCountdown(isQuiz && !snap.reveal ? snap.deadline : null, snap.serverNow, pipWindow)
  const autoRevealed = useRef<string | null>(null)
  useEffect(() => {
    if (!isQuiz || snap.reveal || left !== 0 || !snap.question) return
    if (autoRevealed.current === `${snap.question.id}:${snap.deadline}`) return
    autoRevealed.current = `${snap.question.id}:${snap.deadline}`
    const w = pipWindow ?? window
    const t = w.setTimeout(() => update({ reveal: true }), 400)
    return () => w.clearTimeout(t)
  }, [isQuiz, snap.reveal, left, snap.question, snap.deadline, update, pipWindow])

  // Leinwand und Wortwolke der Kursleitung: Handys bleiben zu, Inhalt sofort sichtbar, nie ein QR-Code.
  const activate = useCallback((q: Question) => {
    const manual = isManual(q)
    update({
      status: 'live', current_question_id: q.id, voting_open: !manual,
      results_visible: manual || session.auto_show_results, show_qr: false,
    })
  }, [update, session.auto_show_results])
  const teacherOnly = qType === 'wordcloud' && Boolean(snap.question?.config.teacherOnly)
  const manualNow = teacherOnly || isBoard
  // Nur Fragen, die die Kursleitung selbst füllt: kein Warteraum mit QR-Code, Start direkt bei Frage 1.
  const noJoin = questions.length > 0 && questions.every(isManual)
  const startSession = useCallback(() => {
    if (noJoin) activate(questions[0])
    else update({ status: 'live', current_question_id: null, show_qr: false })
  }, [noJoin, activate, questions, update])

  const endSession = useCallback(() => {
    if (confirm('Session beenden? Teilnehmende sehen danach «Danke fürs Mitmachen».')) update({ status: 'ended' })
  }, [update])

  // Ein Knopf «Weiter» macht immer den nächsten sinnvollen Schritt:
  // Warteraum → Frage (Abstimmung offen) → Ergebnis → nächste Frage … → Auswertung → Ende.
  const nextQuestion = questions[index + 1]
  const forward: Step = nextQuestion
    ? { label: index < 0 ? 'Erste Frage' : 'Nächste Frage', hint: `Frage ${index + 2}: ${nextQuestion.title}`, run: () => activate(nextQuestion) }
    : hasQuiz && !board
      ? { label: 'Auswertung zeigen', hint: 'Siegerpodest mit Platz 1 bis 3', run: showPodium }
      : { label: 'Session beenden', hint: 'Teilnehmende sehen «Danke fürs Mitmachen»', run: endSession }
  let step: Step
  if (!isLive) step = { label: snap.status === 'ended' ? 'Wieder öffnen' : 'Session starten', hint: noJoin ? 'Der Beamer zeigt direkt die erste Frage, ohne QR-Code' : 'Der Beamer zeigt den QR-Code zum Beitreten', run: startSession }
  else if (board) step = { label: 'Session beenden', hint: 'Teilnehmende sehen «Danke fürs Mitmachen»', run: endSession }
  else if (isQuiz && !snap.reveal) step = { label: 'Auflösen', hint: 'Abstimmung schliesst, die richtige Antwort erscheint', run: () => update({ reveal: true }) }
  else if (snap.question && !isBoard && !teacherOnly && snap.votingOpen) step = { label: 'Ergebnis zeigen', hint: 'Abstimmung schliesst, das Ergebnis erscheint auf dem Beamer', run: () => update({ voting_open: false, results_visible: true }) }
  else step = forward

  const responsesText = `${snap.responses} ${snap.responses === 1 ? 'Antwort' : 'Antworten'}`
  const nowShowing = !isLive
    ? (snap.status === 'ended' ? 'Die Session ist beendet.' : 'Die Session ist noch nicht gestartet.')
    : board ? 'Jetzt auf dem Beamer: Siegerpodest'
    : !snap.question ? `Jetzt auf dem Beamer: Warteraum mit QR-Code · ${snap.participants} ${snap.participants === 1 ? 'Person' : 'Personen'} beigetreten`
    : `Jetzt: Frage ${index + 1} von ${questions.length} · ` + (
      isBoard ? 'Leinwand'
      : teacherOnly ? 'Wortwolke, du erfasst die Begriffe'
      : isQuiz ? (snap.reveal ? `Aufgelöst · ${responsesText}` : `${left !== null && left > 0 ? `Noch ${Math.ceil(left)} s` : left === 0 ? 'Zeit abgelaufen' : 'Ohne Timer'} · ${responsesText}`)
      : `${snap.votingOpen ? 'Abstimmung offen' : 'Abstimmung geschlossen'}${snap.resultsVisible ? ', Ergebnis sichtbar' : ''} · ${responsesText}`)

  // «Live steuern» in der Übersicht startet eine Entwurfs-Session gleich mit.
  const autoStarted = useRef(false)
  useEffect(() => {
    if (autoStarted.current || snap.status !== 'draft') return
    if (new URLSearchParams(window.location.search).get('start') !== '1') return
    autoStarted.current = true
    router.replace(`/admin/sessions/${session.id}/live`)
    const t = setTimeout(startSession, 0)
    return () => clearTimeout(t)
  }, [snap.status, router, session.id, startSession])
  const prev = useCallback(() => {
    if (board) return update({ leaderboard: false })
    const q = questions[index - 1]
    if (q) activate(q)
    else if (index === 0 && !noJoin) update({ current_question_id: null })
  }, [questions, index, activate, update, board, noJoin])

  // Tastatur: Leertaste oder → = Weiter, ← = Zurück, O = Abstimmung, E = Ergebnisse, Q = QR-Code.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      if (t.closest('input, textarea, select, [contenteditable], [data-board]') || e.metaKey || e.ctrlKey || e.altKey || !isLive) return
      if (e.key === ' ' && t.closest('button, a, summary')) return
      if (e.key === 'ArrowRight' || e.key === ' ') { e.preventDefault(); step.run() }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); prev() }
      else if (snap.question && (e.key === 'o' || e.key === 'O')) update({ voting_open: !snap.votingOpen })
      else if (snap.question && (e.key === 'e' || e.key === 'E')) update(isQuiz ? { reveal: true } : { results_visible: !snap.resultsVisible })
      else if ((e.key === 'q' || e.key === 'Q') && !manualNow) update({ show_qr: !snap.showQr })
      else if (hasQuiz && (e.key === 'a' || e.key === 'A')) update({ leaderboard: !board })
    }
    window.addEventListener('keydown', onKey)
    pipWindow?.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      pipWindow?.removeEventListener('keydown', onKey)
    }
  }, [isLive, isQuiz, manualNow, step, prev, update, snap.question, snap.votingOpen, snap.resultsVisible, snap.showQr, hasQuiz, board, pipWindow])

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <Link href={`/admin/sessions/${session.id}`} className="t-small underline underline-offset-4">← Fragen bearbeiten</Link>
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <h1 className="t-h2 [overflow-wrap:anywhere]">{session.title}</h1>
            <StatusTag status={snap.status} />
          </div>
          <p className="t-small mt-1 text-gray" aria-live="polite">
            Code {snap.code} · {snap.participants} {snap.participants === 1 ? 'Person' : 'Personen'} beigetreten
            {connection === 'live' ? '' : connection === 'offline' ? ' · Verbindung unterbrochen, Daten werden abgefragt' : ' · verbinde …'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <PresentationWindowButton url={presentUrl} label="Präsentation" className="rounded-full px-4 py-2 font-[family-name:var(--font-brand)] text-[15px] font-semibold transition-colors hover:bg-white" />
          {pipSupported ? (
            <button type="button" onClick={pipWindow ? closeFloating : openFloating} aria-pressed={Boolean(pipWindow)}
              title="Kleine Steuerung, die immer im Vordergrund bleibt. Für ClickShare und andere Fensterfreigaben: Die Präsentation bleibt sichtbar und läuft weiter."
              className={`rounded-full px-4 py-2 font-[family-name:var(--font-brand)] text-[15px] font-semibold transition-colors ${pipWindow ? 'bg-black text-white' : 'hover:bg-white'}`}>
              {pipWindow ? 'Mini-Steuerung schliessen' : 'Mini-Steuerung'}
            </button>
          ) : null}
          <details ref={actionsRef} className="relative">
            <summary className="flex h-10 w-10 cursor-pointer list-none items-center justify-center rounded-full font-bold tracking-[0.14em] transition-colors hover:bg-white [&::-webkit-details-marker]:hidden" aria-label="Weitere Aktionen">
              <span aria-hidden>•••</span>
            </summary>
            <div className="absolute right-0 top-12 z-20 min-w-52 rounded-[16px] border border-black/15 bg-white p-2">
              <button type="button" className="w-full rounded-[10px] px-3 py-2 text-left text-[15px] font-semibold hover:bg-mist disabled:opacity-50" disabled={pending}
                onClick={() => { actionsRef.current?.removeAttribute('open'); reset() }}>
                Session zurücksetzen
              </button>
              {isLive ? (
                <button type="button" className="mt-1 w-full border-t border-black/10 px-3 pb-2 pt-3 text-left text-[15px] font-semibold text-coral hover:bg-mist disabled:opacity-50" disabled={pending}
                  onClick={() => {
                    actionsRef.current?.removeAttribute('open')
                    endSession()
                  }}>
                  Session beenden
                </button>
              ) : null}
            </div>
          </details>
        </div>
      </div>

      <LaunchHint />
      {pipWindow ? (
        <FloatingPortal win={pipWindow}>
          <MiniControl nowShowing={nowShowing} step={step} pending={pending} error={error}
            backDisabled={pending || !isLive || (index < 0 && !board) || (noJoin && index === 0)} onBack={prev} />
        </FloatingPortal>
      ) : null}
      {error ? <p role="alert" className="rounded-[16px] bg-white px-4 py-3 ring-2 ring-coral">{error}</p> : null}

      <div className="grid items-start gap-6 xl:grid-cols-[320px_minmax(0,1fr)]">
        <nav aria-label="Fragen" className="panel order-2 !p-3 xl:order-1">
          <p className="wp-label px-3 pb-2 pt-1">Fragen</p>
          {questions.length === 0 ? <p className="t-small px-3 pb-3">Keine aktiven Fragen. Lege zuerst Fragen an.</p> : null}
          <ol className="flex flex-col gap-1">
            {questions.map((q, i) => {
              const current = q.id === snap.question?.id
              return (
                <li key={q.id}>
                  <button type="button" disabled={pending} onClick={() => activate(q)} aria-current={current ? 'step' : undefined}
                    className={`flex w-full items-center gap-3 rounded-[14px] px-3 py-2.5 text-left transition-colors ${current ? 'bg-amber' : 'hover:bg-mist'}`}>
                    <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full font-[family-name:var(--font-brand)] text-[15px] font-semibold ${current ? 'bg-black text-white' : 'bg-mist'}`}>{i + 1}</span>
                    <span className="min-w-0">
                      <span className="block truncate font-[family-name:var(--font-brand)] text-[16px] font-semibold">{q.title}</span>
                      <span className={`block text-[13px] ${current ? 'text-black/75' : 'text-gray'}`}>{typeLabel(q.type)}</span>
                    </span>
                  </button>
                </li>
              )
            })}
          </ol>
          {hasQuiz ? (
            <button type="button" disabled={pending || !isLive} onClick={() => update({ leaderboard: !board })} aria-pressed={board}
              className={`mt-1 flex w-full items-center gap-3 rounded-[14px] px-3 py-2.5 text-left transition-colors disabled:opacity-50 ${board ? 'bg-amber' : 'hover:bg-mist'}`}>
              <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${board ? 'bg-black text-white' : 'bg-mist'}`} aria-hidden>
                <svg viewBox="0 0 24 24" className="h-4 w-4" fill="currentColor"><path d="M9 4h6v16H9zM2 11h6v9H2zM16 14h6v6h-6z" /></svg>
              </span>
              <span className="min-w-0">
                <span className="block font-[family-name:var(--font-brand)] text-[16px] font-semibold">Auswertung</span>
                <span className={`block text-[13px] ${board ? 'text-black/75' : 'text-gray'}`}>Siegerpodest mit Platz 1 bis 3</span>
              </span>
            </button>
          ) : null}
        </nav>

        <div className="order-1 flex min-w-0 flex-col gap-4 xl:order-2">
          <div className="panel flex flex-col gap-5">
            <div className="flex flex-wrap items-center gap-3">
              <button type="button" className="wp-btn-quiet" disabled={pending || !isLive || (index < 0 && !board) || (noJoin && index === 0)} onClick={prev} aria-keyshortcuts="ArrowLeft">← Zurück</button>
              <button type="button" className="wp-btn wp-btn-primary" disabled={pending} onClick={step.run} aria-keyshortcuts="ArrowRight Space">
                {step.label} →
              </button>
              <p className="t-small min-w-0 flex-1 text-gray">{step.hint}</p>
            </div>
            <p className="font-[family-name:var(--font-brand)] text-[16px] font-semibold tabular-nums" aria-live="polite">{nowShowing}</p>
            <details className="border-t border-mist pt-4">
              <summary className="t-small cursor-pointer text-gray">Feinsteuerung</summary>
              <div className="mt-4 flex flex-wrap gap-x-8 gap-y-3">
                {isBoard || teacherOnly ? null : (
                  <Switch on={snap.votingOpen && left !== 0} disabled={pending || !snap.question} onClick={() => update({ voting_open: !(snap.votingOpen && left !== 0) })} keys="O">
                    {isQuiz ? 'Abstimmung offen (startet den Timer neu)' : 'Abstimmung offen'}
                  </Switch>
                )}
                {isQuiz || isBoard || teacherOnly ? null : (
                  <Switch on={snap.resultsVisible} disabled={pending || !snap.question} onClick={() => update({ results_visible: !snap.resultsVisible })} keys="E">
                    Ergebnisse auf dem Beamer
                  </Switch>
                )}
                {manualNow || noJoin ? null : (
                  <Switch on={snap.showQr} disabled={pending || !isLive} onClick={() => update({ show_qr: !snap.showQr })} keys="Q">
                    QR-Code gross auf dem Beamer
                  </Switch>
                )}
              </div>
              <p className="t-small mt-4 text-gray">
                Tastatur: Leertaste oder → Weiter · ← Zurück · O Abstimmung · {isQuiz ? 'E Auflösen' : 'E Ergebnisse'} {manualNow || noJoin ? '' : ' · Q QR-Code'}{hasQuiz ? ' · A Auswertung' : ''}
              </p>
            </details>
          </div>

          {qType === 'wordcloud' && snap.question && isLive ? (
            <TeacherWords key={snap.question.id} questionId={snap.question.id} teacherOnly={teacherOnly} onChange={load} />
          ) : null}

          {isBoard && snap.question ? (
            <div className="panel">
              <p className="wp-label mb-3">Leinwand – erscheint genau so auf dem Beamer</p>
              <BoardEditor key={snap.question.id} questionId={snap.question.id} />
            </div>
          ) : null}

          <div className={`panel !p-3 ${isBoard ? 'hidden' : ''}`}>
            <div className="flex items-center justify-between gap-3 px-2 pb-3 pt-1">
              <p className="wp-label">So sieht es auf dem Beamer aus</p>
              {snap.question ? <ExportPng target={stageRef} filename={pngName(session.title, `frage-${index + 1}`)} /> : null}
            </div>
            <div ref={stageRef} className="aspect-video w-full overflow-hidden rounded-[14px]">
              <Stage snap={snap} joinUrl={joinUrl} joinLabel={joinLabel} />
            </div>
          </div>

          {snap.question && snap.results ? (
            <Moderation snap={snap} />
          ) : null}
        </div>
      </div>
    </div>
  )
}

/**
 * Begriffe selbst erfassen: Enter schickt ab, Komma trennt mehrere Begriffe.
 * Bei «nur Kursleitung» die Hauptbedienung, sonst eine Ergänzung zu den Handys.
 */
function TeacherWords({ questionId, teacherOnly, onChange }: { questionId: string; teacherOnly: boolean; onChange: () => void }) {
  const [text, setText] = useState('')
  const [last, setLast] = useState<string[]>([])
  const [error, setError] = useState<string | null>(null)
  const [pending, start] = useTransition()
  const inputRef = useRef<HTMLInputElement>(null)
  const id = `tw-${questionId}`

  function add() {
    const value = text
    if (!value.trim() || pending) return
    setError(null)
    start(async () => {
      const r = await addTeacherWords(questionId, value)
      if (r.error) { setError(r.error); return }
      setLast(value.split(/[,;\n]/).map(w => w.replace(/\s+/g, ' ').trim()).filter(Boolean))
      setText('')
      onChange()
      inputRef.current?.focus()
    })
  }
  function undo() {
    const words = last
    if (!words.length) return
    setError(null)
    start(async () => {
      for (const w of words) {
        const r = await removeTeacherWord(questionId, w)
        if (r.error) { setError(r.error); break }
      }
      setLast([])
      onChange()
      inputRef.current?.focus()
    })
  }

  return (
    <section className={`panel flex flex-col gap-3 ${teacherOnly ? 'ring-2 ring-amber' : ''}`} aria-labelledby={`${id}-h`}>
      <h2 id={`${id}-h`} className="t-h3">{teacherOnly ? 'Begriffe erfassen' : 'Begriff selbst ergänzen'}</h2>
      <form className="flex flex-wrap gap-2" onSubmit={e => { e.preventDefault(); add() }}>
        <label htmlFor={id} className="sr-only">Begriff</label>
        <input id={id} ref={inputRef} className="wp-input min-w-0 flex-1" value={text} maxLength={400} autoFocus={teacherOnly} autoComplete="off"
          placeholder="Begriff eintippen, Enter" onChange={e => { setText(e.target.value); setError(null) }} />
        <button type="submit" className="wp-btn wp-btn-primary" disabled={pending || !text.trim()}>Hinzufügen</button>
      </form>
      <p className="t-small text-gray">Mehrere Begriffe mit Komma trennen. Gleiche Begriffe nochmals eingeben, damit sie grösser werden.</p>
      {last.length ? (
        <p className="t-small" role="status">
          Hinzugefügt: {last.join(', ')} ·{' '}
          <button type="button" className="underline underline-offset-4" disabled={pending} onClick={undo}>Rückgängig</button>
        </p>
      ) : null}
      {error ? <p role="alert" className="t-small text-coral">{error}</p> : null}
    </section>
  )
}

/** Inhalt der schwebenden Mini-Steuerung: Stand, Zurück, Weiter. Tastenkürzel gelten auch hier. */
function MiniControl({ nowShowing, step, pending, error, backDisabled, onBack }: {
  nowShowing: string; step: Step; pending: boolean; error: string | null; backDisabled: boolean; onBack: () => void
}) {
  return (
    <div className="flex flex-col gap-3">
      <p className="font-[family-name:var(--font-brand)] text-[15px] font-semibold leading-snug tabular-nums" aria-live="polite">{nowShowing}</p>
      <div className="flex items-center gap-2">
        <button type="button" className="wp-btn-quiet" disabled={backDisabled} onClick={onBack} aria-keyshortcuts="ArrowLeft">←</button>
        <button type="button" className="wp-btn wp-btn-primary flex-1 justify-center" disabled={pending} onClick={step.run} aria-keyshortcuts="ArrowRight Space">
          {step.label} →
        </button>
      </div>
      <p className="t-small text-gray">{step.hint}</p>
      {error ? <p role="alert" className="t-small text-coral">{error}</p> : null}
    </div>
  )
}

/** Ein/Aus-Schalter mit Beschriftung: ruhiger als gefüllte Buttons, Zustand auf einen Blick. */
function Switch({ on, children, keys, ...rest }: { on: boolean; children: React.ReactNode; keys: string; disabled?: boolean; onClick: () => void }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-keyshortcuts={keys}
      className="group inline-flex items-center gap-3 text-left disabled:cursor-default disabled:opacity-45" {...rest}>
      <span className={`relative h-[26px] w-[44px] shrink-0 rounded-full transition-colors ${on ? 'bg-black' : 'bg-black/20'}`} aria-hidden>
        <span className={`absolute top-[3px] h-5 w-5 rounded-full bg-white transition-[left] duration-200 ${on ? 'left-[21px]' : 'left-[3px]'}`} />
      </span>
      <span className="font-[family-name:var(--font-brand)] text-[16px] font-semibold">{children}</span>
    </button>
  )
}

/** Moderation: offene Antworten freigeben/ausblenden/löschen, Wörter der Wortwolke ausblenden. */
function Moderation({ snap }: { snap: Snapshot }) {
  const supabase = useMemo(() => createClient(), [])
  const [busy, setBusy] = useState<string | null>(null)
  const r = snap.results
  if (!r || !snap.question) return null

  async function setStatus(item: OpenItem, status: OpenItem['status']) {
    setBusy(item.id)
    await supabase.from('live_responses').update({ status }).eq('id', item.id)
    setBusy(null)
  }
  async function remove(item: OpenItem) {
    if (!confirm('Antwort endgültig löschen?')) return
    setBusy(item.id)
    await supabase.from('live_responses').delete().eq('id', item.id)
    setBusy(null)
  }
  async function toggleWord(w: WordResult) {
    setBusy(w.key)
    if (w.hidden) await supabase.from('live_hidden_words').delete().eq('question_id', snap.question!.id).eq('word_key', w.key)
    else await supabase.from('live_hidden_words').insert({ question_id: snap.question!.id, word_key: w.key })
    setBusy(null)
  }

  if (r.type === 'open') {
    const pending = r.items.filter(i => i.status === 'pending').length
    return (
      <section className="panel" aria-labelledby="mod-h">
        <h2 id="mod-h" className="t-h3">Antworten moderieren</h2>
        <p className="t-small mt-1 text-gray">
          {r.items.length} {r.items.length === 1 ? 'Antwort' : 'Antworten'}{pending ? ` · ${pending} warten auf Freigabe` : ''}
        </p>
        {r.items.length === 0 ? <p className="t-body mt-4">Noch keine Antworten.</p> : null}
        <ul className="mt-4 flex flex-col gap-2">
          {r.items.map(item => (
            <li key={item.id} className={`flex flex-wrap items-center gap-3 rounded-[14px] px-4 py-3 ${item.status === 'pending' ? 'bg-amber' : 'bg-mist'} ${item.status === 'hidden' ? 'opacity-60' : ''}`}>
              <p className="min-w-0 flex-1 [overflow-wrap:anywhere]">{item.status === 'hidden' ? <s>{item.text}</s> : item.text}</p>
              <span className="flex gap-2">
                {item.status !== 'visible' ? (
                  <button type="button" className="wp-btn-quiet" disabled={busy === item.id} onClick={() => setStatus(item, 'visible')}>{item.status === 'pending' ? 'Freigeben' : 'Einblenden'}</button>
                ) : (
                  <button type="button" className="wp-btn-quiet" disabled={busy === item.id} onClick={() => setStatus(item, 'hidden')}>Ausblenden</button>
                )}
                <button type="button" className="wp-btn-quiet" disabled={busy === item.id} onClick={() => remove(item)}>Löschen</button>
              </span>
            </li>
          ))}
        </ul>
      </section>
    )
  }

  if (r.type === 'wordcloud') {
    return (
      <section className="panel" aria-labelledby="mod-h">
        <h2 id="mod-h" className="t-h3">Begriffe</h2>
        <p className="t-small mt-1 text-gray">Antippen blendet einen Begriff auf dem Beamer aus oder wieder ein.</p>
        {r.words.length === 0 ? <p className="t-body mt-4">Noch keine Begriffe.</p> : null}
        <ul className="mt-4 flex flex-wrap gap-2">
          {r.words.map(w => (
            <li key={w.key}>
              <button type="button" disabled={busy === w.key} onClick={() => toggleWord(w)} aria-pressed={!w.hidden}
                className={`rounded-full px-4 py-1.5 text-[15px] font-semibold transition-colors ${w.hidden ? 'bg-white text-gray line-through ring-1 ring-black/20' : 'bg-mist hover:bg-amber'}`}>
                {w.text} <span className="font-medium text-gray">{w.count}</span>
              </button>
            </li>
          ))}
        </ul>
      </section>
    )
  }
  return null
}
