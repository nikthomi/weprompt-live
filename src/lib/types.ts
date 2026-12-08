// Gemeinsame Typen für Fragen, Zustand und Ergebnisse.
// Die Formen entsprechen den JSON-Rückgaben der SQL-Funktionen in der Migration.

export type QuestionType = 'wordcloud' | 'choice' | 'yesno' | 'scale' | 'open' | 'quiz' | 'board'

export type ChoiceOption = { id: string; label: string }

export type QuestionConfig = {
  // choice
  options?: ChoiceOption[]
  multiple?: boolean
  maxChoices?: number
  // scale
  min?: number
  max?: number
  minLabel?: string
  maxLabel?: string
  // wordcloud
  maxWords?: number
  /** Wortwolke: nur die Kursleitung erfasst Begriffe, ohne QR-Code und ohne Handys. */
  teacherOnly?: boolean
  // open
  maxLength?: number
  moderation?: boolean
  // quiz
  /** Quiz: ID der richtigen Antwort (yes/no oder eine ID aus options). */
  correct?: string
  /** Ältere Quizfragen: Beschriftung der zwei Antworten yes/no, z. B. «Echt» und «KI». */
  labels?: { yes: string; no: string }
  seconds?: number
  imageUrl?: string
}

export type Question = {
  id: string
  session_id: string
  position: number
  type: QuestionType
  title: string
  description: string | null
  config: QuestionConfig
  enabled: boolean
}

export type SessionStatus = 'draft' | 'live' | 'ended' | 'archived'

export type Session = {
  id: string
  code: string
  present_token: string
  title: string
  description: string | null
  event_date: string | null
  status: SessionStatus
  current_question_id: string | null
  voting_open: boolean
  results_visible: boolean
  show_qr: boolean
  auto_show_results: boolean
  state_version: number
  started_at: string | null
  ended_at: string | null
  created_at: string
}

export type PublicQuestion = {
  id: string
  type: QuestionType
  title: string
  description: string | null
  config: QuestionConfig
  number: number
  total: number
}

/** Was Teilnehmende und der Beamer über eine Session wissen dürfen. */
export type PublicState = {
  sessionId: string
  code: string
  title: string
  status: SessionStatus
  votingOpen: boolean
  resultsVisible: boolean
  showQr: boolean
  /** Quiz: Lösung wird gezeigt. */
  reveal: boolean
  /** Quiz: Auswertung (Podest) läuft. */
  leaderboard: boolean
  /** Die Session enthält Quizfragen: Teilnehmende wählen Name und Avatar. */
  hasQuiz: boolean
  /** Nur Fragen, die die Kursleitung selbst füllt: nie Code oder QR-Code auf dem Beamer. */
  noJoin?: boolean
  /** Quiz mit Timer: Ende der Antwortzeit (ms seit 1970, Serveruhr). */
  deadline: number | null
  /** Serveruhr beim Erstellen der Meldung, um die Uhr des Geräts abzugleichen. */
  serverNow: number
  version: number
  question: PublicQuestion | null
}

export type Profile = { name: string; avatar: string }
export type MyRank = { rank: number; points: number; correct: number; players: number }

export type JoinState = PublicState & {
  answered: boolean
  myAnswer?: AnswerValue | null
  /** undefined = noch nicht vom Server geladen, null = noch kein Name gewählt. */
  profile?: Profile | null
  me?: MyRank | null
}

export type RankEntry = { rank: number; name: string; avatar: string; points: number; correct: number }
export type Ranking = { total: number; players: number; top: RankEntry[] }

export type WordResult = { key: string; text: string; count: number; hidden: boolean }
export type OpenItem = { id: string; text: string; status: 'visible' | 'pending' | 'hidden'; at: string }
export type BoardItem = { id: string; kind: 'word' | 'category'; text: string; x: number; y: number; w: number | null; h: number | null; size: number }

export type Results =
  | { type: 'choice' | 'yesno' | 'quiz'; respondents: number; counts: Record<string, number> }
  | { type: 'scale'; respondents: number; distribution: Record<string, number>; average: number | null }
  | { type: 'wordcloud'; respondents: number; words: WordResult[] }
  | { type: 'open'; respondents: number; items: OpenItem[] }
  | { type: 'board'; respondents: number; items: BoardItem[] }

export type Snapshot = PublicState & {
  participants: number
  responses: number
  results: Results | null
  /** Warteraum: wer schon Name und Avatar gewählt hat (nur bei Sessions mit Quiz). */
  lobby?: Profile[] | null
  /** Auswertung: Rangliste (nur während leaderboard). */
  ranking?: Ranking | null
}

export type AnswerValue =
  | { options: string[] }
  | { value: number }
  | { words: string[] }
  | { text: string }

export const QUESTION_TYPES: { type: QuestionType; label: string; hint: string }[] = [
  { type: 'wordcloud', label: 'Wortwolke', hint: 'Begriffe sammeln, häufige erscheinen grösser.' },
  { type: 'choice', label: 'Multiple Choice', hint: 'Antwortmöglichkeiten vorgeben, Balkendiagramm.' },
  { type: 'yesno', label: 'Ja/Nein', hint: 'Schnelle Abstimmung mit zwei Optionen.' },
  { type: 'scale', label: 'Skala', hint: 'Bewertung von 1 bis 5 oder 1 bis 10.' },
  { type: 'open', label: 'Offene Frage', hint: 'Kurze Textantworten als Karten.' },
  { type: 'quiz', label: 'Quiz', hint: 'Wie Kahoot: 2 bis 6 Antworten, eine richtig. Mit Timer, Bild und Auflösung.' },
  { type: 'board', label: 'Manuelle Wortwolke', hint: 'Du schreibst Begriffe auf und ordnest sie in Kategorien.' },
]

export const typeLabel = (t: QuestionType) => QUESTION_TYPES.find(x => x.type === t)?.label ?? t

export const YES_NO: ChoiceOption[] = [{ id: 'yes', label: 'Ja' }, { id: 'no', label: 'Nein' }]
export const QUIZ: ChoiceOption[] = [{ id: 'yes', label: 'Richtig' }, { id: 'no', label: 'Falsch' }]

/** Optionen einer Auswahlfrage (Ja/Nein hat feste Optionen). */
export function optionsOf(type: QuestionType, config: QuestionConfig): ChoiceOption[] {
  if (type === 'yesno') return YES_NO
  if (type === 'quiz') {
    if (config.options && config.options.length >= 2) return config.options
    return [{ id: 'yes', label: config.labels?.yes || QUIZ[0].label }, { id: 'no', label: config.labels?.no || QUIZ[1].label }]
  }
  return config.options ?? []
}

export function defaultConfig(type: QuestionType): QuestionConfig {
  switch (type) {
    case 'wordcloud': return { maxWords: 3 }
    case 'choice': return { options: [{ id: 'a', label: '' }, { id: 'b', label: '' }], multiple: false }
    case 'scale': return { min: 1, max: 5, minLabel: '', maxLabel: '' }
    case 'open': return { maxLength: 200, moderation: false }
    case 'quiz': return { options: [{ id: 'a', label: '' }, { id: 'b', label: '' }, { id: 'c', label: '' }, { id: 'd', label: '' }], correct: 'a', seconds: 20 }
    default: return {}
  }
}

export const STATUS_LABEL: Record<SessionStatus, string> = {
  draft: 'Entwurf',
  live: 'Live',
  ended: 'Beendet',
  archived: 'Archiviert',
}
