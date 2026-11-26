import { newId } from './factory'
import { normaliseName } from './guests'
import type { Programme, ProgrammeItem } from './types'

/* ------------------------------ Time helpers ------------------------------ */

/** "19:30" -> 1170. Returns null if invalid. Accepts "7:30pm", "1930", "19.30". */
export function parseTime(s: string): number | null {
  const t = s.trim().toLowerCase().replace(/\s+/g, '')
  if (!t) return null
  const m = t.match(/^(\d{1,2})(?:[:.]?(\d{2}))?(am|pm)?$/)
  if (!m) return null
  let h = parseInt(m[1], 10)
  const min = m[2] ? parseInt(m[2], 10) : 0
  if (m[3] === 'pm' && h < 12) h += 12
  if (m[3] === 'am' && h === 12) h = 0
  if (h > 23 || min > 59) return null
  return h * 60 + min
}

/** 1170 -> "19:30" (wraps past midnight). */
export function formatTime(min: number): string {
  const m = ((Math.round(min) % 1440) + 1440) % 1440
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
}

/** 1170 -> "7:30 pm" for guest-facing text. */
export function formatTime12(min: number): string {
  const m = ((Math.round(min) % 1440) + 1440) % 1440
  const h = Math.floor(m / 60)
  const h12 = h % 12 === 0 ? 12 : h % 12
  return `${h12}:${String(m % 60).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`
}

export function formatDuration(min: number): string {
  if (min < 60) return `${min} min`
  const h = Math.floor(min / 60)
  const r = min % 60
  return r ? `${h} h ${r} min` : `${h} h`
}

export interface TimedItem extends ProgrammeItem {
  start: number
  end: number
  /** This item is pinned earlier than the previous item ends. */
  overlap: boolean
  /** Minutes of unplanned gap before this item (pinned later than previous end). */
  gapBefore: number
}

/**
 * Work out start/end times. Items flow one after another from the programme start;
 * an item with a fixed time starts at that time (later items shift to follow it).
 */
export function timeline(p: Programme): TimedItem[] {
  let cursor = parseTime(p.startTime) ?? 0
  const out: TimedItem[] = []
  for (const it of p.items) {
    const fixed = it.fixedTime ? parseTime(it.fixedTime) : null
    let start = cursor
    let overlap = false
    let gapBefore = 0
    if (fixed != null) {
      // Allow pinned times after midnight to follow evening items.
      let f = fixed
      while (f < cursor - 720) f += 1440
      overlap = f < cursor
      gapBefore = Math.max(0, f - cursor)
      start = f
    }
    const end = start + Math.max(0, it.durationMin)
    out.push({ ...it, start, end, overlap, gapBefore })
    cursor = end
  }
  return out
}

export function programmeEnd(p: Programme): number {
  const t = timeline(p)
  return t.length ? t[t.length - 1].end : parseTime(p.startTime) ?? 0
}

/* ------------------------------ Now / next ------------------------------ */

/** Minutes since the programme's day started (handles items running past midnight). */
export function nowMinutes(p: Programme, now: Date): number | null {
  if (!p.date) return null
  const [y, m, d] = p.date.split('-').map(Number)
  const day = new Date(y, m - 1, d)
  const diff = (now.getTime() - day.getTime()) / 60000
  return diff
}

export function nowNext(items: TimedItem[], nowMin: number | null): { now?: TimedItem; next?: TimedItem } {
  if (nowMin == null) return {}
  const now = items.find((i) => nowMin >= i.start && nowMin < i.end)
  const next = items.find((i) => i.start > nowMin)
  return { now, next }
}

/* ------------------------------ People ------------------------------ */

export interface Person {
  key: string
  /** Most common spelling. */
  name: string
  variants: string[]
  items: number
}

