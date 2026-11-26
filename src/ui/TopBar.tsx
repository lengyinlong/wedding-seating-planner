import { useStore } from 'zustand'
import { openFile, saveToFile } from '../io/persist'
import { redo, undo, usePlan, useUi, type Mode } from '../store/store'
import { useDialog } from '../canvas/tools'
import { canSaveInPlace } from '../io/files'
import { fitTo, zoomBy } from '../canvas/view'
import { layoutBounds } from '../model/bounds'
import { IS_MAC, kbd, tip } from './shortcuts'
import { toggleFullscreen, togglePanel, usePanels } from './panels'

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
  const showProgramme = useUi((s) => s.showProgramme)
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
          <button key={m.id} role="tab" aria-selected={mode === m.id} className={mode === m.id ? 'active' : ''} title={`${m.hint} (${kbd(`alt+${MODES.indexOf(m) + 1}`)})`} onClick={() => setUi({ mode: m.id, selection: [], tool: null })}>
            {m.label}
          </button>
        ))}
      </nav>
      <div className="actions">
        <button className="icon" onClick={undo} disabled={!canUndo} title={tip('Undo', 'mod+z')} aria-label="Undo">
          ↶
        </button>
        <button className="icon" onClick={redo} disabled={!canRedo} title={tip('Redo', IS_MAC ? 'mod+shift+z' : 'mod+y')} aria-label="Redo">
          ↷
        </button>
        <span className="sep" />
        <button onClick={() => open({ kind: 'wizard' })}>New</button>
        <button onClick={() => openFile()} title={tip('Open a plan file', 'mod+o')}>
          Open…
        </button>
        <button className={dirty ? 'primary' : ''} onClick={() => saveToFile()} title={`${canSaveInPlace ? (handle ? `Save to ${handle}` : 'Save to a file on your computer') : 'Download your plan file'} (${kbd('mod+s')})`}>
          {canSaveInPlace ? 'Save' : 'Download'}
          {dirty && <span className="dot" aria-label="unsaved changes" />}
        </button>
        <button onClick={() => open({ kind: 'export' })} title={tip('Export or print', 'mod+p')}>
          Export / Print
        </button>
        <button className={showProgramme ? 'active' : ''} onClick={() => setUi({ showProgramme: !showProgramme })} title="Glance at the order of service" aria-pressed={showProgramme}>
          Order of service
        </button>
        <button onClick={() => open({ kind: 'snapshots' })} title="Named restore points">
          Versions
        </button>
        <button className="icon" onClick={() => open({ kind: 'settings' })} title="Plan settings" aria-label="Settings">
          ⚙
        </button>
        <button className="icon" onClick={() => open({ kind: 'display' })} title={tip('Display & accessibility: dark mode, text size, fonts, colourblind mode', 'mod+,')} aria-label="Display and accessibility">
          Aa
        </button>
        <button className="icon" onClick={() => open({ kind: 'help' })} title={tip('Help & keyboard shortcuts', '?')} aria-label="Help">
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
  const panels = usePanels()
  const immersive = useUi((s) => !!s.immersive)

  const openDialog = useDialog((s) => s.open)
  const add = () => openDialog({ kind: 'add-layout' })

  return (
    <div className="layout-tabs" role="tablist" aria-label="Layouts">
      {layouts.map((l) => (
        <div key={l.id} className={`layout-tab ${l.id === layoutId ? 'active' : ''}`}>
          <button role="tab" aria-selected={l.id === layoutId} title="Double-click to rename" onClick={() => setUi({ layoutId: l.id, selection: [], tool: null })} onDoubleClick={() => openDialog({ kind: 'rename-layout', id: l.id })}>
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
        <button className="icon" onClick={() => togglePanel('left')} aria-pressed={panels.left} title={tip(panels.left ? 'Hide left panel' : 'Show left panel', 'mod+[')} aria-label="Left panel">
          ◧
        </button>
        <button className="icon" onClick={() => togglePanel('right')} aria-pressed={panels.right} title={tip(panels.right ? 'Hide right panel' : 'Show right panel', 'mod+]')} aria-label="Right panel">
          ◨
        </button>
        <button className="icon" onClick={toggleFullscreen} aria-pressed={immersive} title={tip(immersive ? 'Leave full screen' : 'Full screen', 'f')} aria-label={immersive ? 'Leave full screen' : 'Full screen'}>
          ⛶
        </button>
        <span className="sep" aria-hidden />
        <button className="icon" onClick={() => zoomBy(1 / 1.25)} aria-label="Zoom out" title={tip('Zoom out', 'mod+-')}>
          −
        </button>
        <button
          title={tip('Zoom to fit', 'mod+0')}
          onClick={() => {
            const l = layouts.find((x) => x.id === layoutId) ?? layouts[0]
            fitTo(layoutBounds(l, settings.chairDepth))
          }}
        >
          Fit
        </button>
        <button className="icon" onClick={() => zoomBy(1.25)} aria-label="Zoom in" title={tip('Zoom in', 'mod+=')}>
          +
        </button>
      </div>
    </div>
  )
}
