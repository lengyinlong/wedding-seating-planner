import { seatingForLayout } from './seating'
import type { Assignment, Guest, Id, Layout, SeatingRule, Table } from './types'

export interface AutoSeatOptions {
  /** Keep guests with the same group at the same/neighbouring tables. */
  groupBy: 'group' | 'side' | 'none'
  /** Also seat guests whose RSVP is still pending. */
  includePending: boolean
  /** Allow auto-seat to use VIP/main tables. */
  useVipTables: boolean
}

export const DEFAULT_AUTOSEAT: AutoSeatOptions = { groupBy: 'group', includePending: false, useVipTables: false }

export interface RuleProblem {
  rule: SeatingRule
  message: string
}

export interface AutoSeatResult {
  assignments: Record<Id, Assignment>
  placed: Id[]
  unplaced: Id[]
  problems: RuleProblem[]
}

/** Union-find over guest ids. */
class DSU {
  p = new Map<Id, Id>()
  find(a: Id): Id {
    let r = a
    while (this.p.has(r) && this.p.get(r) !== r) r = this.p.get(r)!
    this.p.set(a, r)
    return r
  }
  union(a: Id, b: Id) {
    const ra = this.find(a)
    const rb = this.find(b)
    if (ra !== rb) this.p.set(ra, rb)
  }
}

/**
 * Greedy auto-seat. Never moves anyone already seated (manual placements are pinned).
 *  1. Build "parties": households + guests linked by keep-together rules + plus-ones.
 *  2. Order parties so that guests of the same side/group come together, biggest first.
 *  3. Put each party at the best table that has room (score: same group already there,
 *     near requested fixtures, no keep-apart conflicts; otherwise start the emptiest table).
 *  4. If no table can hold a whole party, split it over the tables with most free seats.
 */
