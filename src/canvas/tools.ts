import { create } from 'zustand'
import { layoutBounds } from '../model/bounds'
import type { Pt } from '../model/geometry'
import { mutateLayout, toast, usePlan, useUi } from '../store/store'
import { fitTo } from './view'

export type Dialog =
  | null
  | { kind: 'calibrate'; a: Pt; b: Pt }
  | { kind: 'guests-import' }
  | { kind: 'room-size' }
  | { kind: 'table-types' }
  | { kind: 'export' }
  | { kind: 'snapshots' }
  | { kind: 'settings' }
  | { kind: 'new-plan' }
  | { kind: 'help' }
  | { kind: 'display' }
  | { kind: 'guest-grid' }
  | { kind: 'dwg' }
  | { kind: 'generate' }
  | { kind: 'add-layout' }
  | { kind: 'off-plan' }
  | { kind: 'autoseat' }
  | { kind: 'rename-layout'; id: string }
  | { kind: 'perspective'; points: Pt[] }
  | { kind: 'wizard' }
  | { kind: 'venue-export' }
  | { kind: 'venue-import' }

export const useDialog = create<{ dialog: Dialog; open: (d: Dialog) => void; close: () => void }>()((set) => ({
  dialog: null,
  open: (dialog) => set({ dialog }),
  close: () => set({ dialog: null }),
}))

export function finishCalibration(a: Pt, b: Pt) {
  useUi.getState().set({ tool: null })
  useDialog.getState().open({ kind: 'calibrate', a, b })
}

/**
 * Apply a calibration: the two picked points are `realMm` apart in reality.
 * Rescales the background image around point `a` so `a` stays put.
 */
export function applyCalibration(a: Pt, b: Pt, realMm: number) {
  const measured = Math.hypot(b.x - a.x, b.y - a.y)
  if (measured <= 0 || realMm <= 0) return
  const k = realMm / measured
  mutateLayout((l) => {
    const bg = l.background
    if (!bg) return
    bg.mmPerPx *= k
    bg.x = a.x + (bg.x - a.x) * k
    bg.y = a.y + (bg.y - a.y) * k
    bg.calibrated = true
  })
  const st = usePlan.getState().data
  const l = st.layouts.find((x) => x.id === useUi.getState().layoutId) ?? st.layouts[0]
  requestAnimationFrame(() => fitTo(layoutBounds(l, st.settings.chairDepth)))
  toast('Scale set. Tables and fixtures now match the floor plan.')
}

export function finishRoom(points: Pt[]) {
  mutateLayout((l) => {
    l.room.outline = points.map((p) => ({ x: Math.round(p.x), y: Math.round(p.y) }))
  })
  useUi.getState().set({ tool: null })
  toast('Room outline saved.')
}

/**
 * Sanity check after calibration: a standard door is ~0.8–2 m wide.
 * Returns a human hint describing what a door would measure.
 */
export function calibrationHint(mmPerPx: number, imagePxWidth: number): string {
  const widthM = (mmPerPx * imagePxWidth) / 1000
  return `The whole floor plan image would be about ${widthM.toFixed(1)} m wide.`
}
