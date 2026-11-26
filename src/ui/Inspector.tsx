import { FIXTURE_BY_KIND, SHAPE_LABELS } from '../model/catalog'
import { maxSeats, seatFit, suggestedSeats } from '../model/geometry'
import { renumberReadingOrder, tableLabel } from '../model/labels'
import type { Fixture, RectSeating, Table } from '../model/types'
import { diameterFromCircumference, formatLength } from '../model/units'
import { newId } from '../model/factory'
import { current } from 'immer'
import { mutateLayout, useActiveLayout, usePlan, useUi } from '../store/store'
import { spacingIssues, type SpacingIssue } from '../model/spacing'
import { Check, LengthInput, NumberInput, Section, Select, TextInput } from './controls'

export function Inspector() {
  const layout = useActiveLayout()
  const selection = useUi((s) => s.selection)
  const tables = layout.tables.filter((t) => selection.includes(t.id))
  const fixtures = layout.fixtures.filter((f) => selection.includes(f.id))

  if (tables.length === 1 && fixtures.length === 0) return <TableInspector t={tables[0]} />
  if (fixtures.length === 1 && tables.length === 0) return <FixtureInspector f={fixtures[0]} />
  if (selection.length > 1) return <MultiInspector count={selection.length} />
  return <LayoutSummary />
}

function update(id: string, p: Partial<Table>) {
  mutateLayout((l) => void Object.assign(l.tables.find((t) => t.id === id)!, p))
}

export function deleteSelection() {
  const sel = useUi.getState().selection
  if (!sel.length) return
  mutateLayout((l) => {
    l.tables = l.tables.filter((t) => !sel.includes(t.id))
    l.fixtures = l.fixtures.filter((f) => !sel.includes(f.id))
    for (const [gid, a] of Object.entries(l.assignments)) if (sel.includes(a.tableId)) delete l.assignments[gid]
  })
  useUi.getState().set({ selection: [] })
}

export function duplicateSelection() {
  const sel = useUi.getState().selection
  if (!sel.length) return
  const ids: string[] = []
  const { skipNumbers } = usePlan.getState().data.settings
  mutateLayout((l) => {
    const off = 500
    for (const t of l.tables.filter((t) => sel.includes(t.id))) {
      const used = new Set(l.tables.map((x) => x.number))
      let n = 1
      while (used.has(n) || skipNumbers.includes(n)) n++
      const c = { ...current(t), id: newId(), x: t.x + off, y: t.y + off, number: t.number != null ? n : undefined }
      l.tables.push(c)
      ids.push(c.id)
    }
    for (const f of l.fixtures.filter((f) => sel.includes(f.id))) {
      const c = { ...current(f), id: newId(), x: f.x + off, y: f.y + off }
      l.fixtures.push(c)
      ids.push(c.id)
    }
  })
  useUi.getState().set({ selection: ids })
}

