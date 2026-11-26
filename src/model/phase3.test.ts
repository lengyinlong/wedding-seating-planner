import { describe, expect, it } from 'vitest'
import { formatTime, formatTime12, newItem, nowMinutes, nowNext, parseTime, people, programmeFromTemplate, similarPeople, timeline } from './programme'
import { newGuest, newLayout, newWedding, tableFromType } from './factory'
import type { Programme } from './types'
import { buildSheetHtml, sheetData } from '../io/dayof'
import { guestProgrammeHtml, runSheetHtml } from '../io/programmePrint'

const prog = (items: Programme['items'], start = '19:00', date?: string): Programme => ({ id: 'p', name: 'Dinner', startTime: start, items, date })

describe('times', () => {
  it('parses many formats', () => {
    expect(parseTime('19:30')).toBe(1170)
    expect(parseTime('7:30pm')).toBe(1170)
    expect(parseTime('7.30 PM')).toBe(1170)
    expect(parseTime('1930')).toBe(1170)
    expect(parseTime('12am')).toBe(0)
    expect(parseTime('25:00')).toBeNull()
    expect(parseTime('abc')).toBeNull()
    expect(formatTime(1170)).toBe('19:30')
    expect(formatTime(1440 + 30)).toBe('00:30')
    expect(formatTime12(1170)).toBe('7:30 pm')
  })
})

describe('timeline', () => {
  it('flows items and shifts everything after a change', () => {
    const a = { ...newItem('A', 30) }
    const b = { ...newItem('B', 15) }
    const c = { ...newItem('C', 10) }
    let t = timeline(prog([a, b, c]))
    expect(t.map((i) => formatTime(i.start))).toEqual(['19:00', '19:30', '19:45'])
    t = timeline(prog([{ ...a, durationMin: 45 }, b, c]))
    expect(t.map((i) => formatTime(i.start))).toEqual(['19:00', '19:45', '20:00'])
  })
  it('respects pinned times, flags overlaps and gaps, and crosses midnight', () => {
    const t = timeline(
      prog([
        { ...newItem('Dinner', 120) },
        { ...newItem('March-in', 5), fixedTime: '20:30' }, // before dinner ends -> overlap
        { ...newItem('Late', 10), fixedTime: '23:50' }, // gap
        { ...newItem('After midnight', 30) },
      ]),
    )
    expect(t[1].overlap).toBe(true)
    expect(t[2].gapBefore).toBeGreaterThan(0)
    expect(formatTime(t[3].start)).toBe('00:00')
    expect(t[3].start).toBe(24 * 60)
  })
  it('now / next on the day', () => {
    const p = prog([newItem('A', 30), newItem('B', 30)], '19:00', '2027-03-14')
    const items = timeline(p)
    const at = (h: number, m: number) => nowMinutes(p, new Date(2027, 2, 14, h, m))
    expect(nowNext(items, at(19, 10)).now?.title).toBe('A')
    expect(nowNext(items, at(19, 10)).next?.title).toBe('B')
    expect(nowNext(items, at(18, 0)).now).toBeUndefined()
    expect(nowNext(items, at(18, 0)).next?.title).toBe('A')
    expect(nowNext(items, null)).toEqual({})
  })
})

describe('people', () => {
  it('groups spellings and spots likely typos', () => {
    const p = prog([
      { ...newItem('a'), owners: ['MC', 'Uncle Tan'] },
      { ...newItem('b'), owners: ['mc ', 'Uncle Tann'] },
      { ...newItem('c'), owners: ['AV crew'] },
    ])
    const list = people([p])
    expect(list.map((x) => x.name)).toEqual(['AV crew', 'MC', 'Uncle Tan', 'Uncle Tann'])
    expect(list.find((x) => x.name === 'MC')?.items).toBe(2)
    const sim = similarPeople(list).map(([a, b]) => [a.name, b.name])
    expect(sim).toEqual([['Uncle Tan', 'Uncle Tann']])
  })
})

describe('templates', () => {
  it('links locations to fixtures on the layout when they exist', () => {
    const p = programmeFromTemplate('chinese-dinner', 'Dinner', 'L1', (k) => (k === 'stage' ? 'stage-1' : undefined))
    expect(p.items.length).toBeGreaterThan(8)
    expect(p.items.find((i) => i.title.startsWith('Yam seng'))?.locationFixtureId).toBe('stage-1')
    expect(p.items.find((i) => i.title.startsWith('Guests arrive'))?.locationText).toBe('Reception desk')
  })
})

describe('day-of sheets', () => {
  const w = newWedding('Mei & Daniel')
  const l = newLayout('Reception')
  const t = tableFromType({ id: 'r', name: 'R', shape: 'round', width: 1800, depth: 1800, seats: 10 }, 1000, 1000)
  t.number = 7
  l.tables.push(t)
  const may = newGuest('陈美丽', { rsvp: 'attending', dietary: 'Vegetarian', phone: '+65 9999 0000' })
  const gone = newGuest('Declined Dan', { rsvp: 'declined' })
  l.assignments[may.id] = { tableId: t.id, pinned: true }
  w.layouts = [l]
  w.guests = [may, gone]
  w.programmes = [{ ...prog([{ ...newItem('March-in', 5), owners: ['MC'], av: { music: 'Song </script><b>' } }, { ...newItem('Toast', 5), owners: ['Best man'] }]), layoutId: l.id }]

  it('highlights only the person’s items and can hide the rest', () => {
    const d = sheetData(w, { personKey: 'mc', personName: 'MC' })
    expect(d.events[0].items.map((i) => i.mine)).toEqual([true, false])
    expect(sheetData(w, { personKey: 'mc', personName: 'MC', onlyMine: true }).events[0].items).toHaveLength(1)
  })
  it('receptionist edition has seats but no phone numbers, and dietary only when asked', () => {
    const d = sheetData(w, { guestLookup: true })
    expect(d.guests).toEqual([{ n: '陈美丽', h: undefined, d: undefined, seats: ['Reception: Table 7'] }])
    expect(JSON.stringify(d)).not.toContain('9999')
    expect(sheetData(w, { guestLookup: true, includeDietary: true }).guests?.[0].d).toBe('Vegetarian')
  })
  it('produces a self-contained HTML file that cannot be broken by guest/programme text', () => {
    const html = buildSheetHtml(sheetData(w, { guestLookup: true }))
    expect(html.startsWith('<!doctype html>')).toBe(true)
    expect(html).not.toMatch(/<script[^>]+src=/)
    expect(html).not.toContain('Song </script>')
    expect(html).toContain('\\u003c/script>')
  })
  it('guest programme hides crew-only items and crew details', () => {
    w.programmes[0].items[1].guestFacing = false
    const g = guestProgrammeHtml(w, w.programmes, { showTimes: true, subtitle: '' })
    expect(g).toContain('March-in')
    expect(g).not.toContain('Toast')
    expect(g).not.toContain('MC')
    const r = runSheetHtml(w, w.programmes)
    expect(r).toContain('Best man')
    expect(r).toContain('Song &lt;/script&gt;')
  })
})
