import { FIXTURE_CATEGORIES, FIXTURES, SHAPE_LABELS } from '../model/catalog'
import { formatLength } from '../model/units'
import { changePdfPage, FLOORPLAN_ACCEPT, uploadFloorPlan } from '../io/floorplan'
import { pickFile } from '../io/files'
import { mutateLayout, useActiveLayout, usePlan, useUi } from '../store/store'
import { useDialog } from '../canvas/tools'
import { Section } from './controls'
import { useState } from 'react'

export function DesignPanel() {
  const layout = useActiveLayout()
  const data = usePlan((s) => s.data)
  const tool = useUi((s) => s.tool)
  const setUi = useUi((s) => s.set)
  const open = useDialog((s) => s.open)
  const bg = layout.background
  const [page, setPage] = useState(1)

  const upload = async () => {
    const f = await pickFile(FLOORPLAN_ACCEPT)
    if (f) await uploadFloorPlan(f)
  }

  return (
    <div className="panel-scroll">
      <Section title="Quick layout">
        <p className="muted">{layout.style === 'theatre' ? 'Fill the room with rows of chairs, with an aisle and reserved family rows.' : 'Pick a style (Chinese banquet, Western, long tables, cabaret) and we place the tables to fit your room.'}</p>
        <button className={layout.tables.length ? '' : 'primary'} onClick={() => open({ kind: 'generate' })}>
          {layout.style === 'theatre' ? 'Add rows of chairs…' : 'Generate a layout…'}
        </button>
      </Section>
      <Section title="Floor plan">
        {!bg ? (
          <>
            <p className="muted">Upload the venue's floor plan (PDF, photo, PNG/JPG, SVG or CAD .dxf), or draw the room yourself.</p>
            <div className="btn-row">
              <button className="primary" onClick={upload}>
                Upload floor plan
              </button>
              <button onClick={() => open({ kind: 'room-size' })}>Room size…</button>
            </div>
          </>
        ) : (
          <>
            <p className="file-name" title={bg.sourceName}>
              {bg.sourceName}
            </p>
            {!bg.calibrated && (
              <p className="warn" role="status">
                ⚠ Scale not set yet. Nothing is to scale until you do this.
              </p>
            )}
            <div className="btn-row">
              <button className={!bg.calibrated ? 'primary' : ''} onClick={() => setUi({ tool: { kind: 'calibrate', points: [] }, selection: [] })}>
                {bg.calibrated ? 'Re-set scale' : 'Set scale'}
              </button>
              <button onClick={upload}>Replace</button>
              <button
                className="danger-text"
                onClick={() => {
                  if (confirm('Remove the floor plan image from this layout?')) mutateLayout((l) => void delete l.background)
                }}
              >
                Remove
              </button>
            </div>
            {!bg.sourceName.toLowerCase().endsWith('.dxf') && (
              <button className="link" onClick={() => setUi({ tool: { kind: 'perspective', points: [] }, selection: [] })} title="For photos taken at an angle">
                Photo taken at an angle? Straighten it…
              </button>
            )}
            <label className="field">
              <span>Plan visibility</span>
              <input type="range" min={0.1} max={1} step={0.05} value={bg.opacity} onChange={(e) => mutateLayout((l) => void (l.background!.opacity = Number(e.target.value)))} />
            </label>
            {bg.sourceAssetId && bg.sourceName.toLowerCase().endsWith('.pdf') && (
              <div className="inline">
                <label className="field">
                  <span>PDF page</span>
                  <input type="number" min={1} value={page} onChange={(e) => setPage(Math.max(1, Number(e.target.value)))} />
                </label>
                <button onClick={() => changePdfPage(page)}>Use page</button>
              </div>
            )}
          </>
        )}
        <div className="btn-row">
          <button className={tool?.kind === 'room' ? 'active' : ''} onClick={() => setUi({ tool: tool?.kind === 'room' ? null : { kind: 'room', points: [] }, selection: [] })} title="Click corners; click the first corner again to finish">
            {tool?.kind === 'room' ? 'Drawing… (click 1st corner to close)' : 'Draw room outline'}
          </button>
          {bg && <button onClick={() => open({ kind: 'room-size' })}>Room size…</button>}
        </div>
      </Section>

      <Section title="Tables" actions={<button className="link" onClick={() => open({ kind: 'table-types' })}>Edit sizes…</button>}>
        <p className="muted">Pick a table, then click on the plan. Hold Shift to place several.</p>
        <div className="palette">
          {data.tableTypes.map((t) => {
            const placed = layout.tables.filter((x) => x.typeId === t.id).length
            const over = t.quantity != null && placed > t.quantity
            const active = tool?.kind === 'table' && tool.typeId === t.id
            return (
              <button key={t.id} className={`palette-item ${active ? 'active' : ''}`} onClick={() => setUi({ tool: active ? null : { kind: 'table', typeId: t.id }, selection: [] })} title={`${SHAPE_LABELS[t.shape]} · ${t.seats} seats`}>
                <ShapeIcon shape={t.shape} />
                <span className="pi-label">{t.name}</span>
                <small className={over ? 'err' : ''}>
                  {t.seats > 0 ? `${t.seats} seats` : 'standing'}
                  {t.quantity != null ? ` · ${placed}/${t.quantity}` : placed ? ` · ${placed} placed` : ''}
                </small>
              </button>
            )
          })}
        </div>
      </Section>

      {FIXTURE_CATEGORIES.map((c) => (
        <Section key={c.id} title={c.label} defaultOpen={c.id === 'av' || c.id === 'facilities' || c.id === 'rooms'}>
          <div className="palette compact">
            {FIXTURES.filter((f) => f.category === c.id).map((f) => {
              const active = tool?.kind === 'fixture' && tool.fixtureKind === f.kind
              return (
                <button key={f.kind} className={`palette-item ${active ? 'active' : ''}`} onClick={() => setUi({ tool: active ? null : { kind: 'fixture', fixtureKind: f.kind }, selection: [] })} title={`${f.label} · ${formatLength(f.width, data.units)} × ${formatLength(f.depth, data.units)}`}>
                  <span className="swatch" style={{ background: f.color }} />
                  <span className="pi-label">{f.label}</span>
                </button>
              )
            })}
          </div>
          {c.id === 'rooms' && (
            <button
              className="link"
              onClick={() => open({ kind: 'off-plan' })}
            >
              + Add a room that's elsewhere in the venue
            </button>
          )}
        </Section>
      ))}

      <OffPlanList />
    </div>
  )
}

