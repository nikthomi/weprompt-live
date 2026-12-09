'use client'

import { useCallback, useEffect, useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'

/*
 * Schwebende Mini-Steuerung (Document Picture-in-Picture, Chrome/Edge/Brave ab 116).
 *
 * Warum: Wird das Präsentationsfenster per ClickShare, Teams o. ä. als Fenster geteilt
 * und vom Steuerfenster ganz verdeckt, zeichnet der Browser es nicht mehr neu. Auf dem
 * Beamer friert das Bild ein. Die Mini-Steuerung schwebt immer im Vordergrund, so bleibt
 * die Präsentation vorne und sichtbar, und geteilt wird nur die Präsentation.
 */

type PipApi = { requestWindow: (opts?: { width?: number; height?: number }) => Promise<Window>; window: Window | null }

function pipApi(): PipApi | null {
  if (typeof window === 'undefined') return null
  return (window as Window & { documentPictureInPicture?: PipApi }).documentPictureInPicture ?? null
}

const noop = () => () => {}
/** true, wenn der Browser schwebende Fenster kann. Auf dem Server und beim ersten Rendern false. */
export function usePipSupported() {
  return useSyncExternalStore(noop, () => pipApi() !== null, () => false)
}

/** Stylesheets und Schriften der Seite ins schwebende Fenster übernehmen. */
function copyStyles(target: Window) {
  const doc = target.document
  for (const node of document.head.querySelectorAll('style, link[rel="stylesheet"]')) {
    doc.head.appendChild(node.cloneNode(true))
  }
  doc.documentElement.className = document.documentElement.className
  doc.documentElement.lang = document.documentElement.lang
  doc.title = 'Steuerung · WePrompt Live'
}

/** Öffnet und schliesst das schwebende Fenster. pipWindow ist null, solange es zu ist. */
export function useFloatingWindow() {
  const [pipWindow, setPipWindow] = useState<Window | null>(null)

  const open = useCallback(async () => {
    const api = pipApi()
    if (!api) return
    if (api.window) { api.window.focus(); return }
    let win: Window
    try {
      win = await api.requestWindow({ width: 420, height: 250 })
    } catch {
      return // z. B. ohne Klick ausgelöst oder vom Browser verweigert
    }
    copyStyles(win)
    win.addEventListener('pagehide', () => setPipWindow(null), { once: true })
    setPipWindow(win)
  }, [])

  const close = useCallback(() => { pipWindow?.close() }, [pipWindow])

  // Seite verlassen: schwebendes Fenster mitschliessen.
  useEffect(() => () => { pipWindow?.close() }, [pipWindow])

  return { pipWindow, open, close }
}

/** Rendert children ins schwebende Fenster. */
export function FloatingPortal({ win, children }: { win: Window; children: React.ReactNode }) {
  return createPortal(
    <div className="min-h-dvh bg-mist p-4">{children}</div>,
    win.document.body,
  )
}
