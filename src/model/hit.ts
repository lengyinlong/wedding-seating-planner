import { chairPositions, tableRadius, type Pt } from './geometry'
import type { Layout, Settings, Table } from './types'

/** Convert a room-space point to a table's local (unrotated) space. */
export function toLocal(p: Pt, t: Pick<Table, 'x' | 'y' | 'rotation'>): Pt {
  const a = (-t.rotation * Math.PI) / 180
  const dx = p.x - t.x
  const dy = p.y - t.y
  return { x: dx * Math.cos(a) - dy * Math.sin(a), y: dx * Math.sin(a) + dy * Math.cos(a) }
}

export interface SeatHit {
  tableId: string
  /** Exact chair index if the point is on a chair. */
  seat?: number
}

/** Find the table (and chair, if any) under a room-space point. */
export function hitSeat(layout: Layout, p: Pt, settings: Settings): SeatHit | null {
  let best: { hit: SeatHit; d: number } | null = null
  for (const t of layout.tables) {
    if (t.seats <= 0) continue
    const local = toLocal(p, t)
    const chairs = chairPositions(t, t.seats, settings)
    chairs.forEach((c, i) => {
      const d = Math.hypot(c.x - local.x, c.y - local.y)
      if (d <= settings.chairWidth * 0.75 && (!best || d < best.d)) best = { hit: { tableId: t.id, seat: i }, d }
    })
    const r = tableRadius(t)
    const d = Math.hypot(local.x, local.y)
    const cur = best as { hit: SeatHit; d: number } | null
    if (d <= r + settings.chairDepth && (!cur || (cur.hit.seat == null && d < cur.d))) best = { hit: { tableId: t.id }, d }
  }
  return (best as { hit: SeatHit } | null)?.hit ?? null
}
