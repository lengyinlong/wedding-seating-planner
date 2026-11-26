import type { Mm, Settings, TableGeometry } from './types'

export interface Pt {
  x: number
  y: number
}

/** A chair position in table-local coordinates (table centred at origin, unrotated). */
export interface ChairPos extends Pt {
  /** Rotation (deg) so that the chair faces the table. */
  angle: number
}

/** A path along which chairs are distributed. at(t) gives the point on the table edge and outward normal. */
interface Segment {
  length: number
  at(t: number): { x: number; y: number; nx: number; ny: number }
}

const deg = (r: number) => (r * 180) / Math.PI
const rad = (d: number) => (d * Math.PI) / 180

function arcSegment(r: number, startDeg: number, sweepDeg: number, outward = true): Segment {
  return {
    length: Math.abs(rad(sweepDeg)) * r,
    at(t) {
      const a = rad(startDeg + sweepDeg * t)
      const nx = Math.cos(a)
      const ny = Math.sin(a)
      return { x: r * nx, y: r * ny, nx: outward ? nx : -nx, ny: outward ? ny : -ny }
    },
  }
}

function lineSegment(x1: number, y1: number, x2: number, y2: number, nx: number, ny: number): Segment {
  return {
    length: Math.hypot(x2 - x1, y2 - y1),
    at(t) {
      return { x: x1 + (x2 - x1) * t, y: y1 + (y2 - y1) * t, nx, ny }
    },
  }
}

function ellipseSegment(a: number, b: number): Segment {
  // Arc-length parametrisation via a lookup table.
  const N = 720
  const cum: number[] = [0]
  let prev = { x: a, y: 0 }
  for (let i = 1; i <= N; i++) {
    const t = (i / N) * Math.PI * 2
    const p = { x: a * Math.cos(t), y: b * Math.sin(t) }
    cum.push(cum[i - 1] + Math.hypot(p.x - prev.x, p.y - prev.y))
    prev = p
  }
  const total = cum[N]
  return {
    length: total,
    at(u) {
      const target = u * total
      let lo = 0
      let hi = N
      while (lo < hi) {
        const mid = (lo + hi) >> 1
        if (cum[mid] < target) lo = mid + 1
        else hi = mid
      }
      const i = Math.max(1, lo)
      const frac = (target - cum[i - 1]) / (cum[i] - cum[i - 1] || 1)
      const t = ((i - 1 + frac) / N) * Math.PI * 2
      const nx = b * Math.cos(t)
      const ny = a * Math.sin(t)
      const nl = Math.hypot(nx, ny) || 1
      return { x: a * Math.cos(t), y: b * Math.sin(t), nx: nx / nl, ny: ny / nl }
    },
  }
}

/** Chair-bearing edges of a table. "Front" (where a cabaret opening goes) is -y (top of screen). */
function seatSegments(g: TableGeometry): Segment[] {
  const w = g.width
  const d = g.depth
  switch (g.shape) {
    case 'cocktail':
      return []
    case 'round': {
      const r = w / 2
      const open = Math.min(Math.max(g.openArcDeg ?? 0, 0), 300)
      if (open <= 0) return [closedLoop(arcSegment(r, -90, 360))]
      // opening centred at -90 (top); chairs from -90+open/2 sweeping round to -90-open/2
      return [arcSegment(r, -90 + open / 2, 360 - open)]
    }
    case 'oval':
      return [closedLoop(ellipseSegment(w / 2, d / 2))]
    case 'halfmoon': {
      // flat edge at top (-y), curved edge towards +y. Table origin at circle centre.
      return [arcSegment(w / 2, 0, 180)]
    }
    case 'serpentine': {
      const inner = g.innerRadius ?? 1000
      const outer = inner + d
      const sweep = g.arcDeg ?? 90
      const start = 90 - sweep / 2 // arc bulges towards +y
      const sides = g.arcSeating ?? 'outer'
      const segs: Segment[] = []
      if (sides === 'outer' || sides === 'both') segs.push(arcSegment(outer, start, sweep))
      if ((sides === 'inner' || sides === 'both') && inner > 0) segs.push(arcSegment(inner, start, sweep, false))
      return segs
    }
    case 'square':
    case 'rect': {
      const hw = w / 2
      const hd = d / 2
      const top = lineSegment(-hw, -hd, hw, -hd, 0, -1)
      const bottom = lineSegment(hw, hd, -hw, hd, 0, 1)
      const left = lineSegment(-hw, hd, -hw, -hd, -1, 0)
      const right = lineSegment(hw, -hd, hw, hd, 1, 0)
      switch (g.rectSeating ?? (g.shape === 'square' ? 'all' : 'long-sides')) {
        case 'all':
          return [top, right, bottom, left]
        case 'long-sides':
          return [top, bottom]
        case 'one-side':
          return [top]
        case 'ends-and-one-side':
          return [left, top, right]
      }
    }
  }
  return []
}

