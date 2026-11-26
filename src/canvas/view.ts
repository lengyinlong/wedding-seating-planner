import { create } from 'zustand'
import type Konva from 'konva'

/** Canvas viewport: stage scale is px per mm. */
interface ViewState {
  scale: number
  x: number
  y: number
  width: number
  height: number
  set: (p: Partial<ViewState>) => void
}

export const useView = create<ViewState>()((set) => ({ scale: 0.04, x: 40, y: 40, width: 800, height: 600, set: (p) => set(p) }))

export const MIN_SCALE = 0.003
export const MAX_SCALE = 1.5

/** Shared reference so toolbars/exporters can reach the Konva stage. */
export const stageRef: { current: Konva.Stage | null } = { current: null }

export function fitTo(bounds: { minX: number; minY: number; maxX: number; maxY: number }, pad = 40) {
  const v = useView.getState()
  const w = Math.max(bounds.maxX - bounds.minX, 1000)
  const h = Math.max(bounds.maxY - bounds.minY, 1000)
  const scale = Math.min((v.width - pad * 2) / w, (v.height - pad * 2) / h)
  const s = Math.min(Math.max(scale, MIN_SCALE), MAX_SCALE)
  v.set({ scale: s, x: (v.width - w * s) / 2 - bounds.minX * s, y: (v.height - h * s) / 2 - bounds.minY * s })
}

export function zoomBy(factor: number, center?: { x: number; y: number }) {
  const v = useView.getState()
  const c = center ?? { x: v.width / 2, y: v.height / 2 }
  const s = Math.min(Math.max(v.scale * factor, MIN_SCALE), MAX_SCALE)
  const wx = (c.x - v.x) / v.scale
  const wy = (c.y - v.y) / v.scale
  v.set({ scale: s, x: c.x - wx * s, y: c.y - wy * s })
}

export function screenToWorld(p: { x: number; y: number }) {
  const v = useView.getState()
  return { x: (p.x - v.x) / v.scale, y: (p.y - v.y) / v.scale }
}

// Expose the viewport to end-to-end tests in development builds only.
if (import.meta.env.DEV && typeof window !== 'undefined') (window as unknown as Record<string, unknown>).__seatView = useView
