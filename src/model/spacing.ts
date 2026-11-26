import { FIXTURE_BY_KIND } from './catalog'
import { chairPositions, tableOutline, toWorld, type Pt } from './geometry'
import { tableLabel } from './labels'
import type { Fixture, Id, Layout, Settings, Table } from './types'

export type SpacingKind = 'tables-close' | 'chairs-collide' | 'exit-blocked' | 'outside-room' | 'on-fixture'

export interface SpacingIssue {
  kind: SpacingKind
  severity: 'warn' | 'error'
  message: string
  ids: Id[]
}

function worldOutline(t: Table, s: Settings): Pt[] {
  return tableOutline(t, s.chairDepth).map((p) => toWorld(p, t))
}

function worldChairs(t: Table, s: Settings): Pt[] {
  return chairPositions(t, t.seats, s).map((p) => toWorld(p, t))
}

function minDist(a: Pt[], b: Pt[]): number {
  let m = Infinity
  for (const p of a) for (const q of b) m = Math.min(m, Math.hypot(p.x - q.x, p.y - q.y))
  return m
}

export function pointInPolygon(p: Pt, poly: Pt[]): boolean {
  let inside = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i]
    const b = poly[j]
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside
  }
  return inside
}

/** Point in a fixture's rotated rectangle, optionally a zone in front of it (local y from y0 to y1). */
function inFixtureZone(p: Pt, f: Fixture, y0: number, y1: number): boolean {
  const a = (-f.rotation * Math.PI) / 180
  const dx = p.x - f.x
  const dy = p.y - f.y
  const lx = dx * Math.cos(a) - dy * Math.sin(a)
  const ly = dx * Math.sin(a) + dy * Math.cos(a)
  return Math.abs(lx) <= f.width / 2 && ly >= y0 && ly <= y1
}

/** Fixtures that tables are allowed to sit on (areas meant to hold tables or guests). */
const OVERLAP_OK = new Set(['aisle', 'dance-floor', 'stage', 'kids', 'wheelchair', 'power', 'window'])

/**
 * Spacing & safety check-ups for a layout:
 *  - tables closer than the configured gap (edge to edge),
 *  - chairs of neighbouring tables colliding,
 *  - tables/chairs inside an exit's clear zone,
 *  - tables outside the room outline,
 *  - tables sitting on solid fixtures (pillars, bars, …).
 */
export function spacingIssues(layout: Layout, s: Settings): SpacingIssue[] {
  const out: SpacingIssue[] = []
  const tables = layout.tables
  const outlines = new Map(tables.map((t) => [t.id, worldOutline(t, s)]))
  const chairs = new Map(tables.map((t) => [t.id, worldChairs(t, s)]))
  const radius = (t: Table) => Math.max(...outlines.get(t.id)!.map((p) => Math.hypot(p.x - t.x, p.y - t.y))) + s.chairDepth

  for (let i = 0; i < tables.length; i++) {
    for (let j = i + 1; j < tables.length; j++) {
      const a = tables[i]
      const b = tables[j]
      if (Math.hypot(a.x - b.x, a.y - b.y) > radius(a) + radius(b) + s.tableGap) continue
      // Theatre rows are meant to be close; only check chairs physically overlapping.
      const rows = a.shape === 'row' || b.shape === 'row'
      const ca = chairs.get(a.id)!
      const cb = chairs.get(b.id)!
      const chairGap = ca.length && cb.length ? minDist(ca, cb) : Infinity
      if (chairGap < s.chairWidth * 0.8) {
        out.push({ kind: 'chairs-collide', severity: 'error', message: `Chairs of ${tableLabel(a)} and ${tableLabel(b)} overlap`, ids: [a.id, b.id] })
        continue
      }
      if (rows) continue
      const d = minDist(outlines.get(a.id)!, outlines.get(b.id)!)
      if (d < s.tableGap - 1) {
        const tight = d < 2 * s.chairDepth
        out.push({
          kind: 'tables-close',
          severity: tight ? 'error' : 'warn',
          message: `${tableLabel(a)} and ${tableLabel(b)} are only ${(d / 1000).toFixed(2)} m apart${tight ? ' — chairs can’t push back' : ''}`,
          ids: [a.id, b.id],
        })
      }
    }
  }

  const fixtures = layout.fixtures.filter((f) => !f.offPlan)
  for (const f of fixtures) {
    const def = FIXTURE_BY_KIND[f.kind]
    if (def?.exit) {
      for (const t of tables) {
        const pts = [...outlines.get(t.id)!, ...chairs.get(t.id)!]
        if (pts.some((p) => inFixtureZone(p, f, f.depth / 2, f.depth / 2 + s.exitClearance) || inFixtureZone(p, f, -f.depth / 2 - s.exitClearance, -f.depth / 2)))
          out.push({ kind: 'exit-blocked', severity: f.kind === 'fire-exit' ? 'error' : 'warn', message: `${tableLabel(t)} blocks the ${f.label.toLowerCase()}`, ids: [t.id, f.id] })
      }
    } else if (!OVERLAP_OK.has(f.kind) && !def?.area) {
      for (const t of tables) {
        if (outlines.get(t.id)!.some((p) => inFixtureZone(p, f, -f.depth / 2, f.depth / 2)) || inFixtureZone({ x: t.x, y: t.y }, f, -f.depth / 2, f.depth / 2))
          out.push({ kind: 'on-fixture', severity: 'warn', message: `${tableLabel(t)} overlaps the ${f.label.toLowerCase()}`, ids: [t.id, f.id] })
      }
    }
  }

  const room = layout.room.outline
  if (room.length >= 3) {
    for (const t of tables) {
      if ([...outlines.get(t.id)!, ...chairs.get(t.id)!].some((p) => !pointInPolygon(p, room)))
        out.push({ kind: 'outside-room', severity: 'warn', message: `${tableLabel(t)} sticks out of the room`, ids: [t.id] })
    }
  }
  return out
}