/** Distinct owners across programmes, grouped case/space-insensitively (to spot typos). */
export function people(programmes: Programme[]): Person[] {
  const map = new Map<string, { spellings: Map<string, number>; items: number }>()
  for (const p of programmes)
    for (const it of p.items)
      for (const o of it.owners) {
        const name = o.trim()
        if (!name) continue
        const k = normaliseName(name)
        const e = map.get(k) ?? { spellings: new Map(), items: 0 }
        e.spellings.set(name, (e.spellings.get(name) ?? 0) + 1)
        e.items++
        map.set(k, e)
      }
  return [...map]
    .map(([key, e]) => {
      const variants = [...e.spellings].sort((a, b) => b[1] - a[1]).map(([n]) => n)
      return { key, name: variants[0], variants, items: e.items }
    })
    .sort((a, b) => a.name.localeCompare(b.name))
}

export function ownsItem(item: ProgrammeItem, personKey: string): boolean {
  return item.owners.some((o) => normaliseName(o) === personKey)
}

/** Names that look like typos of each other (e.g. "Uncle Tan" vs "Uncle Tann"). */
export function similarPeople(list: Person[]): [Person, Person][] {
  const out: [Person, Person][] = []
  for (let i = 0; i < list.length; i++)
    for (let j = i + 1; j < list.length; j++) {
      const a = list[i].key
      const b = list[j].key
      if (Math.abs(a.length - b.length) <= 2 && editDistance(a, b) <= (Math.min(a.length, b.length) > 6 ? 2 : 1)) out.push([list[i], list[j]])
    }
  return out
}

function editDistance(a: string, b: string): number {
  const dp = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)])
  for (let j = 1; j <= b.length; j++) dp[0][j] = j
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++) dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
  return dp[a.length][b.length]
}

/* ------------------------------ Templates ------------------------------ */

type T = [title: string, min: number, owners?: string[], loc?: string, av?: ProgrammeItem['av'], guest?: boolean]

const TEMPLATES: Record<string, { label: string; start: string; items: T[] }> = {
  'chinese-dinner': {
    label: 'Chinese wedding dinner',
    start: '19:00',
    items: [
      ['Guests arrive, registration & photos', 60, ['Receptionist'], 'reception', { music: 'Background playlist' }, true],
      ['Doors close, guests seated', 10, ['Coordinator'], '', {}, false],
      ['First march-in of the couple', 5, ['MC'], 'aisle', { music: 'March-in song 1', lights: 'Dim hall, spotlight on entrance', mic: 'MC handheld' }, true],
      ['Welcome by MC', 5, ['MC'], 'stage', { mic: 'MC handheld' }, true],
      ['Dinner served — first courses', 30, ['Banquet captain'], '', { music: 'Dinner playlist' }, true],
      ['Video montage', 5, ['AV crew'], 'screen', { video: 'Montage video', lights: 'Dim' }, true],
      ['Second march-in', 5, ['MC'], 'aisle', { music: 'March-in song 2', lights: 'Spotlight' }, true],
      ['Yam seng toast', 5, ['MC'], 'stage', { mic: 'MC + couple', music: 'Toast track' }, true],
      ['Cake cutting & champagne pouring', 10, ['Coordinator'], 'stage', { music: 'Cake song' }, true],
      ['Speeches (parents / best man)', 15, ['MC'], 'stage', { mic: '2 handheld mics' }, true],
      ['Table photos', 30, ['Photographer'], '', {}, true],
      ['Thank-you speech by the couple', 5, ['MC'], 'stage', { mic: 'Couple' }, true],
      ['Send-off at the entrance', 20, ['Coordinator'], 'reception', { music: 'Send-off playlist' }, true],
    ],
  },
  'western-reception': {
    label: 'Western reception',
    start: '18:00',
    items: [
      ['Cocktail hour', 60, ['Coordinator'], 'bar', { music: 'Cocktail playlist' }, true],
      ['Guests seated', 10, ['Coordinator'], '', {}, false],
      ['Grand entrance', 5, ['DJ / MC'], 'dance-floor', { music: 'Entrance song', mic: 'MC' }, true],
      ['Welcome & blessing', 5, ['MC'], 'head', { mic: 'Handheld' }, true],
      ['Dinner', 60, ['Catering lead'], '', { music: 'Dinner playlist' }, true],
      ['Toasts & speeches', 20, ['MC'], 'head', { mic: '2 handheld mics' }, true],
      ['Cake cutting', 10, ['Coordinator'], 'cake', { music: 'Cake song' }, true],
      ['First dance', 5, ['DJ / MC'], 'dance-floor', { music: 'First dance song', lights: 'Spotlight' }, true],
      ['Parent dances', 10, ['DJ / MC'], 'dance-floor', { music: 'Parent dance songs' }, true],
      ['Dancing', 90, ['DJ / MC'], 'dance-floor', { music: 'Dance set', lights: 'Party lights' }, true],
      ['Send-off', 10, ['Coordinator'], 'door', { music: 'Send-off song' }, true],
    ],
  },
  ceremony: {
    label: 'Ceremony',
    start: '16:00',
    items: [
      ['Guests seated', 20, ['Ushers'], '', { music: 'Prelude playlist' }, false],
      ['Processional', 10, ['Coordinator'], 'aisle', { music: 'Processional song' }, true],
      ['Welcome', 5, ['Officiant'], 'arch', { mic: 'Lapel mic' }, true],
      ['Readings', 10, ['Officiant'], 'arch', { mic: 'Lectern mic' }, true],
      ['Vows & rings', 10, ['Officiant'], 'arch', { mic: 'Lapel mic' }, true],
      ['Pronouncement & kiss', 2, ['Officiant'], 'arch', {}, true],
      ['Signing of the register', 10, ['Officiant'], '', { music: 'Signing song' }, true],
      ['Recessional', 5, ['Coordinator'], 'aisle', { music: 'Recessional song' }, true],
      ['Group photos', 30, ['Photographer'], '', {}, true],
    ],
  },
  'tea-ceremony': {
    label: 'Tea ceremony',
    start: '10:00',
    items: [
      ["Tea ceremony — groom's family", 30, ['Tea ceremony helper'], '', {}, true],
      ["Tea ceremony — bride's family", 30, ['Tea ceremony helper'], '', {}, true],
      ['Family photos', 20, ['Photographer'], '', {}, true],
    ],
  },
}

