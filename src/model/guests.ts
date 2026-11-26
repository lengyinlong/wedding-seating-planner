import { newGuest, newId } from './factory'
import type { Guest, Rsvp, Side } from './types'

/**
 * Quick-add: one guest per line.
 *   "John Tan"            -> 1 guest
 *   "John Tan +1"         -> John + "John Tan's guest" (same household)
 *   "John Tan +2"         -> John + 2 unnamed guests
 *   "John & Jane Tan"     -> stays as typed: one line = one guest unless "+N"
 *   "John Tan, Jane Tan"  -> 2 guests in one household
 */
export function parseQuickList(text: string, defaults: Partial<Guest> = {}): Guest[] {
  const out: Guest[] = []
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim()
    if (!line) continue
    const plus = line.match(/\s*\+\s*(\d+)\s*$/)
    const body = plus ? line.slice(0, plus.index).trim() : line
    const names = body.split(/\s*[,;]\s*/).filter(Boolean)
    if (!names.length) continue
    const household = names.length > 1 || plus ? newId() : undefined
    const members = names.map((n) => newGuest(n, { ...defaults, household }))
    out.push(...members)
    const extra = plus ? Math.min(parseInt(plus[1], 10), 20) : 0
    for (let i = 0; i < extra; i++) {
      out.push(
        newGuest(extra === 1 ? `${members[0].name}'s guest` : `${members[0].name}'s guest ${i + 1}`, {
          ...defaults,
          household,
          plusOneOf: members[0].id,
        }),
      )
    }
  }
  return out
}

/** Split pasted spreadsheet text (tab separated from Excel/Sheets) or CSV into rows. */
export function parseDelimited(text: string): string[][] {
  const firstLine = text.split(/\r?\n/, 1)[0] ?? ''
  const delim = firstLine.includes('\t') ? '\t' : firstLine.split(';').length > firstLine.split(',').length ? ';' : ','
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let inQuotes = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (inQuotes) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          cell += '"'
          i++
        } else inQuotes = false
      } else cell += c
    } else if (c === '"' && cell === '') inQuotes = true
    else if (c === delim) {
      row.push(cell)
      cell = ''
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++
      row.push(cell)
      rows.push(row)
      row = []
      cell = ''
    } else cell += c
  }
  if (cell !== '' || row.length) {
    row.push(cell)
    rows.push(row)
  }
  return rows.map((r) => r.map((c) => c.trim())).filter((r) => r.some((c) => c !== ''))
}

export type GuestField =
  | 'ignore'
  | 'name'
  | 'firstName'
  | 'lastName'
  | 'externalId'
  | 'household'
  | 'side'
  | 'group'
  | 'dietary'
  | 'allergies'
  | 'rsvp'
  | 'plusOnes'
  | 'child'
  | 'wheelchair'
  | 'phone'
  | 'notes'
  | 'table'

export const GUEST_FIELD_LABELS: Record<GuestField, string> = {
  ignore: '— ignore —',
  name: 'Full name',
  firstName: 'First name',
  lastName: 'Last name',
  externalId: 'Guest ID',
  household: 'Household / party',
  side: 'Side (bride/groom)',
  group: 'Group',
  dietary: 'Dietary',
  allergies: 'Allergies',
  rsvp: 'RSVP',
  plusOnes: 'Plus-ones (number)',
  child: 'Child (yes/no)',
  wheelchair: 'Wheelchair (yes/no)',
  phone: 'Phone',
  notes: 'Notes',
  table: 'Table (number or name)',
}

