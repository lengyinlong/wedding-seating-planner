import Fuse from 'fuse.js'
import { normaliseName, type GuestField, type ImportedGuest } from './guests'
import type { Guest, Id } from './types'

/** Fields a re-import may update, keyed by the import column they come from. */
const FIELD_MAP: Partial<Record<GuestField, (keyof Guest)[]>> = {
  household: ['householdLabel'],
  side: ['side'],
  group: ['group'],
  dietary: ['dietary'],
  allergies: ['allergies'],
  rsvp: ['rsvp'],
  child: ['child'],
  wheelchair: ['wheelchair'],
  phone: ['phone'],
  notes: ['notes'],
  externalId: ['externalId'],
}

export const FIELD_LABEL: Partial<Record<keyof Guest, string>> = {
  name: 'Name',
  householdLabel: 'Household',
  side: 'Side',
  group: 'Group',
  dietary: 'Dietary',
  allergies: 'Allergies',
  rsvp: 'RSVP',
  child: 'Child',
  wheelchair: 'Wheelchair',
  phone: 'Phone',
  notes: 'Notes',
  externalId: 'Guest ID',
}

export interface FieldChange {
  field: keyof Guest
  from: unknown
  to: unknown
}

export interface MatchedGuest {
  existing: Guest
  incoming: ImportedGuest
  how: 'id' | 'name' | 'similar'
  changes: FieldChange[]
}

export interface MergePlan {
  matched: MatchedGuest[]
  added: ImportedGuest[]
  /** Existing guests not found in the new list. */
  missing: Guest[]
}

/**
 * Match an imported list against existing guests:
 *  1. by Guest ID column (our own exported IDs or the RSVP site's),
 *  2. by exact name (case/space/punctuation-insensitive),
 *  3. by a close spelling ("Jon Tan" ≈ "John Tan") when there is a single clear candidate.
 * Only columns that were actually mapped are compared, so a list without a Dietary
 * column never wipes dietary info.
 */
export function planMerge(existing: Guest[], incoming: ImportedGuest[], mapped: GuestField[]): MergePlan {
  const pool = new Map(existing.map((g) => [g.id, g]))
  const matched: MatchedGuest[] = []
  const added: ImportedGuest[] = []
  const fields = [...new Set(mapped.flatMap((f) => FIELD_MAP[f] ?? []))]
  const nameMapped = mapped.includes('name') || mapped.includes('firstName') || mapped.includes('lastName')

  const take = (g: Guest, inc: ImportedGuest, how: MatchedGuest['how']) => {
    pool.delete(g.id)
    const changes: FieldChange[] = []
    for (const f of fields) {
      const to = inc.guest[f]
      const from = g[f]
      if (f === 'externalId' && !to) continue
      if ((to ?? '') !== (from ?? '')) changes.push({ field: f, from, to })
    }
    if (nameMapped && how !== 'name' && inc.guest.name !== g.name) changes.unshift({ field: 'name', from: g.name, to: inc.guest.name })
    matched.push({ existing: g, incoming: inc, how, changes })
  }

  const rest: ImportedGuest[] = []
  // 1. IDs
  for (const inc of incoming) {
    const xid = inc.guest.externalId
    const g = xid ? [...pool.values()].find((e) => e.externalId === xid || e.id === xid) : undefined
    if (g) take(g, inc, 'id')
    else rest.push(inc)
  }
  // 2. exact names (first unmatched guest with that name; handles duplicates in order)
  const rest2: ImportedGuest[] = []
  for (const inc of rest) {
    const n = normaliseName(inc.guest.name)
    const g = [...pool.values()].find((e) => normaliseName(e.name) === n)
    if (g) take(g, inc, 'name')
    else rest2.push(inc)
  }
  // 3. close spellings
  for (const inc of rest2) {
    const candidates = [...pool.values()]
    if (!candidates.length) {
      added.push(inc)
      continue
    }
    const fuse = new Fuse(candidates, { keys: ['name'], includeScore: true, threshold: 0.3, ignoreLocation: true })
    const res = fuse.search(inc.guest.name)
    const best = res[0]
    const clear = best && (best.score ?? 1) <= 0.25 && (!res[1] || (res[1].score ?? 1) - (best.score ?? 1) > 0.1)
    if (clear) take(best.item, inc, 'similar')
    else added.push(inc)
  }
  return { matched, added, missing: [...pool.values()] }
}

export type MissingAction = 'keep' | 'decline' | 'remove'

export interface MergeDecisions {
  /** ids of matched existing guests whose changes should be applied */
  applyChanges: Set<Id>
  /** indexes into plan.added to add */
  addNew: Set<number>
  missing: MissingAction
}
