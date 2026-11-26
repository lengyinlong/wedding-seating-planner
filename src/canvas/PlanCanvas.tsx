import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Circle, Group, Image as KImage, Layer, Line, Rect, Stage, Text, Transformer } from 'react-konva'
import type Konva from 'konva'
import { FixtureNode } from './FixtureNode'
import { TableNode, type ChairGuest } from './TableNode'
import { fitTo, screenToWorld, stageRef, useView, zoomBy } from './view'
import { layoutBounds } from '../model/bounds'
import { newFixture, tableFromType } from '../model/factory'
import { hitSeat } from '../model/hit'
import { nextFreeNumber } from '../model/labels'
import { rowLabel } from '../model/presets'
import { spacingIssues } from '../model/spacing'
import { seatingForLayout } from '../model/seating'
import { formatLength, MM_PER_FOOT } from '../model/units'
import { mutateLayout, toast, useActiveLayout, useAssets, usePlan, useUi } from '../store/store'
import { colourLetters, colourKey, colourMap, filtersActive, guestColour, matchesFilters, matchesSearch } from '../ui/guestView'
import { useIsDark, usePrefs } from '../store/prefs'
import { finishCalibration, finishRoom, useDialog } from './tools'
import { ContextMenu, type MenuState } from './ContextMenu'

function useHtmlImage(url: string | undefined) {
  const [img, setImg] = useState<HTMLImageElement | null>(null)
  useEffect(() => {
    if (!url) return setImg(null)
    const i = new window.Image()
    i.onload = () => setImg(i)
    i.src = url
  }, [url])
  return img
}