const HEADER_HINTS: [GuestField, RegExp][] = [
  ['externalId', /^(guest\s*)?id$|^ref/i],
  ['firstName', /first|given/i],
  ['lastName', /last|surname|family name/i],
  ['name', /name|guest/i],
  ['household', /household|party|family|invit/i],
  ['side', /side|bride.*groom|guest of/i],
  ['group', /group|category|relation|circle/i],
  ['dietary', /diet|meal|food|menu/i],
  ['allergies', /allerg/i],
  ['rsvp', /rsvp|attend|status|response|coming/i],
  ['plusOnes', /plus|\+1|additional|companion/i],
  ['child', /child|kid|age/i],
  ['wheelchair', /wheel|access|mobility/i],
  ['phone', /phone|mobile|contact|tel/i],
  ['table', /^table/i],
  ['notes', /note|comment|remark/i],
]

/** Guess which guest field each column maps to based on header text. */
export function guessMapping(header: string[]): GuestField[] {
  const used = new Set<GuestField>()
  return header.map((h) => {
    for (const [field, re] of HEADER_HINTS) {
      if (!used.has(field) && re.test(h)) {
        used.add(field)
        return field
      }
    }
    return 'ignore'
  })
}

/** Does the first row look like a header? */
export function looksLikeHeader(row: string[]): boolean {
  return row.some((c) => HEADER_HINTS.some(([, re]) => re.test(c))) && !row.some((c) => /^\d+$/.test(c))
}

const truthy = (s: string) => /^(y|yes|true|1|x|✓|✔)$/i.test(s.trim())

export function parseSide(s: string): Side {
  const v = s.trim().toLowerCase()
  if (!v) return ''
  if (/both|mutual/.test(v)) return 'both'
  if (/bride|her|wife|女/.test(v)) return 'bride'
  if (/groom|his|husband|男/.test(v)) return 'groom'
  return ''
}

export function parseRsvp(s: string): Rsvp {
  const v = s.trim().toLowerCase()
  if (/^(y|yes|accept|attending|coming|confirmed|going|1|true)/.test(v)) return 'attending'
  if (/^(n|no|decline|not|regret|0|false)/.test(v)) return 'declined'
  return 'pending'
}

export interface ImportedGuest {
  guest: Guest
  /** Raw "table" column value, resolved by caller against the layout. */
  table?: string
}

export function rowsToGuests(rows: string[][], mapping: GuestField[]): ImportedGuest[] {
  const out: ImportedGuest[] = []
  const households = new Map<string, string>()
  for (const r of rows) {
    const get = (f: GuestField) => {
      const i = mapping.indexOf(f)
      return i >= 0 ? (r[i] ?? '').trim() : ''
    }
    const name = get('name') || [get('firstName'), get('lastName')].filter(Boolean).join(' ')
    if (!name) continue
    const hhRaw = get('household')
    let household: string | undefined
    if (hhRaw) {
      if (!households.has(hhRaw)) households.set(hhRaw, newId())
      household = households.get(hhRaw)
    }
    const guest = newGuest(name, {
      externalId: get('externalId') || undefined,
      household,
      householdLabel: hhRaw || undefined,
      side: parseSide(get('side')),
      group: get('group'),
      dietary: get('dietary'),
      allergies: get('allergies'),
      rsvp: parseRsvp(get('rsvp')),
      child: truthy(get('child')) || /child|kid|infant|baby/i.test(get('child')),
      wheelchair: truthy(get('wheelchair')),
      phone: get('phone') || undefined,
      notes: get('notes'),
    })
    out.push({ guest, table: get('table') || undefined })
    const plus = parseInt(get('plusOnes'), 10)
    if (plus > 0) {
      if (!guest.household) guest.household = newId()
      for (let i = 0; i < Math.min(plus, 20); i++) {
        out.push({
          guest: newGuest(plus === 1 ? `${name}'s guest` : `${name}'s guest ${i + 1}`, {
            household: guest.household,
            householdLabel: guest.householdLabel,
            plusOneOf: guest.id,
            side: guest.side,
            group: guest.group,
            rsvp: guest.rsvp,
          }),
          table: get('table') || undefined,
        })
      }
    }
  }
  return out
}

/** Name used for duplicate detection: case/space/punctuation-insensitive. */
export function normaliseName(s: string): string {
  return s.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
}
