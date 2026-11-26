import { describe, expect, it } from 'vitest'
import { apply, homography, orderCorners } from './homography'
import { sampleWedding } from './sample'
import { spacingIssues } from './spacing'
import { checkRules } from './autoseat'
import { crc32, embedInPng, extractFromPng } from '../io/pngEmbed'
import { readBundle, venueTemplate, writeBundle } from '../io/bundle'
import { newGuest, newWedding, tableFromType } from './factory'

describe('perspective', () => {
  it('maps a skewed quad onto a rectangle exactly at the corners', () => {
    const quad = [
      { x: 120, y: 80 },
      { x: 900, y: 140 },
      { x: 980, y: 700 },
      { x: 60, y: 620 },
    ]
    const rect = [
      { x: 0, y: 0 },
      { x: 2000, y: 0 },
      { x: 2000, y: 1500 },
      { x: 0, y: 1500 },
    ]
    const h = homography(rect, quad)
    rect.forEach((p, i) => {
      const q = apply(h, p)
      expect(q.x).toBeCloseTo(quad[i].x, 6)
      expect(q.y).toBeCloseTo(quad[i].y, 6)
    })
  })
  it('orders corners clicked in any order as TL, TR, BR, BL', () => {
    const tl = { x: 10, y: 10 }
    const tr = { x: 100, y: 20 }
    const br = { x: 95, y: 90 }
    const bl = { x: 5, y: 80 }
    expect(orderCorners([br, tl, bl, tr])).toEqual([tl, tr, br, bl])
  })
  it('rejects degenerate corners', () => {
    const line = [0, 1, 2, 3].map((i) => ({ x: i, y: i }))
    expect(() => homography(line, line)).toThrow(/corners/)
  })
})

describe('editable data inside PNG', () => {
  // 1×1 transparent PNG
  const png = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII='), (c) => c.charCodeAt(0))
  it('crc32 matches the PNG spec', () => {
    expect(crc32(new TextEncoder().encode('IEND'))).toBe(0xae426082)
  })
  it('round-trips a whole plan through a picture', async () => {
    const w = newWedding('Hidden plan')
    w.guests.push(newGuest('陈美丽'))
    const bundle = await writeBundle(w, {})
    const out = await embedInPng(new Blob([png], { type: 'image/png' }), bundle)
    const bytes = new Uint8Array(await out.arrayBuffer())
    // still a valid PNG ending in IEND
    expect(String.fromCharCode(...bytes.slice(-8, -4))).toBe('IEND')
    const inner = await extractFromPng(out)
    expect(inner).not.toBeNull()
    const back = await readBundle(inner!)
    expect(back.data.guests[0].name).toBe('陈美丽')
  })
  it('returns null for pictures without plan data', async () => {
    expect(await extractFromPng(new Blob([png]))).toBeNull()
  })
})

describe('venue templates', () => {
  it('keep the room, fixtures and tables but no guests, seats or programme', async () => {
    const w = newWedding('Ours')
    const l = w.layouts[0]
    const t = tableFromType(w.tableTypes[0], 3000, 3000)
    l.tables.push(t)
    const g = newGuest('Secret Guest', { phone: '+65 1234' })
    w.guests.push(g)
    l.assignments[g.id] = { tableId: t.id, pinned: true }
    w.programmes.push({ id: 'p', name: 'Dinner', startTime: '19:00', items: [] })
    const v = venueTemplate(w, l.id, 'Grand Ballroom')
    expect(v.name).toBe('Grand Ballroom')
    expect(v.guests).toEqual([])
    expect(v.programmes).toEqual([])
    expect(v.layouts[0].tables).toHaveLength(1)
    expect(v.layouts[0].assignments).toEqual({})
    const back = await readBundle(await writeBundle(v, {}, 'venue'))
    expect(back.kind).toBe('venue')
    expect(JSON.stringify(back.data)).not.toContain('Secret Guest')
  })
})

describe('sample wedding', () => {
  const w = sampleWedding(new Date(2026, 0, 1))
  it('is complete and believable', () => {
    expect(w.guests.length).toBeGreaterThan(120)
    expect(w.layouts.map((l) => l.name)).toEqual(['Ceremony', 'Reception'])
    expect(w.programmes).toHaveLength(2)
    expect(w.programmes[0].date).toBe('2026-04-14')
    for (const l of w.layouts) {
      const coming = w.guests.filter((g) => g.rsvp === 'attending').length
      expect(Object.keys(l.assignments).length).toBe(coming)
    }
  })
  it('has a clean layout with no broken rules', () => {
    const rec = w.layouts[1]
    expect(spacingIssues(rec, w.settings).filter((i) => i.severity === 'error')).toEqual([])
    expect(checkRules(rec, w.guests, w.rules)).toEqual([])
  })
  it('is deterministic', () => {
    expect(sampleWedding(new Date(2026, 0, 1)).guests.map((g) => g.name)).toEqual(w.guests.map((g) => g.name))
  })
})
