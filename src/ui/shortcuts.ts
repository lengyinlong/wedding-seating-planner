/** OS detection and one list of keyboard shortcuts, shown in Help, tooltips and menus. */

const nav = typeof navigator !== 'undefined' ? navigator : undefined
const platform = (nav as (Navigator & { userAgentData?: { platform?: string } }) | undefined)?.userAgentData?.platform || nav?.platform || nav?.userAgent || ''
export const IS_MAC = /mac|iphone|ipad|ipod/i.test(platform)

/**
 * Format a shortcut for this OS. Write keys as "mod+shift+z":
 * mod = ⌘ on Mac, Ctrl elsewhere; alt = ⌥ / Alt; shift = ⇧ / Shift.
 */
export function kbd(combo: string): string {
  const parts = combo.split('+').map((k) => k.trim())
  const label = (k: string) => {
    switch (k.toLowerCase()) {
      case 'mod':
        return IS_MAC ? '⌘' : 'Ctrl'
      case 'ctrl':
        return IS_MAC ? '⌃' : 'Ctrl'
      case 'shift':
        return IS_MAC ? '⇧' : 'Shift'
      case 'alt':
        return IS_MAC ? '⌥' : 'Alt'
      case 'del':
        return IS_MAC ? '⌫' : 'Del'
      case 'esc':
        return 'Esc'
      case 'space':
        return 'Space'
      case 'arrows':
        return '← ↑ → ↓'
      default:
        return k.length === 1 ? k.toUpperCase() : k[0].toUpperCase() + k.slice(1)
    }
  }
  // Mac style glues modifier symbols to the key (⌘⇧Z); words get a space (⇧ Scroll → ⇧Scroll is fine, Space Drag isn't).
  const out = parts.map(label)
  return out.reduce((acc, p, i) => {
    if (i === 0) return p
    if (!IS_MAC) return `${acc}+${p}`
    return /[⌘⌃⇧⌥]$/.test(acc) ? acc + p : `${acc} + ${p}`
  }, '')
}

/** Title text helper: "Undo (Ctrl+Z)". */
export const tip = (text: string, combo: string) => `${text} (${kbd(combo)})`

export interface Shortcut {
  keys: string[]
  label: string
}

export const SHORTCUT_GROUPS: { title: string; items: Shortcut[] }[] = [
  {
    title: 'General',
    items: [
      { keys: ['mod+z'], label: 'Undo' },
      { keys: IS_MAC ? ['mod+shift+z'] : ['mod+y', 'mod+shift+z'], label: 'Redo' },
      { keys: ['mod+s'], label: 'Save plan file' },
      { keys: ['mod+o'], label: 'Open a plan file' },
      { keys: ['mod+p'], label: 'Export / print' },
      { keys: ['mod+f'], label: 'Search guests' },
      { keys: ['mod+,'], label: 'Display & accessibility' },
      { keys: ['?'], label: 'Show this list' },
      { keys: ['esc'], label: 'Cancel tool / clear selection / close' },
    ],
  },
  {
    title: 'Switch mode',
    items: [
      { keys: ['alt+1'], label: 'Design' },
      { keys: ['alt+2'], label: 'Seating' },
      { keys: ['alt+3'], label: 'Programme' },
      { keys: ['alt+4'], label: 'Day-of' },
    ],
  },
  {
    title: 'View',
    items: [
      { keys: ['mod+='], label: 'Zoom in' },
      { keys: ['mod+-'], label: 'Zoom out' },
      { keys: ['mod+0', 'shift+1'], label: 'Zoom to fit' },
      { keys: ['scroll'], label: 'Move up and down' },
      { keys: ['shift+scroll'], label: 'Move sideways' },
      { keys: [IS_MAC ? 'mod+scroll' : 'ctrl+scroll', 'pinch'], label: 'Zoom' },
      { keys: ['space+drag'], label: 'Pan (hold Space and drag)' },
      { keys: ["mod+'"], label: 'Show / hide grid' },
      { keys: ['mod+.'], label: 'Show / hide both side panels' },
      { keys: ['mod+['], label: 'Show / hide left panel' },
      { keys: ['mod+]'], label: 'Show / hide right panel' },
      { keys: ['f'], label: 'Full screen (Esc to leave)' },
    ],
  },
  {
    title: 'Editing (Design)',
    items: [
      { keys: ['mod+c'], label: 'Copy' },
      { keys: ['mod+x'], label: 'Cut' },
      { keys: ['mod+v'], label: 'Paste' },
      { keys: ['mod+d'], label: 'Duplicate' },
      { keys: ['mod+a'], label: 'Select all' },
      { keys: ['del', IS_MAC ? 'Delete' : 'Backspace'], label: 'Delete' },
      { keys: ['r', 'shift+r'], label: 'Rotate 15° right / left' },
      { keys: ['arrows'], label: 'Nudge 10 cm' },
      { keys: ['shift+arrows'], label: 'Nudge 1 m' },
      { keys: ['mod+shift+]'], label: 'Bring to front' },
      { keys: ['mod+shift+['], label: 'Send to back' },
      { keys: ['shift+click'], label: 'Add to / remove from selection' },
    ],
  },
]
