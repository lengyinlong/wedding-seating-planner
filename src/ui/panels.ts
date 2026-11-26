import { usePrefs } from '../store/prefs'
import { useUi } from '../store/store'

/** Effective panel visibility (immersive full screen keeps its own, unsaved state). */
export function usePanels() {
  const prefs = usePrefs()
  const immersive = useUi((s) => s.immersive)
  return immersive ?? { left: prefs.leftOpen, right: prefs.rightOpen }
}

export function togglePanel(side: 'left' | 'right' | 'both') {
  const ui = useUi.getState()
  const p = usePrefs.getState()
  const cur = ui.immersive ?? { left: p.leftOpen, right: p.rightOpen }
  const next = side === 'both' ? (cur.left || cur.right ? { left: false, right: false } : { left: true, right: true }) : { ...cur, [side]: !cur[side] }
  if (ui.immersive) ui.set({ immersive: next })
  else p.set({ leftOpen: next.left, rightOpen: next.right })
}

/* ----------------------------- Full screen ----------------------------- */

export async function enterFullscreen() {
  const ui = useUi.getState()
  if (ui.immersive) return
  ui.set({ immersive: { left: false, right: false } })
  try {
    await document.documentElement.requestFullscreen?.({ navigationUI: 'hide' })
  } catch {
    // Not supported (e.g. iPhone): still hide the chrome for an immersive view.
  }
}

export async function exitFullscreen() {
  useUi.getState().set({ immersive: null })
  if (document.fullscreenElement) await document.exitFullscreen().catch(() => {})
}

export const toggleFullscreen = () => (useUi.getState().immersive ? exitFullscreen() : enterFullscreen())

// Leaving browser full screen (Esc / F11 / swipe) also leaves immersive view.
if (typeof document !== 'undefined')
  document.addEventListener('fullscreenchange', () => {
    if (!document.fullscreenElement && useUi.getState().immersive) useUi.getState().set({ immersive: null })
  })

