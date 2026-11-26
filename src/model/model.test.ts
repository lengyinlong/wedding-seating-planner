import { describe, expect, it } from 'vitest'
import { formatLength, parseLength, diameterFromCircumference } from './units'
import { chairPositions, maxSeats, seatFit, suggestedSeats } from './geometry'
import { DEFAULT_SETTINGS, newGuest, newLayout, tableFromType } from './factory'
import { nextFreeNumber, numberSequence, parseSkipList, renumberReadingOrder } from './labels'
import { guessMapping, parseDelimited, parseQuickList, parseRsvp, parseSide, rowsToGuests } from './guests'
import { seatingForTable } from './seating'
import { hitSeat } from './hit'
import type { Table, TableGeometry } from './types'

const S = DEFAULT_SETTINGS

describe('units', () => {
  it('parses metric and imperial inputs', () => {
    expect(parseLength('1.8', 'metric')).toBe(1800)
    expect(parseLength('1.8m', 'metric')).toBe(1800)
    expect(parseLength('180cm', 'metric')).toBe(1800)
    expect(parseLength('1800 mm', 'metric')).toBe(1800)
    expect(parseLength('1,8 m', 'metric')).toBe(1800)
    expect(parseLength('6', 'imperial')).toBeCloseTo(1828.8)
    expect(parseLength("6'", 'metric')).toBeCloseTo(1828.8)
    expect(parseLength('6ft 2in', 'metric')).toBeCloseTo(1828.8 + 50.8)
    expect(parseLength(`6' 2"`, 'metric')).toBeCloseTo(1879.6)
    expect(parseLength('72in', 'metric')).toBeCloseTo(1828.8)
    expect(parseLength('abc', 'metric')).toBeNull()
    expect(parseLength('-3', 'metric')).toBeNull()
    expect(parseLength('0', 'metric')).toBeNull()
  })
  it('formats', () => {
    expect(formatLength(1800, 'metric')).toBe('1.8 m')
    expect(formatLength(450, 'metric')).toBe('45 cm')
    expect(formatLength(1828.8, 'imperial')).toBe('6′')
    expect(formatLength(1879.6, 'imperial')).toBe('6′ 2″')
  })
  it('converts circumference to diameter', () => {
    expect(diameterFromCircumference(Math.PI * 1800)).toBeCloseTo(1800)
  })
})

describe('seat suggestions match venue norms', () => {
  const round = (d: number): TableGeometry => ({ shape: 'round', width: d, depth: d })
  it('round tables', () => {
    expect(suggestedSeats(round(1524), S)).toBe(8) // 60" seats 8
    expect(suggestedSeats(round(1800), S)).toBe(10) // 1.8 m Chinese banquet seats 10
    expect(maxSeats(round(1800), S)).toBe(12) // and squeezes 12
  })
  it('rectangles', () => {
    expect(suggestedSeats({ shape: 'rect', width: 2400, depth: 900, rectSeating: 'long-sides' }, S)).toBe(8)
    expect(suggestedSeats({ shape: 'rect', width: 2400, depth: 900, rectSeating: 'all' }, S)).toBe(10)
    expect(suggestedSeats({ shape: 'rect', width: 2400, depth: 900, rectSeating: 'one-side' }, S)).toBe(4)
  })
  it('cabaret leaves the front open', () => {
    const full = suggestedSeats(round(1800), S)
    const cab = suggestedSeats({ ...round(1800), openArcDeg: 90 }, S)
    expect(cab).toBeLessThan(full)
    const chairs = chairPositions({ ...round(1800), openArcDeg: 90 }, cab, S)
    // no chair within the open arc at the top (-y)
    for (const c of chairs) {
      const ang = (Math.atan2(c.y, c.x) * 180) / Math.PI
      expect(Math.abs(ang - -90)).toBeGreaterThan(44)
    }
  })
  it('fit classification', () => {
    expect(seatFit(round(1800), 10, S)).toBe('ok')
    expect(seatFit(round(1800), 12, S)).toBe('cramped')
    expect(seatFit(round(1800), 14, S)).toBe('overfull')
  })
  it('cocktail tables have no seats', () => {
    expect(suggestedSeats({ shape: 'cocktail', width: 800, depth: 800 }, S)).toBe(0)
    expect(chairPositions({ shape: 'cocktail', width: 800, depth: 800 }, 4, S)).toEqual([])
  })
  it('places exactly N chairs, evenly around a round table', () => {
    const chairs = chairPositions(round(1800), 10, S)
    expect(chairs).toHaveLength(10)
    const r = chairs.map((c) => Math.hypot(c.x, c.y))
    for (const x of r) expect(x).toBeCloseTo(r[0])
    expect(r[0]).toBeGreaterThan(900)
  })
  it('distributes chairs on a serpentine', () => {
    const g: TableGeometry = { shape: 'serpentine', width: 0, depth: 760, innerRadius: 1200, arcDeg: 90, arcSeating: 'both' }
    expect(chairPositions(g, 7, S)).toHaveLength(7)
  })
})

