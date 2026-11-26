import { create } from 'zustand'
import { temporal } from 'zundo'
import { produce } from 'immer'
import type { AssetMap, Id, Layout, WeddingData } from '../model/types'
import { newId, newWedding } from '../model/factory'

/* ----------------------------- Plan data (undoable) ----------------------------- */

interface PlanState {
  data: WeddingData
  /** Mutate the plan with an immer recipe. Every call is one undo step. */
  mutate: (recipe: (d: WeddingData) => void) => void
  replace: (data: WeddingData) => void
}

export const usePlan = create<PlanState>()(
  temporal(
    (set) => ({
      data: newWedding(),
      mutate: (recipe) =>
        set((s) => ({
          data: produce(s.data, (d) => {
            recipe(d)
            d.updatedAt = new Date().toISOString()
          }),
        })),
      replace: (data) => set({ data }),
    }),
    {
      partialize: (s) => ({ data: s.data }),
      limit: 300,
      // Don't record steps that only touch bookkeeping fields.
      equality: (a, b) => a.data === b.data,
    },
  ),
)

export const undo = () => usePlan.temporal.getState().undo()
export const redo = () => usePlan.temporal.getState().redo()
export const clearHistory = () => usePlan.temporal.getState().clear()

/** Replace the whole plan (open file / new plan) without making it undoable. */
export function loadPlan(data: WeddingData, assets: AssetMap) {
  usePlan.getState().replace(data)
  clearHistory()
  useAssets.getState().setAll(assets)
  const ui = useUi.getState()
  ui.set({ layoutId: data.layouts[0]?.id ?? '', selection: [], tool: null })
}

/* ----------------------------- Assets (binary) ----------------------------- */

interface AssetState {
  assets: AssetMap
  urls: Record<Id, string>
  add: (asset: AssetMap[string]) => Id
  setAll: (assets: AssetMap) => void
}

export const useAssets = create<AssetState>()((set, get) => ({
  assets: {},
  urls: {},
  add: (asset) => {
    const id = newId()
    set({ assets: { ...get().assets, [id]: asset }, urls: { ...get().urls, [id]: URL.createObjectURL(asset.blob) } })
    return id
  },
  setAll: (assets) => {
    Object.values(get().urls).forEach((u) => URL.revokeObjectURL(u))
    set({ assets, urls: Object.fromEntries(Object.entries(assets).map(([id, a]) => [id, URL.createObjectURL(a.blob)])) })
  },
}))

/* ----------------------------- UI state (not saved) ----------------------------- */

export type Mode = 'design' | 'seating' | 'programme' | 'dayof'

export type Tool =
  | null
  | { kind: 'table'; typeId: Id }
  | { kind: 'fixture'; fixtureKind: string }
  | { kind: 'calibrate'; points: { x: number; y: number }[] }
  | { kind: 'room'; points: { x: number; y: number }[] }
  | { kind: 'perspective'; points: { x: number; y: number }[] }

export type ColourBy = 'none' | 'side' | 'group' | 'dietary' | 'rsvp'

export interface Filters {
  side: string[]
  group: string[]
  dietary: string[]
  rsvp: string[]
  flags: string[]
}

export const EMPTY_FILTERS: Filters = { side: [], group: [], dietary: [], rsvp: [], flags: [] }

interface UiState {
  mode: Mode
  layoutId: Id
  selection: Id[]
  tool: Tool
  colourBy: ColourBy
  filters: Filters
  search: string
  /** Guest currently being dragged from the list (HTML DnD -> canvas). */
  draggingGuest: Id | null
  showGrid: boolean
  snap: boolean
  saveHandleName: string | null
  dirtySinceFileSave: boolean
  toast: { text: string; kind: 'info' | 'error' } | null
  /** Shown as an "Auto-seated N — Undo" bar after auto-seat. */
  lastAutoSeat: { count: number; at: number } | null
  /** Full-screen "working…" message (e.g. while rendering floor plans). */
  busy: string | null
  /** Order-of-service drawer open (available in every mode). */
  showProgramme: boolean
  /** Full-screen "immersive" view: top bar hidden; panel visibility tracked here so it doesn't overwrite saved prefs. */
  immersive: { left: boolean; right: boolean } | null
  set: (p: Partial<UiState>) => void
}

export const useUi = create<UiState>()((set) => ({
  mode: 'design',
  layoutId: '',
  selection: [],
  tool: null,
  colourBy: 'side',
  filters: EMPTY_FILTERS,
  search: '',
  draggingGuest: null,
  showGrid: true,
  snap: true,
  saveHandleName: null,
  dirtySinceFileSave: false,
  toast: null,
  lastAutoSeat: null,
  busy: null,
  showProgramme: false,
  immersive: null,
  set: (p) => set(p),
}))

export function toast(text: string, kind: 'info' | 'error' = 'info') {
  useUi.getState().set({ toast: { text, kind } })
  setTimeout(() => {
    if (useUi.getState().toast?.text === text) useUi.getState().set({ toast: null })
  }, 4000)
}

/* ----------------------------- Selectors ----------------------------- */

export function useActiveLayout(): Layout {
  const layoutId = useUi((s) => s.layoutId)
  return usePlan((s) => s.data.layouts.find((l) => l.id === layoutId) ?? s.data.layouts[0])
}

/** Mutate the active layout. */
export function mutateLayout(recipe: (l: Layout, d: WeddingData) => void) {
  const id = useUi.getState().layoutId
  usePlan.getState().mutate((d) => {
    const l = d.layouts.find((x) => x.id === id) ?? d.layouts[0]
    if (l) recipe(l, d)
  })
}