const LOCATION_TEXT: Record<string, string> = {
  reception: 'Reception desk',
  aisle: 'Aisle',
  stage: 'Stage',
  screen: 'Screen',
  bar: 'Bar',
  'dance-floor': 'Dance floor',
  head: 'Head table',
  cake: 'Cake table',
  door: 'Entrance',
  arch: 'Altar / arch',
}

export const TEMPLATE_OPTIONS = Object.entries(TEMPLATES).map(([id, t]) => ({ id, label: t.label }))

/**
 * Build a programme from a template. `fixtureFor(kind)` resolves a location hint
 * (stage, screen, aisle…) to a fixture on the linked layout, if one exists.
 */
export function programmeFromTemplate(templateId: string, name: string, layoutId: string | undefined, fixtureFor: (kind: string) => string | undefined): Programme {
  const t = TEMPLATES[templateId]
  return {
    id: newId(),
    name,
    layoutId,
    startTime: t?.start ?? '18:00',
    items: (t?.items ?? []).map(([title, min, owners = [], loc = '', av = {}, guest = true]) => ({
      ...newItem(title, min),
      owners: [...owners],
      locationFixtureId: loc ? fixtureFor(loc) : undefined,
      locationText: loc && !fixtureFor(loc) ? LOCATION_TEXT[loc] : undefined,
      av: { ...av },
      guestFacing: guest,
    })),
  }
}

export function newItem(title = 'New item', durationMin = 10): ProgrammeItem {
  return { id: newId(), title, durationMin, owners: [], av: {}, notes: '', guestFacing: true }
}

export function hasAv(av: ProgrammeItem['av']): boolean {
  return Object.values(av).some((v) => v && v.trim())
}

export const AV_LABELS: Record<keyof ProgrammeItem['av'], string> = { music: 'Music', video: 'Video / slides', lights: 'Lights', mic: 'Mic', other: 'Other' }