/** Mark a segment as a closed loop: distributing N chairs should not put one at both t=0 and t=1. */
function closedLoop(s: Segment): Segment & { closed: true } {
  return Object.assign(s, { closed: true as const })
}

function isClosed(s: Segment): boolean {
  return (s as { closed?: boolean }).closed === true
}

export function pitch(settings: Pick<Settings, 'chairWidth' | 'chairGap'>): Mm {
  return settings.chairWidth + settings.chairGap
}

/** Comfortable seat count for a table geometry. */
export function suggestedSeats(g: TableGeometry, settings: Pick<Settings, 'chairWidth' | 'chairGap'>): number {
  const p = pitch(settings)
  return seatSegments(g).reduce((n, s) => n + Math.floor((s.length + (isClosed(s) ? 0 : settings.chairGap)) / p), 0)
}

/** Absolute max: chairs shoulder to shoulder, no gap. */
export function maxSeats(g: TableGeometry, settings: Pick<Settings, 'chairWidth'>): number {
  return seatSegments(g).reduce((n, s) => n + Math.floor(s.length / settings.chairWidth), 0)
}

export type SeatFit = 'ok' | 'cramped' | 'overfull'

export function seatFit(g: TableGeometry, seats: number, settings: Pick<Settings, 'chairWidth' | 'chairGap'>): SeatFit {
  if (seats <= suggestedSeats(g, settings)) return 'ok'
  if (seats <= maxSeats(g, settings)) return 'cramped'
  return 'overfull'
}

/**
 * Distribute `seats` chairs around the table, proportional to each edge's length.
 * Returns positions in table-local coordinates.
 */
export function chairPositions(g: TableGeometry, seats: number, settings: Pick<Settings, 'chairDepth'>): ChairPos[] {
  const segs = seatSegments(g)
  if (seats <= 0 || segs.length === 0) return []
  const total = segs.reduce((a, s) => a + s.length, 0)
  // Largest-remainder allocation of seats to segments.
  const raw = segs.map((s) => (s.length / total) * seats)
  const alloc = raw.map(Math.floor)
  let left = seats - alloc.reduce((a, b) => a + b, 0)
  const order = raw.map((r, i) => ({ i, rem: r - Math.floor(r) })).sort((a, b) => b.rem - a.rem || a.i - b.i)
  for (let k = 0; left > 0; k = (k + 1) % order.length, left--) alloc[order[k].i]++

  const offset = settings.chairDepth * 0.45
  const out: ChairPos[] = []
  segs.forEach((s, i) => {
    const n = alloc[i]
    for (let j = 0; j < n; j++) {
      // Closed loops: evenly spaced, n positions. Open edges: centred slots.
      const t = isClosed(s) ? j / n : (j + 0.5) / n
      const p = s.at(t)
      out.push({
        x: p.x + p.nx * offset,
        y: p.y + p.ny * offset,
        angle: deg(Math.atan2(p.ny, p.nx)) + 90,
      })
    }
  })
  return out
}

/** Rotate & translate a local point into room space. */
export function toWorld(local: Pt, origin: Pt & { rotation: number }): Pt {
  const a = rad(origin.rotation)
  const c = Math.cos(a)
  const s = Math.sin(a)
  return { x: origin.x + local.x * c - local.y * s, y: origin.y + local.x * s + local.y * c }
}

/** Axis-aligned extents of the table top in local space, used for hit/spacing checks. */
export function tableRadius(g: TableGeometry): number {
  if (g.shape === 'serpentine') return (g.innerRadius ?? 1000) + g.depth
  return Math.hypot(g.width, g.depth) / 2
}

/** Distance between two room-space points. */
export function dist(a: Pt, b: Pt): number {
  return Math.hypot(a.x - b.x, a.y - b.y)
}
