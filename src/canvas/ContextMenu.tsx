import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { IS_MAC, kbd } from '../ui/shortcuts'
import { toggleFullscreen } from '../ui/panels'
import { copySelection, cutSelection, distribute, hasClipboard, lineUp, paste, reorder, rotateSelection, selectAll } from './actions'
import { fitTo, useView } from './view'
import { layoutBounds } from '../model/bounds'
import { redo, undo, usePlan, useActiveLayout, useUi } from '../store/store'
import { deleteSelection, duplicateSelection } from '../ui/Inspector'

export interface MenuState {
  /** Screen position relative to the canvas container. */
  x: number
  y: number
  /** World position (mm) that was right-clicked, used for "Paste here". */
  world: { x: number; y: number }
  /** True when the click landed on a table or fixture. */
  onItem: boolean
}


type Item = { label: string; keys?: string; run: () => void; disabled?: boolean; danger?: boolean; checked?: boolean } | 'sep' | { label: string; sub: Item[] }

export function ContextMenu({ menu, onClose }: { menu: MenuState; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState({ x: menu.x, y: menu.y })
  const [openSub, setOpenSub] = useState<string | null>(null)
  const [flip, setFlip] = useState(false)
  const mode = useUi((s) => s.mode)
  const selection = useUi((s) => s.selection)
  const showGrid = useUi((s) => s.showGrid)
  const snap = useUi((s) => s.snap)
  const layout = useActiveLayout()
  const chairDepth = usePlan((s) => s.data.settings.chairDepth)
  const canUndo = usePlan.temporal.getState().pastStates.length > 0
  const canRedo = usePlan.temporal.getState().futureStates.length > 0

  // Keep the menu inside the canvas.
  useLayoutEffect(() => {
    const el = ref.current
    const parent = el?.parentElement
    if (!el || !parent) return
    const x = Math.min(menu.x, parent.clientWidth - el.offsetWidth - 4)
    const y = Math.min(menu.y, parent.clientHeight - el.offsetHeight - 4)
    setPos({ x: Math.max(4, x), y: Math.max(4, y) })
    setFlip(parent.clientWidth - (x + el.offsetWidth) < 200)
  }, [menu.x, menu.y])

  // Close on outside click, Escape, scroll/zoom or window resize.
  useEffect(() => {
    const down = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && onClose()
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        onClose()
      }
    }
    const unsub = useView.subscribe(onClose)
    window.addEventListener('pointerdown', down, true)
    window.addEventListener('keydown', key, true)
    window.addEventListener('resize', onClose)
    return () => {
      unsub()
      window.removeEventListener('pointerdown', down, true)
      window.removeEventListener('keydown', key, true)
      window.removeEventListener('resize', onClose)
    }
  }, [onClose])

  const design = mode === 'design'
  const sel = selection.filter((id) => layout.tables.some((t) => t.id === id) || layout.fixtures.some((f) => f.id === id))
  const n = sel.length
  const setUi = useUi.getState().set

  let items: Item[]
  if (design && menu.onItem && n > 0) {
    items = [
      { label: 'Copy', keys: kbd('mod+c'), run: copySelection },
      { label: 'Cut', keys: kbd('mod+x'), run: cutSelection },
      { label: 'Paste', keys: kbd('mod+v'), run: () => paste(menu.world), disabled: !hasClipboard() },
      { label: 'Duplicate', keys: kbd('mod+d'), run: duplicateSelection },
      { label: n > 1 ? `Delete ${n} items` : 'Delete', keys: kbd('del'), run: deleteSelection, danger: true },
      'sep',
      { label: 'Rotate right 15°', keys: kbd('r'), run: () => rotateSelection(15) },
      { label: 'Rotate left 15°', keys: kbd('shift+r'), run: () => rotateSelection(-15) },
      ...(n >= 2
        ? [
            {
              label: 'Align',
              sub: [
                { label: 'Line up in a row', run: () => lineUp('row') },
                { label: 'Line up in a column', run: () => lineUp('column') },
                'sep' as const,
                { label: 'Space evenly across', run: () => distribute('across'), disabled: n < 3 },
                { label: 'Space evenly down', run: () => distribute('down'), disabled: n < 3 },
              ],
            },
          ]
        : []),
      {
        label: 'Layer',
        sub: [
          { label: 'Bring to front', keys: kbd('mod+shift+]'), run: () => reorder('front') },
          { label: 'Send to back', keys: kbd('mod+shift+['), run: () => reorder('back') },
        ],
      },
    ]
  } else {
    items = [
      ...(design
        ? ([
            { label: 'Paste here', keys: kbd('mod+v'), run: () => paste(menu.world), disabled: !hasClipboard() },
            { label: 'Select all', keys: kbd('mod+a'), run: selectAll, disabled: layout.tables.length + layout.fixtures.length === 0 },
            'sep',
          ] as Item[])
        : []),
      { label: 'Undo', keys: kbd('mod+z'), run: undo, disabled: !canUndo },
      { label: 'Redo', keys: kbd(IS_MAC ? 'mod+shift+z' : 'mod+y'), run: redo, disabled: !canRedo },
      'sep',
      { label: 'Zoom to fit', keys: kbd('mod+0'), run: () => fitTo(layoutBounds(layout, chairDepth)) },
      { label: 'Full screen', keys: kbd('f'), run: toggleFullscreen },
      { label: 'Show grid', keys: kbd("mod+'"), run: () => setUi({ showGrid: !showGrid }), checked: showGrid },
      ...(design ? [{ label: 'Snap to grid', run: () => setUi({ snap: !snap }), checked: snap }] : []),
    ]
  }

  const render = (list: Item[]) =>
    list.map((it, i) => {
      if (it === 'sep') return <div key={'sep' + i} className="ctx-sep" role="separator" />
      if ('sub' in it)
        return (
          <div key={it.label} className="ctx-sub" onMouseEnter={() => setOpenSub(it.label)} onMouseLeave={() => setOpenSub(null)}>
            <button role="menuitem" aria-haspopup="menu" aria-expanded={openSub === it.label} onClick={() => setOpenSub(openSub === it.label ? null : it.label)}>
              <span>{it.label}</span>
              <span className="ctx-keys">›</span>
            </button>
            {openSub === it.label && (
              <div className={`ctx-menu ctx-flyout${flip ? ' flip' : ''}`} role="menu">
                {render(it.sub)}
              </div>
            )}
          </div>
        )
      return (
        <button
          key={it.label}
          role={it.checked != null ? 'menuitemcheckbox' : 'menuitem'}
          aria-checked={it.checked}
          disabled={it.disabled}
          className={it.danger ? 'danger-text' : undefined}
          onClick={() => {
            it.run()
            onClose()
          }}
        >
          <span>
            {it.checked != null && <span className="ctx-check">{it.checked ? '✓' : ''}</span>}
            {it.label}
          </span>
          {it.keys && <span className="ctx-keys">{it.keys}</span>}
        </button>
      )
    })

  return (
    <div ref={ref} className="ctx-menu" role="menu" style={{ left: pos.x, top: pos.y }} onContextMenu={(e) => e.preventDefault()}>
      {render(items)}
    </div>
  )
}
