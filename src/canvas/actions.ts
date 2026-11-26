import type { Fixture, Table } from '../model/types'
import { newId } from '../model/factory'
import { mutateLayout, toast, usePlan, useUi } from '../store/store'
import { layoutBounds } from '../model/bounds'
import { deleteSelection } from '../ui/Inspector'
import { fitTo } from './view'

/** Shared canvas actions used by the right-click menu and keyboard shortcuts. */

let clipboard: { tables: Table[]; fixtures: Fixture[] } | null = null

export const hasClipboard = () => !!clipboard && clipboard.tables.length + clipboard.fixtures.length > 0

function activeLayout() {
  const d = usePlan.getState().data
  return d.layouts.find((l) => l.id === useUi.getState().layoutId) ?? d.layouts[0]
}

export function copySelection() {
  const sel = useUi.getState().selection
  const l = activeLayout()
  if (!l || !sel.length) return
  const tables = l.tables.filter((t) => sel.includes(t.id)).map((t) => structuredClone(t))
  const fixtures = l.fixtures.filter((f) => sel.includes(f.id)).map((f) => structuredClone(f))
  if (!tables.length && !fixtures.length) return
  clipboard = { tables, fixtures }
  const n = tables.length + fixtures.length
  toast(n === 1 ? 'Copied' : `Copied ${n} items`)
}

/** Paste the clipboard. With `at`, the pasted group is centred there; otherwise offset from the originals. */
export function paste(at?: { x: number; y: number }) {
  if (!clipboard || !hasClipboard()) return
  const items = [...clipboard.tables, ...clipboard.fixtures]
  const cx = items.reduce((s, i) => s + i.x, 0) / items.length
  const cy = items.reduce((s, i) => s + i.y, 0) / items.length
  const dx = at ? at.x - cx : 500
  const dy = at ? at.y - cy : 500
  const { skipNumbers } = usePlan.getState().data.settings
  const ids: string[] = []
  mutateLayout((l) => {
    for (const t of clipboard!.tables) {
      let number: number | undefined
      if (t.number != null) {
        const used = new Set(l.tables.map((x) => x.number))
        number = 1
        while (used.has(number) || skipNumbers.includes(number)) number++
      }
      const c = { ...structuredClone(t), id: newId(), x: t.x + dx, y: t.y + dy, number }
      l.tables.push(c)
      ids.push(c.id)
    }
    for (const f of clipboard!.fixtures) {
      const c = { ...structuredClone(f), id: newId(), x: f.x + dx, y: f.y + dy }
      l.fixtures.push(c)
      ids.push(c.id)
    }
  })
  // Successive keyboard pastes step further out, like Canva.
  if (!at) clipboard = { tables: clipboard.tables.map((t) => ({ ...t, x: t.x + 500, y: t.y + 500 })), fixtures: clipboard.fixtures.map((f) => ({ ...f, x: f.x + 500, y: f.y + 500 })) }
  useUi.getState().set({ selection: ids })
}

export function selectAll() {
  const l = activeLayout()
  if (!l) return
  useUi.getState().set({ selection: [...l.tables.map((t) => t.id), ...l.fixtures.filter((f) => !f.offPlan).map((f) => f.id)] })
}

export function rotateSelection(delta: number) {
  const sel = useUi.getState().selection
  if (!sel.length) return
  const norm = (r: number) => (((r + delta) % 360) + 360) % 360
  mutateLayout((l) => {
    for (const t of l.tables) if (sel.includes(t.id)) t.rotation = norm(t.rotation)
    for (const f of l.fixtures) if (sel.includes(f.id)) f.rotation = norm(f.rotation)
  })
}

/** Line up the centres of the selected items: 'row' = same y, 'column' = same x. */
export function lineUp(dir: 'row' | 'column') {
  const sel = useUi.getState().selection
  mutateLayout((l) => {
    const items = [...l.tables, ...l.fixtures].filter((i) => sel.includes(i.id))
    if (items.length < 2) return
    const key = dir === 'row' ? 'y' : 'x'
    const avg = Math.round(items.reduce((s, i) => s + i[key], 0) / items.length)
    for (const i of items) i[key] = avg
  })
}

/** Space the selected items evenly between the two outermost ones. */
export function distribute(dir: 'across' | 'down') {
  const sel = useUi.getState().selection
  mutateLayout((l) => {
    const key = dir === 'across' ? 'x' : 'y'
    const items = [...l.tables, ...l.fixtures].filter((i) => sel.includes(i.id)).sort((a, b) => a[key] - b[key])
    if (items.length < 3) return
    const first = items[0][key]
    const step = (items[items.length - 1][key] - first) / (items.length - 1)
    items.forEach((i, n) => (i[key] = Math.round(first + step * n)))
  })
}

/** Change drawing order (fixtures always sit beneath tables). */
export function reorder(where: 'front' | 'back') {
  const sel = useUi.getState().selection
  mutateLayout((l) => {
    const move = <T extends { id: string }>(arr: T[]) => {
      const picked = arr.filter((i) => sel.includes(i.id))
      const rest = arr.filter((i) => !sel.includes(i.id))
      return where === 'front' ? [...rest, ...picked] : [...picked, ...rest]
    }
    l.tables = move(l.tables)
    l.fixtures = move(l.fixtures)
  })
}

export function cutSelection() {
  copySelection()
  deleteSelection()
}

export function fitActive() {
  const l = activeLayout()
  if (l) fitTo(layoutBounds(l, usePlan.getState().data.settings.chairDepth))
}
