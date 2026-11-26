import { describe, expect, it } from 'vitest'
import { DEFAULT_SETTINGS, newGuest, newLayout, tableFromType } from './factory'
import { defaultBanquetOptions, defaultTheatreOptions, generateBanquet, generateTheatre, rowLabel, seatLabel } from './presets'
import { autoSeat, checkRules } from './autoseat'
import { spacingIssues } from './spacing'
import { planMerge } from './merge'
import { rowsToGuests } from './guests'
import { suggestedSeats, chairPositions } from './geometry'
import type { Layout, SeatingRule, TableType } from './types'

const S = DEFAULT_SETTINGS
const round18: TableType = { id: 'r18', name: '1.8 m Round', shape: 'round', width: 1800, depth: 1800, seats: 10 }

describe('banquet presets', () => {
  it('Chinese banquet for 300 fits a 30×20 m hall with no spacing errors', () => {
    const l = newLayout('Reception', 'banquet', 30000, 20000)
    const g = generateBanquet(l, [round18], S, defaultBanquetOptions('chinese', 300))
    expect(g.placed).toBe(g.needed)
    expect(g.seats).toBeGreaterThanOrEqual(300)
    expect(g.tables.filter((t) => t.vip)).toHaveLength(1)
    expect(g.fixtures.map((f) => f.kind).sort()).toEqual(['aisle', 'stage'])
    const laid: Layout = { ...l, tables: g.tables, fixtures: g.fixtures }
    const issues = spacingIssues(laid, S).filter((i) => i.kind !== 'on-fixture')
    expect(issues).toEqual([])
    // numbering starts at the VIP table and skips nothing by default
    expect(g.tables.find((t) => t.vip)?.number).toBe(1)
  })
  it('respects skip numbers', () => {
    const l = newLayout('R', 'banquet', 30000, 20000)
    const g = generateBanquet(l, [round18], { ...S, skipNumbers: [4, 13] }, defaultBanquetOptions('western', 120))
    const nums = g.tables.map((t) => t.number)
    expect(nums).not.toContain(4)
    expect(nums).not.toContain(13)
  })
  it('reports when a room is too small', () => {
    const l = newLayout('R', 'banquet', 10000, 8000)
    const g = generateBanquet(l, [round18], S, defaultBanquetOptions('chinese', 400))
    expect(g.placed).toBeLessThan(g.needed)
    expect(g.message).toMatch(/Only/)
  })
  it('sizes a room when none exists', () => {
    const l = newLayout('R', 'banquet', 0, 0)
    const g = generateBanquet(l, [], S, defaultBanquetOptions('cabaret', 100))
    expect(g.outline).toBeDefined()
    expect(g.placed).toBe(g.needed)
    expect(g.newTypes.length).toBeGreaterThan(0)
  })
  it('long tables are joined end to end', () => {
    const l = newLayout('R', 'banquet', 25000, 18000)
    const o = { ...defaultBanquetOptions('long', 96), mainTable: false }
    const g = generateBanquet(l, [], S, o)
    expect(g.seats).toBeGreaterThanOrEqual(96)
    const ys = new Set(g.tables.map((t) => t.y))
    expect(ys.size).toBeLessThan(g.tables.length)
  })
})

describe('theatre rows', () => {
  it('generates rows split by a centre aisle with continuous seat numbers', () => {
    const l = newLayout('Ceremony', 'theatre', 14000, 18000)
    const g = generateTheatre(l, S, defaultTheatreOptions(150))
    expect(g.seats).toBeGreaterThanOrEqual(150)
    const a = g.tables.filter((t) => t.name === 'A')
    expect(a).toHaveLength(2)
    expect(a[0].reserved).toBe("Bride's family")
    expect(a[1].reserved).toBe("Groom's family")
    expect(seatLabel(a[1], 0)).toBe(`A${a[0].seats + 1}`)
    expect(spacingIssues({ ...l, tables: g.tables, fixtures: [] }, S)).toEqual([])
  })
  it('starts rows in front of an existing stage, not under it', () => {
    const l = newLayout('Ceremony', 'theatre', 14000, 18000)
    l.fixtures.push({ id: 's', kind: 'stage', label: 'Stage', x: 7000, y: 1500, width: 6000, depth: 3000, rotation: 0, shape: 'rect' })
    const g = generateTheatre(l, S, defaultTheatreOptions(60))
    expect(Math.min(...g.tables.map((t) => t.y))).toBeGreaterThanOrEqual(3000 + 2000)
    expect(g.fixtures.some((f) => f.kind === 'arch')).toBe(false)
  })
  it('row labels skip I and O', () => {
    expect([0, 7, 8, 12, 13, 23, 24].map(rowLabel)).toEqual(['A', 'H', 'J', 'N', 'P', 'Z', 'AA'])
  })
  it('row chairs line up with the row length', () => {
    const row = { shape: 'row' as const, width: 5400, depth: 450 }
    expect(suggestedSeats(row, S)).toBe(10)
    const c = chairPositions(row, 10, S)
    expect(c[0].x).toBeCloseTo(-2700 + 270)
    expect(c.every((p) => p.y === 0)).toBe(true)
  })
})

