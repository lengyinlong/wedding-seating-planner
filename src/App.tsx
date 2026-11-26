import { useEffect, useState } from 'react'
import { PlanCanvas } from './canvas/PlanCanvas'
import { useDialog } from './canvas/tools'
import { daysSinceBackup, openFile, saveToFile, startPersistence } from './io/persist'
import { FLOORPLAN_ACCEPT, uploadFloorPlan } from './io/floorplan'
import { BUNDLE_EXT } from './io/bundle'
import { mutateLayout, redo, undo, usePlan, useUi } from './store/store'
import { DesignPanel } from './ui/DesignPanel'
import { Dialogs } from './ui/Dialogs'
import { GuestPanel, SeatingInspector } from './ui/GuestPanel'
import { deleteSelection, duplicateSelection, Inspector } from './ui/Inspector'
import { LayoutTabs, TopBar } from './ui/TopBar'
import { FIXTURE_BY_KIND } from './model/catalog'
import { ProgrammeMode } from './ui/ProgrammeMode'
import { DayOfMode } from './ui/DayOfMode'
import { ProgrammeDrawer } from './ui/ProgrammeDrawer'

export default function App() {
  const [ready, setReady] = useState(false)
  const mode = useUi((s) => s.mode)
  const toast = useUi((s) => s.toast)
  const busy = useUi((s) => s.busy)

  useEffect(() => {
    startPersistence().then((restored) => {
      setReady(true)
      if (!restored) useDialog.getState().open({ kind: 'wizard' })
    })
  }, [])

  useKeyboard()

  if (!ready) return <div className="loading">Loading your plan…</div>

  const canvasMode = mode === 'design' || mode === 'seating'
  return (
    <div className={`app mode-${mode}`} onDragOver={(e) => e.dataTransfer.types.includes('Files') && e.preventDefault()} onDrop={onFileDrop}>
      <TopBar />
      <BackupBanner />
      {canvasMode ? (
        <div className="workspace">
          <aside className="left" aria-label={mode === 'design' ? 'Design tools' : 'Guests'}>
            {mode === 'design' ? <DesignPanel /> : <GuestPanel />}
          </aside>
          <main className="center">
            <LayoutTabs />
            <ToolHint />
            <PlanCanvas />
          </main>
          <aside className="right" aria-label="Details">
            {mode === 'design' ? <Inspector /> : <SeatingInspector />}
          </aside>
        </div>
      ) : mode === 'programme' ? (
        <ProgrammeMode />
      ) : (
        <DayOfMode />
      )}
      <ProgrammeDrawer />
      {busy && (
        <div className="busy" role="status" aria-live="polite">
          <div>{busy}</div>
        </div>
      )}
      <Dialogs />
      {toast && (
        <div className={`toast ${toast.kind}`} role={toast.kind === 'error' ? 'alert' : 'status'}>
          {toast.text}
        </div>
      )}
    </div>
  )
}

/** Drop a .seatplan to open it, or an image/PDF to use as floor plan. */
async function onFileDrop(e: React.DragEvent) {
  const f = e.dataTransfer.files?.[0]
  if (!f) return
  e.preventDefault()
  if (f.name.toLowerCase().endsWith(BUNDLE_EXT)) return openFile(f)
  const exts = FLOORPLAN_ACCEPT.split(',').filter((x) => x.startsWith('.'))
  if (exts.some((x) => f.name.toLowerCase().endsWith(x)) || f.type.startsWith('image/') || f.type === 'application/pdf') {
    useUi.getState().set({ mode: 'design' })
    await uploadFloorPlan(f)
  }
}

function ToolHint() {
  const tool = useUi((s) => s.tool)
  const setUi = useUi((s) => s.set)
  const types = usePlan((s) => s.data.tableTypes)
  if (!tool) return null
  let text = ''
  switch (tool.kind) {
    case 'table':
      text = `Click the plan to place “${types.find((t) => t.id === tool.typeId)?.name}”. Hold Shift to place several.`
      break
    case 'fixture':
      text = `Click the plan to place ${FIXTURE_BY_KIND[tool.fixtureKind]?.label ?? 'it'}.`
      break
    case 'calibrate':
      text = tool.points.length === 0 ? 'Set scale: click the FIRST point of a distance you know (e.g. one end of a wall).' : 'Now click the SECOND point.'
      break
    case 'perspective':
      text = ['Click the TOP-LEFT corner of the room on the photo.', 'Now the TOP-RIGHT corner.', 'Now the BOTTOM-RIGHT corner.', 'Last: the BOTTOM-LEFT corner.'][tool.points.length]
      break
    case 'room':
      text = tool.points.length < 3 ? 'Click each corner of the room.' : 'Keep clicking corners — click the first corner to finish.'
      break
  }
  return (
    <div className="tool-hint" role="status">
      <span>{text}</span>
      <button onClick={() => setUi({ tool: null })}>Cancel (Esc)</button>
    </div>
  )
}

function BackupBanner() {
  const data = usePlan((s) => s.data)
  const [dismissed, setDismissed] = useState(false)
  const days = daysSinceBackup(data)
  const hasWork = data.guests.length > 0 || data.layouts.some((l) => l.tables.length > 0)
  if (dismissed || !hasWork) return null
  if (days != null && days < 3) return null
  return (
    <div className="banner" role="status">
      {days == null ? 'Your plan only lives in this browser right now.' : `You last saved a plan file ${days} days ago.`} Browsers can clear saved data — save a copy to be safe.
      <button className="primary" onClick={() => saveToFile()}>
        Save plan file
      </button>
      <button className="link" onClick={() => setDismissed(true)}>
        Later
      </button>
    </div>
  )
}

function useKeyboard() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement
      const typing = target.closest('input, textarea, select, [contenteditable]')
      const mod = e.ctrlKey || e.metaKey
      if (mod && e.key.toLowerCase() === 's') {
        e.preventDefault()
        saveToFile()
        return
      }
      if (typing) return
      if (useDialog.getState().dialog) return
      const ui = useUi.getState()
      if (mod && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        if (e.shiftKey) redo()
        else undo()
      } else if (mod && e.key.toLowerCase() === 'y') {
        e.preventDefault()
        redo()
      } else if (mod && e.key.toLowerCase() === 'd') {
        e.preventDefault()
        if (ui.mode === 'design') duplicateSelection()
      } else if (e.key === 'Escape') {
        ui.set(ui.tool ? { tool: null } : { selection: [] })
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && ui.mode === 'design') {
        e.preventDefault()
        deleteSelection()
      } else if (ui.mode === 'design' && ui.selection.length && (e.key === 'r' || e.key === 'R')) {
        const delta = e.shiftKey ? -15 : 15
        mutateLayout((l) => {
          for (const t of l.tables) if (ui.selection.includes(t.id)) t.rotation = (((t.rotation + delta) % 360) + 360) % 360
          for (const f of l.fixtures) if (ui.selection.includes(f.id)) f.rotation = (((f.rotation + delta) % 360) + 360) % 360
        })
      } else if (ui.mode === 'design' && ui.selection.length && e.key.startsWith('Arrow')) {
        e.preventDefault()
        const step = e.shiftKey ? 1000 : 100
        const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0
        const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0
        mutateLayout((l) => {
          for (const t of l.tables) if (ui.selection.includes(t.id)) Object.assign(t, { x: t.x + dx, y: t.y + dy })
          for (const f of l.fixtures) if (ui.selection.includes(f.id)) Object.assign(f, { x: f.x + dx, y: f.y + dy })
        })
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
}
