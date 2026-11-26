import type { Guest, Id, Layout, Table } from './types'

export interface TableSeating {
  /** chair index -> guest id (or null if empty) */
  chairs: (Id | null)[]
  /** Guests assigned to this table beyond its chair count. */
  overflow: Id[]
  count: number
}

/**
 * Resolve which guest sits in which chair: exact-seat assignments first, then
 * table-only assignments fill the remaining chairs in order (households kept adjacent
 * because guests are processed in guest-list order).
 */
export function seatingForTable(layout: Layout, table: Table, guestOrder: Id[]): TableSeating {
  const chairs: (Id | null)[] = Array.from({ length: table.seats }, () => null)
  const floaters: Id[] = []
  const overflow: Id[] = []
  for (const gid of guestOrder) {
    const a = layout.assignments[gid]
    if (!a || a.tableId !== table.id) continue
    if (a.seat != null && a.seat < chairs.length && chairs[a.seat] == null) chairs[a.seat] = gid
    else floaters.push(gid)
  }
  let i = 0
  for (const gid of floaters) {
    while (i < chairs.length && chairs[i] != null) i++
    if (i < chairs.length) chairs[i++] = gid
    else overflow.push(gid)
  }
  return { chairs, overflow, count: chairs.filter(Boolean).length + overflow.length }
}

export function seatingForLayout(layout: Layout, guests: Guest[]): Record<Id, TableSeating> {
  const order = guests.map((g) => g.id)
  return Object.fromEntries(layout.tables.map((t) => [t.id, seatingForTable(layout, t, order)]))
}

export function unseatedGuests(layout: Layout, guests: Guest[], includeDeclined = false): Guest[] {
  return guests.filter((g) => !layout.assignments[g.id] && (includeDeclined || g.rsvp !== 'declined'))
}

/** Problems worth surfacing in seating mode. */
export interface SeatingIssue {
  kind: 'declined-seated' | 'overfull' | 'dietary'
  message: string
  tableId?: Id
  guestId?: Id
}

export function seatingIssues(layout: Layout, guests: Guest[], seating: Record<Id, TableSeating>, label: (t: Table) => string): SeatingIssue[] {
  const issues: SeatingIssue[] = []
  const byId = new Map(guests.map((g) => [g.id, g]))
  for (const [gid, a] of Object.entries(layout.assignments)) {
    const g = byId.get(gid)
    const t = layout.tables.find((x) => x.id === a.tableId)
    if (g?.rsvp === 'declined' && t) issues.push({ kind: 'declined-seated', message: `${g.name} declined but is seated at ${label(t)}`, guestId: gid, tableId: t.id })
  }
  for (const t of layout.tables) {
    const s = seating[t.id]
    if (s?.overflow.length) issues.push({ kind: 'overfull', message: `${label(t)} has ${s.count} guests for ${t.seats} seats`, tableId: t.id })
  }
  return issues
}
