import type { ColourBy, Filters } from '../store/store'
import type { Guest } from '../model/types'

/** Colour-blind-friendly categorical palette (Okabe–Ito + extras). */
const PALETTE = ['#0072B2', '#D55E00', '#009E73', '#CC79A7', '#E69F00', '#56B4E9', '#8C564B', '#7F7F7F', '#BCBD22', '#6A3D9A', '#B15928', '#1F78B4']

export const SIDE_COLOURS: Record<string, string> = { bride: '#CC79A7', groom: '#0072B2', both: '#009E73', '': '#9a9a9a' }
export const RSVP_COLOURS: Record<string, string> = { attending: '#009E73', pending: '#E69F00', declined: '#D55E00' }
export const SIDE_LABELS: Record<string, string> = { bride: "Bride's side", groom: "Groom's side", both: 'Both', '': 'No side' }
export const RSVP_LABELS: Record<string, string> = { attending: 'Attending', pending: 'Pending', declined: 'Declined' }

export const FLAG_LABELS: Record<string, string> = {
  child: 'Child',
  highChair: 'High chair',
  elderly: 'Elderly',
  wheelchair: 'Wheelchair',
  plusOne: 'Plus-one',
  allergies: 'Has allergies',
}

export function colourKey(g: Guest, by: ColourBy): string {
  switch (by) {
    case 'side':
      return g.side
    case 'group':
      return g.group.trim() || '(no group)'
    case 'dietary':
      return g.dietary.trim() || '(none)'
    case 'rsvp':
      return g.rsvp
    default:
      return ''
  }
}

/** Build a stable colour map for the values present. */
export function colourMap(guests: Guest[], by: ColourBy): Record<string, string> {
  if (by === 'side') return SIDE_COLOURS
  if (by === 'rsvp') return RSVP_COLOURS
  if (by === 'none') return {}
  const keys = [...new Set(guests.map((g) => colourKey(g, by)))].sort()
  const m: Record<string, string> = {}
  let i = 0
  for (const k of keys) m[k] = k.startsWith('(') ? '#9a9a9a' : PALETTE[i++ % PALETTE.length]
  return m
}

export function guestColour(g: Guest, by: ColourBy, map: Record<string, string>): string {
  if (by === 'none') return '#444'
  return map[colourKey(g, by)] ?? '#9a9a9a'
}

export function guestFlags(g: Guest): string[] {
  const f: string[] = []
  if (g.child) f.push('child')
  if (g.highChair) f.push('highChair')
  if (g.elderly) f.push('elderly')
  if (g.wheelchair) f.push('wheelchair')
  if (g.plusOneOf) f.push('plusOne')
  if (g.allergies.trim()) f.push('allergies')
  return f
}

export function filtersActive(f: Filters): boolean {
  return Object.values(f).some((v) => v.length > 0)
}

/** Within a category values are OR'ed; categories are AND'ed. */
export function matchesFilters(g: Guest, f: Filters): boolean {
  if (f.side.length && !f.side.includes(g.side)) return false
  if (f.rsvp.length && !f.rsvp.includes(g.rsvp)) return false
  if (f.group.length && !f.group.includes(g.group.trim() || '(no group)')) return false
  if (f.dietary.length && !f.dietary.includes(g.dietary.trim() || '(none)')) return false
  if (f.flags.length) {
    const flags = guestFlags(g)
    if (!f.flags.some((x) => flags.includes(x))) return false
  }
  return true
}

export function matchesSearch(g: Guest, q: string): boolean {
  if (!q.trim()) return true
  const s = q.trim().toLowerCase()
  return [g.name, g.group, g.householdLabel ?? '', g.dietary, g.notes].some((v) => v.toLowerCase().includes(s))
}

/** Short display name for chair labels: first word, or whole name if short (handles CJK names). */
export function shortName(name: string): string {
  const n = name.trim()
  if (n.length <= 10) return n
  const first = n.split(/\s+/)[0]
  return first.length <= 12 ? first : n.slice(0, 10) + '…'
}

/**
 * Colourblind mode: a short letter for each colour group, so colour is never the only signal.
 * Side and RSVP use fixed letters; groups/dietary use the shortest unique prefix.
 */
export function colourLetters(map: Record<string, string>, by: ColourBy): Record<string, string> {
  if (by === 'side') return { bride: 'B', groom: 'G', both: '&', '': '–' }
  if (by === 'rsvp') return { attending: '✓', pending: '?', declined: '✕' }
  if (by === 'none') return {}
  const keys = Object.keys(map).filter((k) => !k.startsWith('('))
  const out: Record<string, string> = {}
  for (const k of Object.keys(map)) if (k.startsWith('(')) out[k] = '–'
  const clean = (k: string) => k.replace(/[^\p{L}\p{N}]/gu, '') || k
  const taken = new Set<string>()
  for (const k of keys) {
    const c = clean(k)
    // Prefer initials of each word ("Uni Friends" → UF), then 1–2 letter prefixes, then a number.
    const initials = k.split(/\s+/).filter(Boolean).map((w) => [...w][0]).join('').slice(0, 2).toUpperCase()
    const cands = [[...c][0]?.toUpperCase(), initials, [...c].slice(0, 2).join('')].filter(Boolean) as string[]
    let pick = cands.find((x) => !taken.has(x))
    for (let n = 2; !pick; n++) if (!taken.has([...c][0] + n)) pick = [...c][0] + n
    taken.add(pick)
    out[k] = pick
  }
  return out
}

/** Black or white text, whichever reads better on the given hex colour. */
export function inkOn(hex: string): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex)
  if (!m) return '#000'
  const n = parseInt(m[1], 16)
  const lin = (v: number) => {
    const c = v / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  }
  const L = 0.2126 * lin(n >> 16) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255)
  return L > 0.179 ? '#000' : '#fff'
}
