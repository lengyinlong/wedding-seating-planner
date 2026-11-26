import { useStore } from 'zustand'
import { newLayout } from '../model/factory'
import { openFile, saveToFile } from '../io/persist'
import { redo, undo, usePlan, useUi, type Mode } from '../store/store'
import { useDialog } from '../canvas/tools'
import { canSaveInPlace } from '../io/files'
import { fitTo, zoomBy } from '../canvas/view'
import { layoutBounds } from '../model/bounds'

const MODES: { id: Mode; label: string; hint: string }[] = [
  { id: 'design', label: 'Design', hint: 'Room, tables and fixtures' },
  { id: 'seating', label: 'Seating', hint: 'Put guests in seats' },
  { id: 'programme', label: 'Programme', hint: 'Order of service' },
  { id: 'dayof', label: 'Day-of', hint: 'Crew sheets & guest lookup' },
]

export function TopBar() {
  const name = usePlan((s) => s.data.name)
  const mutate = usePlan((s) => s.mutate)
  const mode = useUi((s) => s.mode)
  const setUi = useUi((s) => s.set)
  const dirty = useUi((s) => s.dirtySinceFileSave)
  const handle = useUi((s) => s.saveHandleName)
  const open = useDialog((s) => s.open)
  const canUndo = useStore(usePlan.temporal, (s) => s.pastStates.length > 0)
  const canRedo = useStore(usePlan.temporal, (s) => s.futureStates.length > 0)

  return (
    <header className="topbar">
      <div className="brand" aria-hidden>
        <span className="logo">◎</span>
      </div>
      <input className="plan-name" aria-label="Wedding name" value={name} onChange={(e) => mutate((d) => void (d.name = e.target.value))} />
      <nav className="modes" role="tablist" aria-label="Mode">
        {MODES.map((m) => (
          <button key={m.id} role="tab" aria-selected={mode === m.id} className={mode === m.id ? 'active' : ''} title={m.hint} onClick={() => setUi({ mode: m.id, selection: [], tool: null })}>
            {m.label}
          </button>
        ))}
      </nav>
      <div className="actions">
        <button className="icon" onClick={undo} disabled={!canUndo} title="Undo (Ctrl+Z)" aria-label="Undo">
          ↶
        </button>
        <button className="icon" onClick={redo} disabled={!canRedo} title="Redo (Ctrl+Shift+Z)" aria-label="Redo">
          ↷
        </button>
        <span className="sep" />
        <button onClick={() => open({ kind: 'new-plan' })}>New</button>
        <button onClick={() => openFile()}>Open…</button>
        <button className={dirty ? 'primary' : ''} onClick={() => saveToFile()} title={canSaveInPlace ? (handle ? `Save to ${handle}` : 'Save to a file on your computer') : 'Download your plan file'}>
          {canSaveInPlace ? 'Save' : 'Download'}
          {dirty && <span className="dot" aria-label="unsaved changes" />}
        </button>
        <button onClick={() => open({ kind: 'export' })}>Export / Print</button>
        <button onClick={() => open({ kind: 'snapshots' })} title="Named restore points">
          Versions
        </button>
        <button className="icon" onClick={() => open({ kind: 'settings' })} title="Plan settings" aria-label="Settings">
          ⚙
        </button>
        <button className="icon" onClick={() => open({ kind: 'help' })} title="Help & shortcuts" aria-label="Help">
          ?
        </button>
      </div>
    </header>
  )
}

export function LayoutTabs() {
  const layouts = usePlan((s) => s.data.layouts)
  const mutate = usePlan((s) => s.mutate)
  const layoutId = useUi((s) => s.layoutId)
  const setUi = useUi((s) => s.set)
  const settings = usePlan((s) => s.data.settings)

  const add = () => {
    const name = prompt('Name this layout (e.g. Ceremony, Tea ceremony, Reception):', 'Ceremony')
    if (!name) return
    const style = confirm('Is this a theatre-style layout (rows of chairs, e.g. a ceremony)?\nOK = Theatre, Cancel = Banquet') ? 'theatre' : 'banquet'
    const cur = layouts.find((l) => l.id === layoutId)
    const l = newLayout(name, style)
    // Reuse the same room and floor plan by default; most weddings flip the same hall.
    if (cur) {
      l.room = structuredClone(cur.room)
      if (cur.background) l.background = { ...cur.background }
      l.fixtures = cur.fixtures.map((f) => ({ ...f, id: crypto.randomUUID().slice(0, 10) }))
    }
    mutate((d) => void d.layouts.push(l))
    setUi({ layoutId: l.id, selection: [] })
  }

  return (
    <div className="layout-tabs" role="tablist" aria-label="Layouts">
      {layouts.map((l) => (
        <div key={l.id} className={`layout-tab ${l.id === layoutId ? 'active' : ''}`}>
          <button role="tab" aria-selected={l.id === layoutId} onClick={() => setUi({ layoutId: l.id, selection: [], tool: null })} onDoubleClick={() => {
            const n = prompt('Rename layout', l.name)
            if (n) mutate((d) => void (d.layouts.find((x) => x.id === l.id)!.name = n))
          }}>
            {l.name} <small>{l.style === 'theatre' ? 'theatre' : 'banquet'}</small>
          </button>
          {layouts.length > 1 && l.id === layoutId && (
            <button
              className="icon small"
              aria-label={`Delete layout ${l.name}`}
              title="Delete layout"
              onClick={() => {
                if (!confirm(`Delete layout “${l.name}”? Seat assignments in it will be lost (Undo can bring it back).`)) return
                const rest = layouts.filter((x) => x.id !== l.id)
                mutate((d) => void (d.layouts = d.layouts.filter((x) => x.id !== l.id)))
                setUi({ layoutId: rest[0].id })
              }}
            >
              ✕
            </button>
          )}
        </div>
      ))}
      <button className="add-layout" onClick={add} title="Add a layout (e.g. Ceremony)">
        + Layout
      </button>
      <div className="zoom">
        <button className="icon" onClick={() => zoomBy(1 / 1.25)} aria-label="Zoom out">
          −
        </button>
        <button
          onClick={() => {
            const l = layouts.find((x) => x.id === layoutId) ?? layouts[0]
            fitTo(layoutBounds(l, settings.chairDepth))
          }}
        >
          Fit
        </button>
        <button className="icon" onClick={() => zoomBy(1.25)} aria-label="Zoom in">
          +
        </button>
      </div>
    </div>
  )
}
