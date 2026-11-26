import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import '@fontsource/atkinson-hyperlegible/400.css'
import '@fontsource/atkinson-hyperlegible/700.css'
import '@fontsource/lexend/400.css'
import '@fontsource/lexend/700.css'
import '@fontsource/opendyslexic/400.css'
import '@fontsource/opendyslexic/700.css'

/**
 * Per-device display & accessibility preferences.
 * Saved in this browser only (not in the plan file), so each person
 * looking at a shared plan keeps their own settings.
 */
export type Theme = 'system' | 'light' | 'dark'
export type FontChoice = 'system' | 'atkinson' | 'lexend' | 'opendyslexic'

export const FONT_LABELS: Record<FontChoice, { label: string; hint: string; family: string }> = {
  system: { label: 'Standard', hint: "Your device's usual font", family: "system-ui, -apple-system, 'Segoe UI', 'Noto Sans', 'PingFang SC', 'Microsoft YaHei', sans-serif" },
  atkinson: { label: 'Atkinson Hyperlegible', hint: 'Easy to read for low vision — letters like I, l and 1 never look alike', family: "'Atkinson Hyperlegible', system-ui, sans-serif" },
  lexend: { label: 'Lexend', hint: 'Roomy letters for easier reading, can help with dyslexia', family: "'Lexend', system-ui, sans-serif" },
  opendyslexic: { label: 'OpenDyslexic', hint: 'Weighted letters designed for readers with dyslexia', family: "'OpenDyslexic', system-ui, sans-serif" },
}

export const TEXT_SIZES = [
  { value: 1, label: 'Standard' },
  { value: 1.15, label: 'Large' },
  { value: 1.3, label: 'Larger' },
  { value: 1.5, label: 'Largest' },
]

export const PANEL_MIN = 240
export const PANEL_MAX = 480

interface Prefs {
  theme: Theme
  font: FontChoice
  textScale: number
  colourblind: boolean
  highContrast: boolean
  reduceMotion: boolean
  leftOpen: boolean
  rightOpen: boolean
  leftWidth: number
  rightWidth: number
  /** Live OS dark-mode flag (not saved). */
  systemDark: boolean
  set: (p: Partial<Prefs>) => void
}

export const usePrefs = create<Prefs>()(
  persist(
    (set) => ({
      theme: 'system',
      font: 'system',
      textScale: 1,
      colourblind: false,
      highContrast: false,
      reduceMotion: false,
      leftOpen: true,
      rightOpen: true,
      leftWidth: 290,
      rightWidth: 300,
      systemDark: false,
      set: (p) => set(p),
    }),
    { name: 'seat-planner-prefs', partialize: ({ set: _set, systemDark: _sd, ...rest }) => rest },
  ),
)

export const clampPanel = (w: number) => Math.round(Math.min(Math.max(w, PANEL_MIN), PANEL_MAX))

const darkQuery = typeof window !== 'undefined' ? window.matchMedia('(prefers-color-scheme: dark)') : null

export function isDark(theme: Theme = usePrefs.getState().theme) {
  return theme === 'dark' || (theme === 'system' && !!darkQuery?.matches)
}

/** Re-renders when the effective theme changes (setting or OS). */
export const useIsDark = () => usePrefs((s) => s.theme === 'dark' || (s.theme === 'system' && s.systemDark))

/** Reflect preferences onto <html> so CSS can react. Call once at start-up. */
export function applyPrefs() {
  const apply = () => {
    const p = usePrefs.getState()
    const root = document.documentElement
    root.dataset.theme = isDark(p.theme) ? 'dark' : 'light'
    root.dataset.cb = p.colourblind ? 'on' : 'off'
    root.dataset.contrast = p.highContrast ? 'high' : 'normal'
    root.dataset.motion = p.reduceMotion ? 'reduce' : 'normal'
    root.style.setProperty('--font', FONT_LABELS[p.font].family)
    root.style.setProperty('--ts', String(p.textScale))
    root.style.colorScheme = isDark(p.theme) ? 'dark' : 'light'
  }
  usePrefs.setState({ systemDark: !!darkQuery?.matches })
  apply()
  usePrefs.subscribe(apply)
  darkQuery?.addEventListener('change', () => usePrefs.setState({ systemDark: !!darkQuery?.matches }))
}