export function autoSeat(layout: Layout, guests: Guest[], rules: SeatingRule[], opts: AutoSeatOptions = DEFAULT_AUTOSEAT): AutoSeatResult {
  const byId = new Map(guests.map((g) => [g.id, g]))
  const assignments: Record<Id, Assignment> = { ...layout.assignments }
  const seating = seatingForLayout(layout, guests)
  const tables = layout.tables.filter((t) => t.seats > 0 && (opts.useVipTables || !t.vip))
  const free = new Map(tables.map((t) => [t.id, Math.max(0, t.seats - (seating[t.id]?.count ?? 0))]))
  const atTable = new Map<Id, Id[]>(tables.map((t) => [t.id, (seating[t.id] ? [...seating[t.id].chairs.filter(Boolean), ...seating[t.id].overflow] : []) as Id[]]))

  const eligible = guests.filter((g) => !assignments[g.id] && (g.rsvp === 'attending' || (opts.includePending && g.rsvp === 'pending')))
  const eligibleIds = new Set(eligible.map((g) => g.id))

  // 1. Parties
  const dsu = new DSU()
  for (const g of eligible) dsu.find(g.id)
  const hh = new Map<string, Id>()
  for (const g of eligible) {
    if (g.household) {
      if (hh.has(g.household)) dsu.union(g.id, hh.get(g.household)!)
      else hh.set(g.household, g.id)
    }
    if (g.plusOneOf && eligibleIds.has(g.plusOneOf)) dsu.union(g.id, g.plusOneOf)
  }
  for (const r of rules) if (r.kind === 'together') {
    const ids = r.guestIds.filter((id) => eligibleIds.has(id))
    for (let i = 1; i < ids.length; i++) dsu.union(ids[0], ids[i])
  }
  const parties = new Map<Id, Guest[]>()
  for (const g of eligible) {
    const root = dsu.find(g.id)
    parties.set(root, [...(parties.get(root) ?? []), g])
  }

  // Rules lookups
  const apartOf = new Map<Id, Set<Id>>()
  for (const r of rules) if (r.kind === 'apart') for (const a of r.guestIds) for (const b of r.guestIds) if (a !== b) apartOf.set(a, (apartOf.get(a) ?? new Set()).add(b))
  const nearOf = new Map<Id, string[]>()
  for (const r of rules) if (r.kind === 'near') for (const a of r.guestIds) nearOf.set(a, [...(nearOf.get(a) ?? []), r.fixtureKind])
  // Rules that also mention already-seated guests pull parties towards them.
  const togetherWith = new Map<Id, Id[]>()
  for (const r of rules) if (r.kind === 'together') for (const a of r.guestIds) togetherWith.set(a, r.guestIds.filter((b) => b !== a))

  const key = (g: Guest) => (opts.groupBy === 'group' ? `${g.side}|${g.group.trim().toLowerCase()}` : opts.groupBy === 'side' ? g.side : '')
  const partyKey = (p: Guest[]) => {
    const counts = new Map<string, number>()
    for (const g of p) counts.set(key(g), (counts.get(key(g)) ?? 0) + 1)
    return [...counts].sort((a, b) => b[1] - a[1])[0][0]
  }

  // 2. Order: groups with most guests first, then biggest parties first, keeping list order stable.
  const list = [...parties.values()]
  const groupSize = new Map<string, number>()
  for (const p of list) groupSize.set(partyKey(p), (groupSize.get(partyKey(p)) ?? 0) + p.length)
  list.sort((a, b) => {
    const ka = partyKey(a)
    const kb = partyKey(b)
    if (ka !== kb) return (groupSize.get(kb)! - groupSize.get(ka)!) || ka.localeCompare(kb)
    return b.length - a.length
  })

  // Theatre layouts: bride's side sits left of centre, groom's side right (Western convention).
  const xs = tables.map((t) => t.x)
  const midX = xs.length ? (Math.min(...xs) + Math.max(...xs)) / 2 : 0
  const isTheatre = layout.style === 'theatre'
  const fixturesByKind = (k: string) => layout.fixtures.filter((f) => !f.offPlan && (f.kind === k || f.kind.startsWith(k)))
  const tableOrder = [...tables].sort((a, b) => (a.number ?? 1e9) - (b.number ?? 1e9) || a.y - b.y || a.x - b.x)

  const score = (t: Table, party: Guest[]): number => {
    const here = (atTable.get(t.id) ?? []).map((id) => byId.get(id)).filter((g): g is Guest => !!g)
    let s = 0
    for (const g of party) {
      const ap = apartOf.get(g.id)
      if (ap && here.some((h) => ap.has(h.id))) s -= 1000
      const tw = togetherWith.get(g.id)
      if (tw && here.some((h) => tw.includes(h.id))) s += 200
      for (const kind of nearOf.get(g.id) ?? []) {
        const fs = fixturesByKind(kind)
        if (fs.length) s -= Math.min(...fs.map((f) => Math.hypot(f.x - t.x, f.y - t.y))) / 100
      }
      if (isTheatre && g.side === 'bride') s += t.x < midX ? 30 : -30
      if (isTheatre && g.side === 'groom') s += t.x > midX ? 30 : -30
      if (isTheatre && t.reserved) s -= 50 // keep reserved rows for manual seating
    }
    if (opts.groupBy !== 'none' && here.length) {
      const k = partyKey(party)
      const same = here.filter((h) => key(h) === k).length
      s += same * 10 - (here.length - same) * 6
      if (opts.groupBy === 'group') s += here.filter((h) => h.side === party[0].side).length * 2
    }
    if (opts.groupBy !== 'none') {
      // Spill-over tables for a group should be next to the group's other tables.
      if (!here.length) {
        const k = partyKey(party)
        const groupTables = tables.filter((o) => o.id !== t.id && (atTable.get(o.id) ?? []).some((id) => byId.get(id) && key(byId.get(id)!) === k))
        if (groupTables.length) s -= Math.min(...groupTables.map((o) => Math.hypot(o.x - t.x, o.y - t.y))) / 1000
      }
      // Banquets: lean bride's side left, groom's side right (a gentle nudge only).
      if (!isTheatre) {
        const side = party[0].side
        if (side === 'bride') s += t.x < midX ? 2 : 0
        if (side === 'groom') s += t.x > midX ? 2 : 0
      }
    }
    // Prefer finishing a started table over leaving holes; earlier tables slightly preferred.
    s -= tableOrder.indexOf(t) * 0.01
    return s
  }

  const place = (g: Guest, t: Table) => {
    assignments[g.id] = { tableId: t.id, pinned: false }
    free.set(t.id, free.get(t.id)! - 1)
    atTable.get(t.id)!.push(g.id)
  }

  const placed: Id[] = []
  const unplaced: Id[] = []
  for (const party of list) {
    const fits = tableOrder.filter((t) => free.get(t.id)! >= party.length)
    if (fits.length) {
      // Among fitting tables, a started table of the same group beats an empty one,
      // which beats a started table of a different group.
      let best = fits[0]
      let bestS = -Infinity
      for (const t of fits) {
        const sc = score(t, party) + (atTable.get(t.id)!.length === 0 ? 3 : 0)
        if (sc > bestS) {
          bestS = sc
          best = t
        }
      }
      for (const g of party) {
        place(g, best)
        placed.push(g.id)
      }
      continue
    }
    // Split: fill the tables with most room, best-scoring first.
    for (const g of party) {
      const options = tableOrder.filter((t) => free.get(t.id)! > 0)
      if (!options.length) {
        unplaced.push(g.id)
        continue
      }
      options.sort((a, b) => score(b, [g]) - score(a, [g]) || free.get(b.id)! - free.get(a.id)!)
      place(g, options[0])
      placed.push(g.id)
    }
  }

  return { assignments, placed, unplaced, problems: checkRules({ ...layout, assignments }, guests, rules) }
}

/** Keep-together / keep-apart rules broken by the current seating. */
export function checkRules(layout: Layout, guests: Guest[], rules: SeatingRule[]): RuleProblem[] {
  const name = new Map(guests.map((g) => [g.id, g.name]))
  const out: RuleProblem[] = []
  for (const r of rules) {
    const seated = r.guestIds.filter((id) => layout.assignments[id] && name.has(id))
    if (r.kind === 'together' && seated.length > 1) {
      const tablesUsed = new Set(seated.map((id) => layout.assignments[id].tableId))
      if (tablesUsed.size > 1) out.push({ rule: r, message: `Keep together: ${seated.map((id) => name.get(id)).join(', ')} are at ${tablesUsed.size} different tables` })
    }
    if (r.kind === 'apart') {
      const byTable = new Map<Id, Id[]>()
      for (const id of seated) byTable.set(layout.assignments[id].tableId, [...(byTable.get(layout.assignments[id].tableId) ?? []), id])
      for (const ids of byTable.values()) if (ids.length > 1) out.push({ rule: r, message: `Keep apart: ${ids.map((id) => name.get(id)).join(' and ')} are at the same table` })
    }
  }
  return out
}

