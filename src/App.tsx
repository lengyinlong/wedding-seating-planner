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
import { copySelection, cutSelection, fitActive, paste, reorder, rotateSelection, selectAll } from './canvas/actions'
import { zoomBy } from './canvas/view'
import { IS_MAC } from './ui/shortcuts'
import { Workspace } from './ui/Workspace'
import { exitFullscreen, toggleFullscreen, togglePanel } from './ui/panels'
import type { Mode } from './store/store'

export default function App() {
  const [ready, setReady] = useState(false)
  const mode = useUi((s) => s.mode)
  const toast = useUi((s) => s.toast)
  const busy = useUi((s) => s.busy)
  const immersive = useUi((s) => !!s.immersive)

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
    <div className={`app mode-${mode} ${immersive ? 'immersive' : ''}`} onDragOver={(e) => e.dataTransfer.types.includes('Files') && e.preventDefault()} onDrop={onFileDrop}>
      <TopBar />
      <BackupBanner />
      {canvasMode ? (
        <Workspace
          leftLabel={mode === 'design' ? 'Design tools' : 'Guests'}
          rightLabel="Details"
          left={mode === 'design' ? <DesignPanel /> : <GuestPanel />}
          center={
            <>
              <LayoutTabs />
              <ToolHint />
              <PlanCanvas />
            </>
          }
          right={mode === 'design' ? <Inspector /> : <SeatingInspector />}
        />
      ) : mode === 'programme' ? (
        <ProgrammeMode />
      ) : (
        <DayOfMode />
      )}
      <ProgrammeDrawer />
      {immersive && (
        <button className="exit-fullscreen" onClick={exitFullscreen}>
          Exit full screen (Esc)
        </button>
      )}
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

/** Ctrl/⌘+F: jump to the guest search box (switching to Seating if needed). */
function focusGuestSearch() {
  const el = document.querySelector<HTMLInputElement>('input.search, input.big-search')
  if (el) return el.focus()
  useUi.getState().set({ mode: 'seating', selection: [], tool: null })
  requestAnimationFrame(() => requestAnimationFrame(() => document.querySelector<HTMLInputElement>('input.search')?.focus()))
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
      if (mod && e.key === ',') {
        e.preventDefault()
        useDialog.getState().open({ kind: 'display' })
        return
      }
      if (typing) return
      if (useDialog.getState().dialog) return
      const ui = useUi.getState()
      const canvas = ui.mode === 'design' || ui.mode === 'seating'
      const design = ui.mode === 'design'
      const k = e.key.toLowerCase()
      // Mode switching: Alt+1..4 (use e.code: Option+digit types symbols on Mac).
      const modeKey = /^Digit([1-4])$/.exec(e.code)
      if (e.altKey && !mod && modeKey) {
        e.preventDefault()
        ui.set({ mode: (['design', 'seating', 'programme', 'dayof'] as Mode[])[Number(modeKey[1]) - 1], selection: [], tool: null })
        return
      }
      if (mod && !e.altKey) {
        const handled = (() => {
          if (k === 'o') openFile()
          else if (k === 'p') useDialog.getState().open({ kind: 'export' })
          else if (k === 'f') focusGuestSearch()
          else if (canvas && (e.key === '=' || e.key === '+')) zoomBy(1.25)
          else if (canvas && e.key === '-') zoomBy(1 / 1.25)
          else if (canvas && e.key === '0') fitActive()
          else if (canvas && e.key === "'") ui.set({ showGrid: !ui.showGrid })
          else if (e.key === '.') togglePanel('both')
          else if (design && e.shiftKey && e.code === 'BracketRight') reorder('front')
          else if (design && e.shiftKey && e.code === 'BracketLeft') reorder('back')
          else if (e.code === 'BracketLeft') togglePanel('left')
          else if (e.code === 'BracketRight') togglePanel('right')
          else if (design && k === 'x' && ui.selection.length) cutSelection()
          else return false
          return true
        })()
        if (handled) {
          e.preventDefault()
          return
        }
      }
      if (!mod && !e.altKey) {
        if (e.key === '?') {
          e.preventDefault()
          useDialog.getState().open({ kind: 'help' })
          return
        }
        if (k === 'f' && !e.shiftKey) {
          e.preventDefault()
          toggleFullscreen()
          return
        }
        if (canvas && e.shiftKey && e.code === 'Digit1') {
          e.preventDefault()
          fitActive()
          return
        }
      }
      if (mod && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        if (e.shiftKey) redo()
        else undo()
      } else if (mod && !IS_MAC && e.key.toLowerCase() === 'y') {
        e.preventDefault()
        redo()
      } else if (mod && e.key.toLowerCase() === 'c' && ui.mode === 'design' && ui.selection.length) {
        if (window.getSelection()?.toString()) return // let normal text copy work
        e.preventDefault()
        copySelection()
      } else if (mod && e.key.toLowerCase() === 'v' && ui.mode === 'design') {
        e.preventDefault()
        paste()
      } else if (mod && e.key.toLowerCase() === 'a' && ui.mode === 'design') {
        e.preventDefault()
        selectAll()
      } else if (mod && e.key.toLowerCase() === 'd') {
        e.preventDefault()
        if (ui.mode === 'design') duplicateSelection()
      } else if (e.key === 'Escape') {
        if (ui.tool) ui.set({ tool: null })
        else if (ui.selection.length) ui.set({ selection: [] })
        else if (ui.immersive) exitFullscreen()
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && ui.mode === 'design') {
        e.preventDefault()
        deleteSelection()
      } else if (ui.mode === 'design' && ui.selection.length && (e.key === 'r' || e.key === 'R')) {
        rotateSelection(e.shiftKey ? -15 : 15)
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