export function PlanCanvas() {
  const containerRef = useRef<HTMLDivElement>(null)
  const trRef = useRef<Konva.Transformer>(null)
  const layerRef = useRef<Konva.Layer>(null)
  const view = useView()
  const layout = useActiveLayout()
  const data = usePlan((s) => s.data)
  const { settings, units, guests } = data
  const mode = useUi((s) => s.mode)
  const tool = useUi((s) => s.tool)
  const selection = useUi((s) => s.selection)
  const colourBy = useUi((s) => s.colourBy)
  const filters = useUi((s) => s.filters)
  const search = useUi((s) => s.search)
  const showGrid = useUi((s) => s.showGrid)
  const snapOn = useUi((s) => s.snap)
  const draggingGuest = useUi((s) => s.draggingGuest)
  const setUi = useUi((s) => s.set)
  const bgUrl = useAssets((s) => (layout.background ? s.urls[layout.background.assetId] : undefined))
  const bgImg = useHtmlImage(bgUrl)
  const [cursor, setCursor] = useState<{ x: number; y: number } | null>(null)
  const [dropHit, setDropHit] = useState<{ tableId: string; seat?: number } | null>(null)
  const [menu, setMenu] = useState<MenuState | null>(null)
  const closeMenu = useCallback(() => setMenu(null), [])
  // Hold Space to pan (like Canva / Figma): items stop being draggable so the whole plan moves.
  const [spaceHeld, setSpaceHeld] = useState(false)
  useEffect(() => {
    const free = (t: EventTarget | null) => !(t as HTMLElement | null)?.closest?.('input, textarea, select, button, [contenteditable], [role=menu]')
    const down = (e: KeyboardEvent) => {
      if (e.code === 'Space' && !e.repeat && free(e.target)) {
        e.preventDefault()
        setSpaceHeld(true)
      }
    }
    const up = (e: KeyboardEvent) => e.code === 'Space' && setSpaceHeld(false)
    const blur = () => setSpaceHeld(false)
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    window.addEventListener('blur', blur)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
      window.removeEventListener('blur', blur)
    }
  }, [])

  const design = mode === 'design'
  const seatingMode = mode === 'seating'
  const snap = snapOn ? 50 : 0

  // Resize stage to container.
  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const ro = new ResizeObserver(() => useView.getState().set({ width: el.clientWidth, height: el.clientHeight }))
    ro.observe(el)
    useView.getState().set({ width: el.clientWidth, height: el.clientHeight })
    return () => ro.disconnect()
  }, [])

  // Fit when switching layouts.
  useEffect(() => {
    requestAnimationFrame(() => fitTo(layoutBounds(layout, settings.chairDepth)))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layout.id])

  // Attach transformer to selected nodes.
  useEffect(() => {
    const tr = trRef.current
    const layer = layerRef.current
    if (!tr || !layer) return
    const nodes = design ? selection.map((id) => layer.findOne('#' + id)).filter((n): n is Konva.Node => !!n) : []
    tr.nodes(nodes)
    const onlyFixtures = nodes.length > 0 && nodes.every((n) => n.name() === 'fixture')
    tr.resizeEnabled(onlyFixtures && nodes.length === 1)
    tr.getLayer()?.batchDraw()
  }, [selection, design, layout])

  const seating = useMemo(() => seatingForLayout(layout, guests), [layout, guests])
  // For each row, the distance to the nearest row behind it (used to fit name labels).
  const rowGaps = useMemo(() => {
    const rows = layout.tables.filter((t) => t.shape === 'row')
    const m: Record<string, number> = {}
    for (const r of rows) {
      const behind = rows.filter((o) => o.y > r.y + 10 && Math.abs(o.x - r.x) < (o.width + r.width) / 2).map((o) => o.y - r.y)
      m[r.id] = behind.length ? Math.min(...behind) : 1600
    }
    return m
  }, [layout.tables])
  const issueBy = useMemo(() => {
    const m: Record<string, 'warn' | 'error'> = {}
    if (!design) return m
    for (const i of spacingIssues(layout, settings)) for (const id of i.ids) if (m[id] !== 'error') m[id] = i.severity
    return m
  }, [design, layout, settings])
  const fActive = filtersActive(filters) || !!search.trim()
  const cb = usePrefs((s) => s.colourblind)
  const dark = useIsDark()
  const cmap = useMemo(() => colourMap(guests, colourBy), [guests, colourBy])
  const letters = useMemo(() => (cb ? colourLetters(cmap, colourBy) : null), [cb, cmap, colourBy])
  const guestById = useMemo(() => {
    const m = new Map<string, ChairGuest>()
    for (const g of guests) m.set(g.id, { guest: g, colour: guestColour(g, colourBy, cmap), dim: fActive && !(matchesFilters(g, filters) && matchesSearch(g, search)), letter: letters?.[colourKey(g, colourBy)] })
    return m
  }, [guests, colourBy, cmap, fActive, filters, search, letters])

  const worldPointer = () => {
    const st = stageRef.current
    const p = st?.getPointerPosition()
    return p ? screenToWorld(p) : null
  }

  const select = (id: string, e: Konva.KonvaEventObject<MouseEvent | TouchEvent>) => {
    if (tool || ('button' in e.evt && e.evt.button === 2)) return
    e.cancelBubble = true
    const additive = 'shiftKey' in e.evt && (e.evt.shiftKey || e.evt.metaKey || e.evt.ctrlKey)
    if (additive) setUi({ selection: selection.includes(id) ? selection.filter((s) => s !== id) : [...selection, id] })
    else if (!selection.includes(id)) setUi({ selection: [id] })
  }

  const onStageClick = (e: Konva.KonvaEventObject<MouseEvent | TouchEvent>) => {
    if ('button' in e.evt && e.evt.button === 2) return // right-click is handled by the context menu
    const p = worldPointer()
    if (!p) return
    if (!tool) {
      // Seating mode tap-to-seat: a guest is selected in the list, tap a table/chair.
      if (seatingMode && selection.length === 1 && guests.some((g) => g.id === selection[0])) {
        if (assignAt(selection[0], p)) return
      }
      if (e.target === e.target.getStage() || e.target.name() === 'bg' || e.target.name() === 'room') setUi({ selection: [] })
      return
    }
    const sx = snap ? Math.round(p.x / snap) * snap : p.x
    const sy = snap ? Math.round(p.y / snap) * snap : p.y
    switch (tool.kind) {
      case 'table': {
        const type = data.tableTypes.find((t) => t.id === tool.typeId)
        if (!type) return
        const placed = layout.tables.filter((t) => t.typeId === type.id).length
        const t = tableFromType(type, sx, sy)
        if (t.shape === 'row') t.name = rowLabel(layout.tables.filter((x) => x.shape === 'row').length)
        else if (t.shape !== 'cocktail') t.number = nextFreeNumber(layout.tables, settings.skipNumbers)
        mutateLayout((l) => void l.tables.push(t))
        setUi({ selection: [t.id] })
        if (type.quantity != null && placed + 1 > type.quantity) toast(`Heads up: the venue only has ${type.quantity} × ${type.name}. You've placed ${placed + 1}.`, 'error')
        const shift = 'shiftKey' in e.evt && e.evt.shiftKey
        if (!shift) setUi({ tool: null })
        break
      }
      case 'fixture': {
        const f = newFixture(tool.fixtureKind, sx, sy)
        mutateLayout((l) => void l.fixtures.push(f))
        setUi({ selection: [f.id], tool: null })
        break
      }
      case 'calibrate': {
        const pts = [...tool.points, p]
        if (pts.length === 2) finishCalibration(pts[0], pts[1])
        else setUi({ tool: { ...tool, points: pts } })
        break
      }
      case 'perspective': {
        const pts = [...tool.points, p]
        if (pts.length === 4) {
          setUi({ tool: null })
          useDialog.getState().open({ kind: 'perspective', points: pts })
        } else setUi({ tool: { ...tool, points: pts } })
        break
      }
      case 'room': {
        const pts = tool.points
        if (pts.length >= 3 && Math.hypot(pts[0].x - sx, pts[0].y - sy) < 12 / useView.getState().scale) {
          finishRoom(pts)
          return
        }
        setUi({ tool: { ...tool, points: [...pts, { x: sx, y: sy }] } })
        break
      }
    }
  }

  // Canva-style wheel: scroll pans (Shift = sideways), Ctrl/⌘ + scroll or trackpad pinch zooms.
  const onWheel = (e: Konva.KonvaEventObject<WheelEvent>) => {
    const ev = e.evt
    ev.preventDefault()
    const st = stageRef.current
    const v = useView.getState()
    const unit = ev.deltaMode === 1 ? 16 : ev.deltaMode === 2 ? v.height : 1
    if (ev.ctrlKey || ev.metaKey) {
      const p = st?.getPointerPosition()
      if (!p) return
      zoomBy(Math.exp(-ev.deltaY * unit * 0.01), p)
      return
    }
    let dx = ev.deltaX * unit
    let dy = ev.deltaY * unit
    // Windows mice don't swap axes for Shift + wheel on their own; macOS already does.
    if (ev.shiftKey && dx === 0) [dx, dy] = [dy, 0]
    v.set({ x: v.x - dx, y: v.y - dy })
  }

  const onContextMenu = (e: Konva.KonvaEventObject<PointerEvent>) => {
    e.evt.preventDefault()
    if (tool) return
    const p = stageRef.current?.getPointerPosition()
    const w = worldPointer()
    if (!p || !w) return
    // Find the table/fixture under the pointer (walk up from the clicked shape).
    let id: string | null = null
    for (let n: Konva.Node | null = e.target; n && n !== e.target.getStage(); n = n.getParent()) {
      const nid = n.id()
      if (nid && (layout.tables.some((t) => t.id === nid) || layout.fixtures.some((f) => f.id === nid))) {
        id = nid
        break
      }
    }
    // Like Canva: right-clicking an unselected item selects just that item.
    if (design && id && !selection.includes(id)) setUi({ selection: [id] })
    setMenu({ x: p.x, y: p.y, world: w, onItem: design && !!id })
  }

  // Pinch-to-zoom for tablets.
  const pinch = useRef<{ d: number; c: { x: number; y: number } } | null>(null)
  const onTouchMove = (e: Konva.KonvaEventObject<TouchEvent>) => {
    const t = e.evt.touches
    if (t.length !== 2) return
    e.evt.preventDefault()
    const st = stageRef.current
    if (!st) return
    st.stopDrag()
    const rect = st.container().getBoundingClientRect()
    const a = { x: t[0].clientX - rect.left, y: t[0].clientY - rect.top }
    const b = { x: t[1].clientX - rect.left, y: t[1].clientY - rect.top }
    const d = Math.hypot(a.x - b.x, a.y - b.y)
    const c = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
    if (pinch.current) {
      zoomBy(d / pinch.current.d, c)
      const v = useView.getState()
      v.set({ x: v.x + c.x - pinch.current.c.x, y: v.y + c.y - pinch.current.c.y })
    }
    pinch.current = { d, c }
  }

  // HTML drag & drop of guests from the side panel.
  const onDragOver = (e: React.DragEvent) => {
    if (!seatingMode || !draggingGuest) return
    e.preventDefault()
    stageRef.current?.setPointersPositions(e)
    const p = worldPointer()
    setDropHit(p ? hitSeat(layout, p, settings) : null)
  }
  const onDrop = (e: React.DragEvent) => {
    e.preventDefault()
    const gid = e.dataTransfer.getData('text/guest-id') || draggingGuest
    stageRef.current?.setPointersPositions(e)
    const p = worldPointer()
    setDropHit(null)
    setUi({ draggingGuest: null })
    if (!gid || !p) return
    assignAt(gid, p)
  }

  const assignAt = (gid: string, p: { x: number; y: number }) => {
    const hit = hitSeat(layout, p, settings)
    if (!hit) return false
    mutateLayout((l) => {
      // If an exact chair is taken, swap the occupant to the dragged guest's old spot.
      if (hit.seat != null) {
        const s = seating[hit.tableId]
        const occupant = s?.chairs[hit.seat]
        if (occupant && occupant !== gid) {
          const prev = l.assignments[gid]
          if (prev) l.assignments[occupant] = { ...prev, pinned: true }
          else delete l.assignments[occupant]
        }
      }
      l.assignments[gid] = { tableId: hit.tableId, seat: hit.seat, pinned: true }
    })
    return true
  }

  const onGuestDragEnd = (gid: string, e: Konva.KonvaEventObject<DragEvent>) => {
    const p = worldPointer()
    setDropHit(null)
    setUi({ draggingGuest: null })
    if (p && assignAt(gid, p)) return
    // dropped on nothing: unseat
    if (p) {
      mutateLayout((l) => void delete l.assignments[gid])
      toast('Guest unseated')
    }
    e.target.getLayer()?.batchDraw()
  }

  const grid = useMemo(() => {
    if (!showGrid) return null
    const b = layoutBounds(layout, settings.chairDepth)
    let step = units === 'imperial' ? MM_PER_FOOT * 5 : 1000
    while (step * view.scale < 8) step *= 5
    const pad = step * 4
    const minX = Math.floor((b.minX - pad) / step) * step
    const minY = Math.floor((b.minY - pad) / step) * step
    const maxX = Math.ceil((b.maxX + pad) / step) * step
    const maxY = Math.ceil((b.maxY + pad) / step) * step
    const lines: React.ReactNode[] = []
    const gridColour = dark ? '#3a342c' : '#e4ded3'
    const sw = 1 / view.scale
    for (let x = minX; x <= maxX; x += step) lines.push(<Line key={'x' + x} points={[x, minY, x, maxY]} stroke={gridColour} strokeWidth={sw} listening={false} />)
    for (let y = minY; y <= maxY; y += step) lines.push(<Line key={'y' + y} points={[minX, y, maxX, y]} stroke={gridColour} strokeWidth={sw} listening={false} />)
    return lines
  }, [showGrid, layout, view.scale, units, settings.chairDepth, dark])

  const outline = layout.room.outline
  const px = 1 / view.scale // one screen pixel in mm

  return (
    <div
      ref={containerRef}
      className={`canvas-wrap ${tool ? 'tool-active' : ''} ${spaceHeld ? 'panning' : ''}`}
      onDragOver={onDragOver}
      onDragLeave={() => setDropHit(null)}
      onDrop={onDrop}
      onMouseMove={() => {
        if (tool && (tool.kind === 'calibrate' || tool.kind === 'room' || tool.kind === 'perspective')) setCursor(worldPointer())
      }}
    >
      <Stage
        ref={(s) => {
          stageRef.current = s
        }}
        width={view.width}
        height={view.height}
        x={view.x}
        y={view.y}
        scaleX={view.scale}
        scaleY={view.scale}
        draggable={!tool}
        onDragEnd={(e) => {
          if (e.target === e.target.getStage()) view.set({ x: e.target.x(), y: e.target.y() })
        }}
        onWheel={onWheel}
        onContextMenu={onContextMenu}
        onClick={onStageClick}
        onTap={onStageClick}
        onTouchMove={onTouchMove}
        onTouchEnd={() => (pinch.current = null)}
      >
        <Layer listening={false}>{grid}</Layer>
        <Layer>
          {layout.background && bgImg && (
            <KImage
              name="bg"
              image={bgImg}
              x={layout.background.x}
              y={layout.background.y}
              rotation={layout.background.rotation}
              scaleX={layout.background.mmPerPx}
              scaleY={layout.background.mmPerPx}
              opacity={layout.background.opacity}
            />
          )}
          {outline.length >= 3 && (
            <>
              <Line name="room" points={outline.flatMap((p) => [p.x, p.y])} closed fill={layout.background ? undefined : dark ? 'rgba(255,255,255,0.94)' : 'rgba(255,255,255,0.85)'} stroke="#3d3326" strokeWidth={Math.max(60, 2 * px)} />
              {design &&
                outline.map((p, i) => {
                  const q = outline[(i + 1) % outline.length]
                  const len = Math.hypot(q.x - p.x, q.y - p.y)
                  if (len * view.scale < 60) return null
                  const ang = (Math.atan2(q.y - p.y, q.x - p.x) * 180) / Math.PI
                  const upright = ang > 90 || ang < -90 ? ang + 180 : ang
                  return (
                    <Group key={i} x={(p.x + q.x) / 2} y={(p.y + q.y) / 2} rotation={upright} listening={false}>
                      <Text text={formatLength(len, units)} fontSize={12 * px} fill="#7a6c58" width={400 * px} offsetX={200 * px} offsetY={-6 * px} align="center" />
                    </Group>
                  )
                })}
            </>
          )}
        </Layer>
        <Layer ref={layerRef}>
          {layout.fixtures
            .filter((f) => !f.offPlan)
            .map((f) => (
              <FixtureNode
                key={f.id}
                f={f}
                selected={design && selection.includes(f.id)}
                draggable={design && !tool && !spaceHeld}
                dim={seatingMode}
                exitClearance={settings.exitClearance}
                showClearance={design}
                snap={snap}
                onSelect={(e) => design && select(f.id, e)}
                onChange={(p) => mutateLayout((l) => void Object.assign(l.fixtures.find((x) => x.id === f.id)!, p))}
              />
            ))}
          {layout.tables.map((t) => (
            <TableNode
              key={t.id}
              table={t}
              settings={settings}
              selected={selection.includes(t.id)}
              draggable={design && !tool && !spaceHeld}
              seating={seatingMode ? seating[t.id] : undefined}
              guestById={guestById}
              showNames={seatingMode && view.scale > 0.025}
              nameSize={Math.min(Math.max(170, 9 / view.scale), 260)}
              rowGap={t.shape === 'row' ? rowGaps[t.id] : undefined}
              highlightGuest={seatingMode && selection.length === 1 ? selection[0] : null}
              issue={issueBy[t.id]}
              dropTarget={dropHit?.tableId === t.id ? { seat: dropHit.seat } : null}
              snap={snap}
              cb={cb}
              onSelect={(e) => (design ? select(t.id, e) : undefined)}
              onMove={(x, y) => {
                // Move all selected tables together if this one is part of a multi-selection.
                const dx = x - t.x
                const dy = y - t.y
                const ids = selection.includes(t.id) ? selection : [t.id]
                mutateLayout((l) => {
                  for (const tt of l.tables) if (ids.includes(tt.id)) Object.assign(tt, tt.id === t.id ? { x, y } : { x: tt.x + dx, y: tt.y + dy })
                  for (const f of l.fixtures) if (ids.includes(f.id)) Object.assign(f, { x: f.x + dx, y: f.y + dy })
                })
              }}
              onGuestDragStart={seatingMode ? (gid) => setUi({ draggingGuest: gid }) : undefined}
              onGuestDragEnd={seatingMode ? onGuestDragEnd : undefined}
              onGuestClick={(gid) => setUi({ selection: [gid] })}
            />
          ))}
          <Transformer
            ref={trRef}
            rotationSnaps={[0, 15, 30, 45, 60, 75, 90, 105, 120, 135, 150, 165, 180, 195, 210, 225, 240, 255, 270, 285, 300, 315, 330, 345]}
            rotationSnapTolerance={4}
            anchorSize={14}
            borderStroke="#1a73e8"
            anchorStroke="#1a73e8"
            ignoreStroke
            flipEnabled={false}
            onTransformEnd={() => {
              const tr = trRef.current
              if (!tr) return
              const rot: Record<string, number> = {}
              for (const n of tr.nodes()) if (n.name() !== 'fixture') rot[n.id()] = Math.round(n.rotation())
              if (Object.keys(rot).length) mutateLayout((l) => l.tables.forEach((t) => (t.id in rot ? (t.rotation = rot[t.id]) : undefined)))
            }}
          />
        </Layer>
        <Layer listening={false}>
          {tool?.kind === 'calibrate' && (
            <>
              {tool.points.map((p, i) => (
                <Circle key={i} x={p.x} y={p.y} radius={6 * px} fill="#d81b60" stroke="#fff" strokeWidth={2 * px} />
              ))}
              {tool.points.length === 1 && cursor && <Line points={[tool.points[0].x, tool.points[0].y, cursor.x, cursor.y]} stroke="#d81b60" strokeWidth={3 * px} dash={[8 * px, 6 * px]} />}
            </>
          )}
          {tool?.kind === 'perspective' && (
            <>
              <Line points={[...tool.points.flatMap((p) => [p.x, p.y]), ...(cursor ? [cursor.x, cursor.y] : [])]} closed={tool.points.length === 3} stroke="#d81b60" strokeWidth={3 * px} dash={[8 * px, 6 * px]} />
              {tool.points.map((p, i) => (
                <Circle key={i} x={p.x} y={p.y} radius={7 * px} fill="#d81b60" stroke="#fff" strokeWidth={2 * px} />
              ))}
            </>
          )}
          {tool?.kind === 'room' && (
            <>
              <Line points={[...tool.points.flatMap((p) => [p.x, p.y]), ...(cursor ? [cursor.x, cursor.y] : [])]} stroke="#1a73e8" strokeWidth={3 * px} dash={[8 * px, 6 * px]} />
              {tool.points.map((p, i) => (
                <Rect key={i} x={p.x - 5 * px} y={p.y - 5 * px} width={10 * px} height={10 * px} fill={i === 0 ? '#1a73e8' : '#fff'} stroke="#1a73e8" strokeWidth={2 * px} />
              ))}
            </>
          )}
        </Layer>
      </Stage>
      <ScaleBar />
      {menu && <ContextMenu menu={menu} onClose={closeMenu} />}
    </div>
  )
}

function ScaleBar() {
  const scale = useView((s) => s.scale)
  const units = usePlan((s) => s.data.units)
  const base = units === 'imperial' ? MM_PER_FOOT : 1000
  const candidates = [0.5, 1, 2, 5, 10, 20, 50].map((n) => n * base)
  const len = candidates.find((c) => c * scale >= 60) ?? candidates[candidates.length - 1]
  return (
    <div className="scale-bar" aria-label="Scale bar">
      <div className="scale-bar-line" style={{ width: len * scale }} />
      <span>{formatLength(len, units)}</span>
    </div>
  )
}