function TableInspector({ t }: { t: Table }) {
  const { settings, units, tableTypes } = usePlan((s) => s.data)
  const layout = useActiveLayout()
  const type = tableTypes.find((x) => x.id === t.typeId)
  const suggested = suggestedSeats(t, settings)
  const max = maxSeats(t, settings)
  const fit = seatFit(t, t.seats, settings)
  const isRow = t.shape === 'row'
  const issues = spacingIssues(layout, settings).filter((i) => i.ids.includes(t.id))
  const diameter = t.shape === 'round' || t.shape === 'cocktail' || t.shape === 'halfmoon'

  return (
    <div className="panel-scroll">
      {issues.length > 0 && <IssueList issues={issues} />}
      <Section title={tableLabel(t)}>
        <p className="muted">
          {SHAPE_LABELS[t.shape]}
          {type ? ` · from “${type.name}”` : ''}
        </p>
        {isRow ? (
          <div className="grid2">
            <TextInput label="Row label" value={t.name ?? ''} placeholder="e.g. A" onChange={(s) => update(t.id, { name: s || undefined })} />
            <NumberInput label="First seat number" value={t.seatStart ?? 1} min={1} onChange={(n) => update(t.id, { seatStart: n })} />
          </div>
        ) : (
          <>
            <div className="grid2">
              <NumberInput label="Number" value={t.number ?? 0} min={0} onChange={(n) => update(t.id, { number: n || undefined })} />
              <TextInput label="Name (optional)" value={t.name ?? ''} placeholder="e.g. Rose" onChange={(s) => update(t.id, { name: s || undefined })} />
            </div>
            <Check label="VIP / main table" checked={!!t.vip} onChange={(b) => update(t.id, { vip: b })} />
          </>
        )}
        <TextInput label="Reserved for (optional)" value={t.reserved ?? ''} placeholder="e.g. Bride's family" onChange={(s) => update(t.id, { reserved: s || undefined })} />
      </Section>
      {!isRow && <Section title="Size">
        {diameter ? (
          <>
            <LengthInput label="Diameter" value={t.width} units={units} onChange={(mm) => update(t.id, { width: mm, depth: t.shape === 'halfmoon' ? mm / 2 : mm })} />
            <LengthInput label="…or circumference" value={t.width * Math.PI} units={units} onChange={(mm) => {
              const d = Math.round(diameterFromCircumference(mm))
              update(t.id, { width: d, depth: t.shape === 'halfmoon' ? d / 2 : d })
            }} help="Venues sometimes quote this instead" />
          </>
        ) : t.shape === 'serpentine' ? (
          <>
            <LengthInput label="Inner radius" value={t.innerRadius ?? 1000} units={units} onChange={(mm) => update(t.id, { innerRadius: mm })} />
            <LengthInput label="Table breadth" value={t.depth} units={units} onChange={(mm) => update(t.id, { depth: mm })} />
            <NumberInput label="Arc" value={t.arcDeg ?? 90} min={10} max={360} suffix="°" onChange={(n) => update(t.id, { arcDeg: n })} />
            <Select label="Chairs on" value={t.arcSeating ?? 'outer'} options={[{ value: 'outer', label: 'Outer edge' }, { value: 'inner', label: 'Inner edge' }, { value: 'both', label: 'Both edges' }]} onChange={(v) => update(t.id, { arcSeating: v })} />
          </>
        ) : (
          <div className="grid2">
            <LengthInput label="Length" value={t.width} units={units} onChange={(mm) => update(t.id, { width: mm, depth: t.shape === 'square' ? mm : t.depth })} />
            {t.shape !== 'square' && <LengthInput label="Breadth" value={t.depth} units={units} onChange={(mm) => update(t.id, { depth: mm })} />}
          </div>
        )}
        {(t.shape === 'rect' || t.shape === 'square') && (
          <Select<RectSeating>
            label="Chairs on"
            value={t.rectSeating ?? (t.shape === 'square' ? 'all' : 'long-sides')}
            options={[
              { value: 'long-sides', label: 'Both long sides' },
              { value: 'all', label: 'All sides' },
              { value: 'one-side', label: 'One side (head table)' },
              { value: 'ends-and-one-side', label: 'One side + ends' },
            ]}
            onChange={(v) => update(t.id, { rectSeating: v })}
          />
        )}
        {t.shape === 'round' && <NumberInput label="Leave open toward front (cabaret)" value={t.openArcDeg ?? 0} min={0} max={180} step={15} suffix="°" onChange={(n) => update(t.id, { openArcDeg: n || undefined })} />}
      </Section>}
      {t.shape !== 'cocktail' && (
        <Section title="Seats">
          <NumberInput label="Seats" value={t.seats} min={0} max={60} onChange={(n) => update(t.id, isRow ? { seats: n, width: Math.max(1, n) * (settings.chairWidth + settings.chairGap) - settings.chairGap } : { seats: n })} />
          {!isRow && <><p className={fit === 'ok' ? 'muted' : fit === 'cramped' ? 'warn' : 'err'}>
            Comfortable: <b>{suggested}</b> · Squeezed max: <b>{max}</b>
            {fit === 'cramped' && ' — this will be tight.'}
            {fit === 'overfull' && ' — chairs will overlap!'}
          </p>
          {t.seats !== suggested && (
            <button className="link" onClick={() => update(t.id, { seats: suggested })}>
              Use {suggested} seats
            </button>
          )}</>}
        </Section>
      )}
      <Section title="Position">
        <div className="grid2">
          <NumberInput label="Rotation" value={Math.round(t.rotation)} step={15} suffix="°" onChange={(n) => update(t.id, { rotation: ((n % 360) + 360) % 360 })} />
        </div>
        <div className="btn-row">
          <button onClick={duplicateSelection}>Duplicate</button>
          <button className="danger-text" onClick={deleteSelection}>
            Delete
          </button>
        </div>
      </Section>
    </div>
  )
}

function FixtureInspector({ f }: { f: Fixture }) {
  const units = usePlan((s) => s.data.units)
  const def = FIXTURE_BY_KIND[f.kind]
  const set = (p: Partial<Fixture>) => mutateLayout((l) => void Object.assign(l.fixtures.find((x) => x.id === f.id)!, p))
  return (
    <div className="panel-scroll">
      <Section title={def?.label ?? 'Fixture'}>
        <TextInput label="Label" value={f.label} onChange={(s) => set({ label: s })} />
        <div className="grid2">
          <LengthInput label="Width" value={f.width} units={units} onChange={(mm) => set({ width: mm })} />
          <LengthInput label="Depth" value={f.depth} units={units} onChange={(mm) => set({ depth: mm })} />
        </div>
        <NumberInput label="Rotation" value={Math.round(f.rotation)} step={15} suffix="°" onChange={(n) => set({ rotation: ((n % 360) + 360) % 360 })} />
        <label className="field">
          <span>Notes</span>
          <textarea rows={3} defaultValue={f.notes ?? ''} placeholder={f.kind === 'screen' ? 'e.g. 3 m screen, HDMI from AV desk' : 'Anything the venue / crew should know'} onBlur={(e) => e.target.value !== (f.notes ?? '') && set({ notes: e.target.value })} />
        </label>
        <TextInput label="Elsewhere in venue? (leave blank if on this plan)" value={f.offPlan ?? ''} placeholder="e.g. Level 2, Room 205" onChange={(s) => set({ offPlan: s || undefined })} />
        <div className="btn-row">
          <button onClick={duplicateSelection}>Duplicate</button>
          <button className="danger-text" onClick={deleteSelection}>
            Delete
          </button>
        </div>
      </Section>
    </div>
  )
}