describe('table numbering', () => {
  it('skips unlucky numbers', () => {
    expect(numberSequence(5, [4])).toEqual([1, 2, 3, 5, 6])
    expect(numberSequence(3, [1, 2])).toEqual([3, 4, 5])
    expect(parseSkipList('13, 4,4 x 14')).toEqual([4, 13, 14])
  })
  it('next free number fills gaps but respects skips', () => {
    const t = (n: number) => ({ number: n }) as Table
    expect(nextFreeNumber([t(1), t(2), t(3)], [4])).toBe(5)
    expect(nextFreeNumber([t(1), t(3)], [])).toBe(2)
  })
  it('renumbers in reading order with VIP first', () => {
    const mk = (id: string, x: number, y: number, vip = false) => ({ id, x, y, vip, shape: 'round' }) as Table
    const map = renumberReadingOrder([mk('a', 5000, 5000), mk('b', 1000, 5100), mk('c', 3000, 1000), mk('vip', 9000, 9000, true)], [4])
    expect(map).toEqual({ vip: 1, c: 2, b: 3, a: 5 })
  })
})

describe('guest parsing', () => {
  it('quick list with plus-ones and households', () => {
    const g = parseQuickList('Aunty May\nJohn Tan +1\nAh Beng, Ah Lian\n\n')
    expect(g.map((x) => x.name)).toEqual(['Aunty May', 'John Tan', "John Tan's guest", 'Ah Beng', 'Ah Lian'])
    expect(g[2].plusOneOf).toBe(g[1].id)
    expect(g[1].household).toBe(g[2].household)
    expect(g[3].household).toBe(g[4].household)
    expect(g[0].household).toBeUndefined()
  })
  it('parses pasted Excel (tab) and CSV with quotes', () => {
    expect(parseDelimited('Name\tSide\nMay\tBride\n')).toEqual([
      ['Name', 'Side'],
      ['May', 'Bride'],
    ])
    expect(parseDelimited('Name,Notes\n"Tan, John","said ""hi"""\n')).toEqual([
      ['Name', 'Notes'],
      ['Tan, John', 'said "hi"'],
    ])
  })
  it('keeps non-Latin names intact', () => {
    const rows = parseDelimited('Name\n陈大文\nமுருகன்\n')
    const g = rowsToGuests(rows.slice(1), ['name'])
    expect(g.map((x) => x.guest.name)).toEqual(['陈大文', 'முருகன்'])
  })
  it('guesses column mapping', () => {
    expect(guessMapping(['First Name', 'Last Name', 'Meal choice', 'RSVP', 'Bride or Groom', 'Table'])).toEqual(['firstName', 'lastName', 'dietary', 'rsvp', 'side', 'table'])
  })
  it('normalises side and rsvp', () => {
    expect(parseSide("Bride's family")).toBe('bride')
    expect(parseSide('Groom')).toBe('groom')
    expect(parseRsvp('Accepted')).toBe('attending')
    expect(parseRsvp('Regrets')).toBe('declined')
    expect(parseRsvp('')).toBe('pending')
  })
  it('expands plus-one counts', () => {
    const g = rowsToGuests([['Tan', '2']], ['name', 'plusOnes'])
    expect(g).toHaveLength(3)
    expect(g[1].guest.plusOneOf).toBe(g[0].guest.id)
  })
})

describe('seating', () => {
  const layout = newLayout('Reception')
  const type = { id: 't1', name: 'R', shape: 'round' as const, width: 1800, depth: 1800, seats: 4 }
  const table = tableFromType(type, 5000, 5000)
  layout.tables.push(table)
  const gs = ['A', 'B', 'C', 'D', 'E'].map((n) => newGuest(n))
  it('fills exact seats first, then floats, then overflows', () => {
    layout.assignments = {
      [gs[0].id]: { tableId: table.id, pinned: true },
      [gs[1].id]: { tableId: table.id, seat: 0, pinned: true },
      [gs[2].id]: { tableId: table.id, pinned: true },
      [gs[3].id]: { tableId: table.id, pinned: true },
      [gs[4].id]: { tableId: table.id, pinned: true },
    }
    const s = seatingForTable(layout, table, gs.map((g) => g.id))
    expect(s.chairs).toEqual([gs[1].id, gs[0].id, gs[2].id, gs[3].id])
    expect(s.overflow).toEqual([gs[4].id])
    expect(s.count).toBe(5)
  })
  it('hit-tests chairs and tables in room space', () => {
    expect(hitSeat(layout, { x: 5000, y: 5000 }, S)).toEqual({ tableId: table.id })
    const top = { x: 5000, y: 5000 - 900 - S.chairDepth * 0.45 }
    const hit = hitSeat(layout, top, S)
    expect(hit?.tableId).toBe(table.id)
    expect(hit?.seat).toBeTypeOf('number')
    expect(hitSeat(layout, { x: 0, y: 0 }, S)).toBeNull()
  })
})
