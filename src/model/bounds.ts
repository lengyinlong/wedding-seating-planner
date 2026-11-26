import { tableRadius } from './geometry'
import type { Layout } from './types'

export interface Bounds {
  minX: number
  minY: number
  maxX: number
  maxY: number
}

export function layoutBounds(l: Layout, chairDepth = 450): Bounds {
  const b: Bounds = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity }
  const add = (x: number, y: number) => {
    b.minX = Math.min(b.minX, x)
    b.minY = Math.min(b.minY, y)
    b.maxX = Math.max(b.maxX, x)
    b.maxY = Math.max(b.maxY, y)
  }
  for (const p of l.room.outline) add(p.x, p.y)
  if (l.background) {
    const bg = l.background
    add(bg.x, bg.y)
    add(bg.x + bg.pxWidth * bg.mmPerPx, bg.y + bg.pxHeight * bg.mmPerPx)
  }
  for (const t of l.tables) {
    const r = tableRadius(t) + chairDepth
    add(t.x - r, t.y - r)
    add(t.x + r, t.y + r)
  }
  for (const f of l.fixtures) {
    if (f.offPlan) continue
    const r = Math.hypot(f.width, f.depth) / 2
    add(f.x - r, f.y - r)
    add(f.x + r, f.y + r)
  }
  if (!Number.isFinite(b.minX)) return { minX: 0, minY: 0, maxX: 20000, maxY: 15000 }
  return b
}