function MultiInspector({ count }: { count: number }) {
  return (
    <div className="panel-scroll">
      <Section title={`${count} items selected`}>
        <p className="muted">Drag any of them to move them together.</p>
        <div className="btn-row">
          <button onClick={duplicateSelection}>Duplicate</button>
          <button className="danger-text" onClick={deleteSelection}>
            Delete
          </button>
        </div>
      </Section>
    </div>
  )
}

function LayoutSummary() {
  const layout = useActiveLayout()
  const { settings, units, guests } = usePlan((s) => s.data)
  const seats = layout.tables.reduce((a, t) => a + t.seats, 0)
  const attending = guests.filter((g) => g.rsvp !== 'declined').length
  const area = polygonArea(layout.room.outline)
  return (
    <div className="panel-scroll">
      <Section title={layout.name}>
        <dl className="stats">
          <dt>Tables</dt>
          <dd>{layout.tables.filter((t) => t.shape !== 'cocktail').length}</dd>
          <dt>Seats</dt>
          <dd>{seats}</dd>
          <dt>Guests (not declined)</dt>
          <dd className={attending > seats ? 'err' : ''}>{attending}</dd>
          {area > 0 && (
            <>
              <dt>Room area</dt>
              <dd>{units === 'imperial' ? `${Math.round(area / 92903.04)} sq ft` : `${Math.round(area / 1e6)} m²`}</dd>
            </>
          )}
        </dl>
        {attending > seats && <p className="warn">You need {attending - seats} more seats.</p>}
      </Section>
      <CheckUps />
      <Section title="Table numbers">
        <p className="muted">Numbers tables left-to-right, row by row, VIP tables first. Skipped numbers: {settings.skipNumbers.join(', ') || 'none'} (change in ⚙ Settings).</p>
        <button
          onClick={() => {
            const map = renumberReadingOrder(layout.tables, settings.skipNumbers)
            mutateLayout((l) => l.tables.forEach((t) => (t.id in map ? (t.number = map[t.id]) : undefined)))
          }}
        >
          Renumber all tables
        </button>
      </Section>
      <Section title="Tips">
        <ul className="tips">
          <li>Scroll to move around (Shift + scroll moves sideways); Ctrl + scroll or pinch to zoom. Drag empty space to pan.</li>
          <li>Right-click a table or the floor for quick actions like copy, paste, align and rotate.</li>
          <li>Shift-click to select several; drag to move them together.</li>
          <li>Chair spacing: {formatLength(settings.chairWidth, units)} chair + {formatLength(settings.chairGap, units)} gap.</li>
        </ul>
      </Section>
    </div>
  )
}

function polygonArea(pts: { x: number; y: number }[]) {
  let a = 0
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i]
    const q = pts[(i + 1) % pts.length]
    a += p.x * q.y - q.x * p.y
  }
  return Math.abs(a) / 2
}

function IssueList({ issues }: { issues: SpacingIssue[] }) {
  const setUi = useUi((s) => s.set)
  return (
    <ul className="issues boxed" role="list">
      {issues.map((i, k) => (
        <li key={k} className={i.severity === 'error' ? 'err' : 'warn'}>
          <button className="link" onClick={() => setUi({ selection: i.ids.slice(0, 1) })}>
            {i.severity === 'error' ? '⛔ ' : '⚠ '}
            {i.message}
          </button>
        </li>
      ))}
    </ul>
  )
}

function CheckUps() {
  const layout = useActiveLayout()
  const settings = usePlan((s) => s.data.settings)
  const issues = spacingIssues(layout, settings)
  return (
    <Section title={`Check-ups (${issues.length})`}>
      {issues.length === 0 ? (
        <p className="muted">{layout.tables.length ? 'Spacing, exits and walls all look good.' : 'Place some tables and we’ll check spacing, exits and walls.'}</p>
      ) : (
        <>
          <IssueList issues={issues.slice(0, 30)} />
          {issues.length > 30 && <p className="muted">…and {issues.length - 30} more.</p>}
          <p className="muted">Minimum gap between tables: {(settings.tableGap / 1000).toFixed(1)} m (change in ⚙ Settings).</p>
        </>
      )}
    </Section>
  )
}
