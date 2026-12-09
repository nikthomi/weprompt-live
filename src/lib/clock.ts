'use client'

import { useEffect, useState } from 'react'

/**
 * Verbleibende Sekunden bis deadline (Serverzeit). serverNow stammt aus derselben
 * Meldung; die Differenz zur Geräteuhr gleicht falsch gehende Uhren aus.
 * null = kein Timer (oder noch nicht im Browser berechnet).
 * timerWindow: anderes, sichtbares Fenster für die Zeitgeber (z. B. die schwebende
 * Steuerung), damit der Takt nicht gedrosselt wird, wenn dieses Fenster verdeckt ist.
 */
export function useCountdown(deadline: number | null, serverNow: number, timerWindow?: Window | null) {
  const [left, setLeft] = useState<number | null>(null)
  useEffect(() => {
    if (!deadline) return
    const offset = serverNow - Date.now()
    const tick = () => setLeft(Math.max(0, (deadline - (Date.now() + offset)) / 1000))
    const w = timerWindow ?? window
    const first = w.setTimeout(tick, 0)
    const t = w.setInterval(tick, 200)
    return () => { w.clearTimeout(first); w.clearInterval(t) }
  }, [deadline, serverNow, timerWindow])
  return deadline ? left : null
}