function OffPlanList() {
  const layout = useActiveLayout()
  const offPlan = layout.fixtures.filter((f) => f.offPlan)
  const setUi = useUi((s) => s.set)
  if (!offPlan.length) return null
  return (
    <Section title="Elsewhere in the venue">
      <ul className="plain">
        {offPlan.map((f) => (
          <li key={f.id}>
            <button className="link" onClick={() => setUi({ selection: [f.id] })}>
              {f.label}
            </button>{' '}
            — {f.offPlan}
          </li>
        ))}
      </ul>
    </Section>
  )
}

export function ShapeIcon({ shape }: { shape: string }) {
  const common = { fill: '#fbf7f0', stroke: '#8a7a63', strokeWidth: 2 }
  return (
    <svg width="28" height="28" viewBox="0 0 28 28" aria-hidden>
      {shape === 'round' && <circle cx="14" cy="14" r="10" {...common} />}
      {shape === 'cocktail' && <circle cx="14" cy="14" r="7" {...common} strokeDasharray="3 2" />}
      {shape === 'oval' && <ellipse cx="14" cy="14" rx="12" ry="7" {...common} />}
      {shape === 'rect' && <rect x="2" y="9" width="24" height="10" rx="1" {...common} />}
      {shape === 'square' && <rect x="5" y="5" width="18" height="18" rx="1" {...common} />}
      {shape === 'halfmoon' && <path d="M3 9 A11 11 0 0 0 25 9 Z" {...common} />}
      {shape === 'serpentine' && <path d="M3 8 A16 16 0 0 0 25 8 L21 12 A11 11 0 0 1 7 12 Z" {...common} />}
    </svg>
  )
}