describe('auto-seat', () => {
  const mk = () => {
    const l = newLayout('R')
    for (let i = 0; i < 4; i++) {
      const t = tableFromType({ ...round18, seats: 4 }, 3000 * (i + 1), 3000)
      t.number = i + 1
      l.tables.push(t)
    }
    return l
  }
  it('keeps households together, groups together, and never moves pinned guests', () => {
    const l = mk()
    const fam = 'hh1'
    const gs = [
      newGuest('Pinned', { rsvp: 'attending', group: 'Work' }),
      newGuest('Dad', { rsvp: 'attending', household: fam, group: 'Family' }),
      newGuest('Mum', { rsvp: 'attending', household: fam, group: 'Family' }),
      newGuest('Kid', { rsvp: 'attending', household: fam, group: 'Family' }),
      newGuest('Colleague A', { rsvp: 'attending', group: 'Work' }),
      newGuest('Colleague B', { rsvp: 'attending', group: 'Work' }),
      newGuest('Declined', { rsvp: 'declined' }),
      newGuest('Pending', { rsvp: 'pending' }),
    ]
    l.assignments[gs[0].id] = { tableId: l.tables[3].id, pinned: true }
    const r = autoSeat(l, gs, [])
    expect(r.assignments[gs[0].id].tableId).toBe(l.tables[3].id)
    const t = (i: number) => r.assignments[gs[i].id]?.tableId
    expect(t(1)).toBe(t(2))
    expect(t(2)).toBe(t(3))
    expect(t(4)).toBe(t(5))
    expect(t(4)).toBe(l.tables[3].id) // joins the pinned colleague
    expect(r.assignments[gs[6].id]).toBeUndefined()
    expect(r.assignments[gs[7].id]).toBeUndefined()
    expect(autoSeat(l, gs, [], { groupBy: 'group', includePending: true, useVipTables: false }).assignments[gs[7].id]).toBeDefined()
  })
  it('honours keep-apart and keep-together rules', () => {
    const l = mk()
    const gs = ['A', 'B', 'C', 'D'].map((n) => newGuest(n, { rsvp: 'attending' }))
    const rules: SeatingRule[] = [
      { id: 'r1', kind: 'apart', guestIds: [gs[0].id, gs[1].id] },
      { id: 'r2', kind: 'together', guestIds: [gs[2].id, gs[3].id] },
    ]
    const r = autoSeat(l, gs, rules, { groupBy: 'none', includePending: false, useVipTables: false })
    expect(r.assignments[gs[0].id].tableId).not.toBe(r.assignments[gs[1].id].tableId)
    expect(r.assignments[gs[2].id].tableId).toBe(r.assignments[gs[3].id].tableId)
    expect(r.problems).toEqual([])
    const broken = { ...l, assignments: { [gs[0].id]: { tableId: 'x', pinned: true }, [gs[1].id]: { tableId: 'x', pinned: true } } }
    expect(checkRules(broken, gs, rules)).toHaveLength(1)
  })
  it('splits a party that is bigger than any table and reports overflow', () => {
    const l = mk()
    const gs = Array.from({ length: 20 }, (_, i) => newGuest('G' + i, { rsvp: 'attending', household: 'big' }))
    const r = autoSeat(l, gs, [])
    expect(r.placed).toHaveLength(16)
    expect(r.unplaced).toHaveLength(4)
  })
})

describe('spacing check-ups', () => {
  it('flags close tables, blocked exits and tables outside the room', () => {
    const l = newLayout('R', 'banquet', 10000, 10000)
    const a = tableFromType(round18, 2000, 2000)
    const b = tableFromType(round18, 2000 + 1800 + 800, 2000) // 0.8 m gap
    const c = tableFromType(round18, 9800, 8000) // pokes out of the room
    l.tables.push(a, b, c)
    l.fixtures.push({ id: 'exit', kind: 'fire-exit', label: 'Fire exit', x: 2000, y: 9900, width: 1200, depth: 200, rotation: 180, shape: 'rect' })
    l.tables.push(tableFromType(round18, 2000, 8800))
    const kinds = spacingIssues(l, S).map((i) => i.kind).sort()
    expect(kinds).toContain('tables-close')
    expect(kinds).toContain('outside-room')
    expect(kinds).toContain('exit-blocked')
  })
})

describe('smart merge re-import', () => {
  it('matches by id, exact name and close spelling; only compares mapped columns', () => {
    const existing = [
      newGuest('John Tan', { dietary: 'Vegetarian', rsvp: 'pending', externalId: 'R-1' }),
      newGuest('Mary Lim', { dietary: 'Halal', rsvp: 'pending' }),
      newGuest('Ah Beng', { rsvp: 'pending' }),
      newGuest('Removed Person'),
    ]
    const mapping = ['externalId', 'name', 'rsvp'] as const
    const incoming = rowsToGuests(
      [
        ['R-1', 'Johnny Tan', 'Yes'],
        ['', 'mary  lim', 'Yes'],
        ['', 'Ah Beeng', 'No'],
        ['', 'New Friend', 'Yes'],
      ],
      [...mapping],
    )
    const plan = planMerge(existing, incoming, [...mapping])
    expect(plan.matched.map((m) => [m.existing.name, m.how])).toEqual([
      ['John Tan', 'id'],
      ['Mary Lim', 'name'],
      ['Ah Beng', 'similar'],
    ])
    const john = plan.matched[0]
    expect(john.changes.map((c) => c.field)).toEqual(['name', 'rsvp'])
    // dietary wasn't in the sheet, so it is not touched
    expect(plan.matched[1].changes.map((c) => c.field)).toEqual(['rsvp'])
    expect(plan.added.map((a) => a.guest.name)).toEqual(['New Friend'])
    expect(plan.missing.map((g) => g.name)).toEqual(['Removed Person'])
  })
})
