import { useMemo, useState } from 'react'
import * as XLSX from 'xlsx'
import { applyCalibration, useDialog } from '../canvas/tools'
import { SHAPE_LABELS } from '../model/catalog'
import { newId, newLayout, newWedding, rectOutline } from '../model/factory'
import { suggestedSeats } from '../model/geometry'
import { GUEST_FIELD_LABELS, guessMapping, looksLikeHeader, parseDelimited, rowsToGuests, type GuestField } from '../model/guests'
import { parseSkipList, tableLabel } from '../model/labels'
import { FIELD_LABEL, planMerge, type MergePlan, type MissingAction } from '../model/merge'
import type { TableShape, TableType, UnitSystem } from '../model/types'
import { formatLength, parseLength } from '../model/units'
import { exportPng, exportXlsx, planFits, printPlan, renderLayoutPng, type PrintOptions } from '../io/exports'
import { pickFile } from '../io/files'
import { startNewPlan, saveToFile } from '../io/persist'
import { mutateLayout, toast, useActiveLayout, usePlan, useUi } from '../store/store'
import { Check, LengthInput, Modal, NumberInput, Select, TextInput } from './controls'
import { ShapeIcon } from './DesignPanel'
import { PerspectiveDialog, VenueExportDialog, VenueImportDialog, WizardDialog } from './Phase4Dialogs'
import { DisplayDialog, ShortcutList } from './DisplayDialog'
import { GuestGridDialog, TemplateButtons } from './GuestGrid'
import { AddLayoutDialog, AutoSeatDialog, GenerateDialog, OffPlanDialog, RenameLayoutDialog } from './Phase2Dialogs'

export function Dialogs() {
  const d = useDialog((s) => s.dialog)
  const close = useDialog((s) => s.close)
  if (!d) return null
  switch (d.kind) {
    case 'calibrate':
      return <CalibrateDialog a={d.a} b={d.b} onClose={close} />
    case 'guests-import':
      return <GuestImportDialog onClose={close} />
    case 'room-size':
      return <RoomSizeDialog onClose={close} />
    case 'table-types':
      return <TableTypesDialog onClose={close} />
    case 'export':
      return <ExportDialog onClose={close} />
    case 'snapshots':
      return <SnapshotsDialog onClose={close} />
    case 'settings':
      return <SettingsDialog onClose={close} />
    case 'new-plan':
      return <NewPlanDialog onClose={close} />
    case 'help':
      return <HelpDialog onClose={close} />
    case 'display':
      return <DisplayDialog onClose={close} />
    case 'guest-grid':
      return <GuestGridDialog onClose={close} />
    case 'dwg':
      return <DwgDialog onClose={close} />
    case 'generate':
      return <GenerateDialog onClose={close} />
    case 'add-layout':
      return <AddLayoutDialog onClose={close} />
    case 'rename-layout':
      return <RenameLayoutDialog id={d.id} onClose={close} />
    case 'off-plan':
      return <OffPlanDialog onClose={close} />
    case 'autoseat':
      return <AutoSeatDialog onClose={close} />
    case 'perspective':
      return <PerspectiveDialog points={d.points} onClose={close} />
    case 'venue-export':
      return <VenueExportDialog onClose={close} />
    case 'venue-import':
      return <VenueImportDialog onClose={close} />
    case 'wizard':
      return <WizardDialog onClose={close} />
  }
}

/* ------------------------------ Calibration ------------------------------ */

function CalibrateDialog({ a, b, onClose }: { a: { x: number; y: number }; b: { x: number; y: number }; onClose: () => void }) {
  const units = usePlan((s) => s.data.units)
  const layout = useActiveLayout()
  const [text, setText] = useState('')
  const mm = parseLength(text, units)
  const measured = Math.hypot(b.x - a.x, b.y - a.y)
  const bg = layout.background
  const preview = mm && bg ? ((bg.mmPerPx * mm) / measured) * bg.pxWidth : null
  const apply = () => {
    if (!mm) return
    applyCalibration(a, b, mm)
    onClose()
  }
  return (
    <Modal
      title="How far apart are those two points?"
      onClose={onClose}
      footer={
        <>
          <button onClick={() => (onClose(), useUi.getState().set({ tool: { kind: 'calibrate', points: [] } }))}>Pick again</button>
          <button className="primary" disabled={!mm} onClick={apply}>
            Set scale
          </button>
        </>
      }
    >
      <p>Type the real distance between the two points you clicked, e.g. the length of a wall from the venue's plan.</p>
      <label className="field">
        <span>Real distance</span>
        <input autoFocus value={text} placeholder={units === 'imperial' ? "e.g. 60ft or 60' 6\"" : 'e.g. 18m or 1800cm'} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && apply()} />
      </label>
      {preview != null && (
        <p className="muted" role="status">
          Check: the whole plan image would then be about <b>{formatLength(preview, units)}</b> wide. A standard door is about 0.9–2 m wide — if doors on the plan look far off, re-pick the points.
        </p>
      )}
    </Modal>
  )
}

/* ------------------------------ Room size ------------------------------ */

function RoomSizeDialog({ onClose }: { onClose: () => void }) {
  const units = usePlan((s) => s.data.units)
  const layout = useActiveLayout()
  const xs = layout.room.outline.map((p) => p.x)
  const ys = layout.room.outline.map((p) => p.y)
  const [w, setW] = useState(xs.length ? Math.max(...xs) - Math.min(...xs) : 20000)
  const [d, setD] = useState(ys.length ? Math.max(...ys) - Math.min(...ys) : 15000)
  return (
    <Modal
      title="Room size"
      onClose={onClose}
      footer={
        <>
          {layout.room.outline.length > 0 && (
            <button className="danger-text" onClick={() => (mutateLayout((l) => void (l.room.outline = [])), onClose())}>
              No room outline
            </button>
          )}
          <button className="primary" onClick={() => (mutateLayout((l) => void (l.room.outline = rectOutline(w, d))), onClose())}>
            Apply
          </button>
        </>
      }
    >
      <p className="muted">A simple rectangular room. For L-shapes or odd corners use “Draw room outline”, then add pillars, doors and walls from Structure.</p>
      <div className="grid2">
        <LengthInput label="Width" value={w} units={units} onChange={setW} />
        <LengthInput label="Length" value={d} units={units} onChange={setD} />
      </div>
    </Modal>
  )
}

/* ------------------------------ Table types ------------------------------ */

function TableTypesDialog({ onClose }: { onClose: () => void }) {
  const { tableTypes, units, settings } = usePlan((s) => s.data)
  const mutate = usePlan((s) => s.mutate)
  const setType = (id: string, p: Partial<TableType>) => mutate((d) => void Object.assign(d.tableTypes.find((t) => t.id === id)!, p))
  const add = (shape: TableShape) => {
    const base: Record<TableShape, Omit<TableType, 'id' | 'name' | 'seats'>> = {
      round: { shape, width: 1800, depth: 1800 },
      rect: { shape, width: 2400, depth: 900, rectSeating: 'long-sides' },
      square: { shape, width: 1200, depth: 1200, rectSeating: 'all' },
      oval: { shape, width: 2400, depth: 1200 },
      halfmoon: { shape, width: 1500, depth: 750 },
      serpentine: { shape, width: 0, depth: 760, innerRadius: 1200, arcDeg: 90, arcSeating: 'outer' },
      cocktail: { shape, width: 800, depth: 800 },
      row: { shape, width: 5400, depth: 450 },
    }
    const g = base[shape]
    mutate((d) => void d.tableTypes.push({ ...g, id: newId(), name: `New ${SHAPE_LABELS[shape].toLowerCase()}`, seats: shape === 'cocktail' ? 0 : suggestedSeats(g, settings) }))
  }
  return (
    <Modal title="Table sizes for this wedding" onClose={onClose} wide footer={<button className="primary" onClick={onClose}>Done</button>}>
      <p className="muted">
        Set these to match what your venue has. Round tables: enter the <b>diameter</b> (e.g. 1.8m) — or type the circumference in the table's own panel. If you know how many the venue owns, enter it and we'll warn you if you place more.
      </p>
      <table className="types">
        <thead>
          <tr>
            <th />
            <th>Name</th>
            <th>Size</th>
            <th>Seats</th>
            <th>Venue has</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {tableTypes.map((t) => {
            const sug = suggestedSeats(t, settings)
            return (
              <tr key={t.id}>
                <td>
                  <ShapeIcon shape={t.shape} />
                </td>
                <td>
                  <TextInput label="" value={t.name} onChange={(s) => setType(t.id, { name: s })} />
                </td>
                <td className="size-cell">
                  {t.shape === 'serpentine' ? (
                    <>
                      <LengthInput label="Inner radius" value={t.innerRadius ?? 1000} units={units} onChange={(mm) => setType(t.id, { innerRadius: mm })} />
                      <LengthInput label="Breadth" value={t.depth} units={units} onChange={(mm) => setType(t.id, { depth: mm })} />
                    </>
                  ) : t.shape === 'round' || t.shape === 'cocktail' || t.shape === 'halfmoon' ? (
                    <LengthInput label="Diameter" value={t.width} units={units} onChange={(mm) => setType(t.id, { width: mm, depth: t.shape === 'halfmoon' ? mm / 2 : mm })} />
                  ) : (
                    <>
                      <LengthInput label="Length" value={t.width} units={units} onChange={(mm) => setType(t.id, { width: mm, depth: t.shape === 'square' ? mm : t.depth })} />
                      {t.shape !== 'square' && <LengthInput label="Breadth" value={t.depth} units={units} onChange={(mm) => setType(t.id, { depth: mm })} />}
                    </>
                  )}
                </td>
                <td>
                  {t.shape === 'cocktail' ? (
                    <span className="muted">standing</span>
                  ) : (
                    <>
                      <NumberInput label="" value={t.seats} min={0} max={60} onChange={(n) => setType(t.id, { seats: n })} />
                      <small className={t.seats > sug ? 'warn' : 'muted'}>comfy: {sug}</small>
                    </>
                  )}
                </td>
                <td>
                  <NumberInput label="" value={t.quantity ?? 0} min={0} onChange={(n) => setType(t.id, { quantity: n || undefined })} />
                </td>
                <td>
                  <button className="icon danger-text" aria-label={`Delete ${t.name}`} onClick={() => mutate((d) => void (d.tableTypes = d.tableTypes.filter((x) => x.id !== t.id)))}>
                    ✕
                  </button>
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
      <div className="btn-row">
        <span className="muted">Add:</span>
        {(Object.keys(SHAPE_LABELS) as TableShape[]).map((s) => (
          <button key={s} onClick={() => add(s)}>
            {SHAPE_LABELS[s]}
          </button>
        ))}
      </div>
    </Modal>
  )
}

/* ------------------------------ Guest import ------------------------------ */

function GuestImportDialog({ onClose }: { onClose: () => void }) {
  const data = usePlan((s) => s.data)
  const mutate = usePlan((s) => s.mutate)
  const layoutId = useUi((s) => s.layoutId)
  const [rows, setRows] = useState<string[][] | null>(null)
  const [hasHeader, setHasHeader] = useState(true)
  const [mapping, setMapping] = useState<GuestField[]>([])
  const [paste, setPaste] = useState('')
  const [review, setReview] = useState(false)
  const [skipNew, setSkipNew] = useState<Set<number>>(new Set())
  const [skipChanges, setSkipChanges] = useState<Set<string>>(new Set())
  const [missingAction, setMissingAction] = useState<MissingAction>('keep')

  const load = (r: string[][]) => {
    if (!r.length) return toast('No rows found.', 'error')
    const header = looksLikeHeader(r[0])
    setHasHeader(header)
    setMapping(header ? guessMapping(r[0]) : r[0].map((_, i) => (i === 0 ? 'name' : 'ignore')))
    setRows(r)
  }

  const fromFile = async () => {
    const f = await pickFile('.csv,.tsv,.txt,.xlsx,.xls,.ods')
    if (!f) return
    if (/\.(xlsx|xls|ods)$/i.test(f.name)) {
      const wb = XLSX.read(await f.arrayBuffer())
      const ws = wb.Sheets[wb.SheetNames[0]]
      const r = XLSX.utils.sheet_to_json<string[]>(ws, { header: 1, raw: false, defval: '' }).map((row) => row.map((c) => String(c ?? '').trim())).filter((row) => row.some(Boolean))
      load(r)
    } else load(parseDelimited(await f.text()))
  }

  const body = useMemo(() => (rows ? (hasHeader ? rows.slice(1) : rows) : []), [rows, hasHeader])
  const preview = useMemo(() => rowsToGuests(body, mapping), [body, mapping])
  const fieldsOk = mapping.includes('name') || mapping.includes('firstName') || mapping.includes('lastName')
  const merging = data.guests.length > 0
  const plan = useMemo(() => (merging && review ? planMerge(data.guests, preview, mapping) : null), [merging, review, data.guests, preview, mapping])
  const layout = data.layouts.find((l) => l.id === layoutId) ?? data.layouts[0]
  const findTable = (v?: string) => (v ? layout.tables.find((t) => String(t.number) === v || t.name?.toLowerCase() === v.toLowerCase() || tableLabel(t).toLowerCase() === v.toLowerCase()) : undefined)

  const doImport = () => {
    let seated = 0
    let updated = 0
    let added = 0
    let missingDone = 0
    mutate((d) => {
      const l = d.layouts.find((x) => x.id === layout.id)!
      const seat = (gid: string, table?: string) => {
        const t = findTable(table)
        if (t && l.assignments[gid]?.tableId !== t.id) {
          l.assignments[gid] = { tableId: t.id, pinned: true }
          seated++
        }
      }
      const toAdd = plan ? plan.added.filter((_, i) => !skipNew.has(i)) : preview
      // Plus-ones point at their host's new id; if the host matched an existing guest, re-point.
      const hostMap = new Map<string, string>()
      if (plan) {
        for (const m of plan.matched) {
          hostMap.set(m.incoming.guest.id, m.existing.id)
          if (skipChanges.has(m.existing.id)) continue
          const g = d.guests.find((x) => x.id === m.existing.id)!
          for (const c of m.changes) (g as unknown as Record<string, unknown>)[c.field] = c.to
          if (m.changes.length) updated++
          seat(g.id, m.incoming.table)
        }
        for (const gm of plan.missing) {
          if (missingAction === 'keep') continue
          missingDone++
          if (missingAction === 'decline') d.guests.find((x) => x.id === gm.id)!.rsvp = 'declined'
          else {
            d.guests = d.guests.filter((x) => x.id !== gm.id)
            for (const ll of d.layouts) delete ll.assignments[gm.id]
          }
        }
      }
      for (const p of toAdd) {
        if (p.guest.plusOneOf && hostMap.has(p.guest.plusOneOf)) p.guest.plusOneOf = hostMap.get(p.guest.plusOneOf)
        d.guests.push(p.guest)
        added++
        seat(p.guest.id, p.table)
      }
    })
    const parts = [added && `added ${added}`, updated && `updated ${updated}`, missingDone && `${missingAction === 'decline' ? 'marked declined' : 'removed'} ${missingDone}`, seated && `seated ${seated} from the Table column`].filter(Boolean)
    toast(parts.length ? `Guest list: ${parts.join(', ')}.` : 'Nothing changed — your list is up to date.')
    onClose()
  }

  const fmt = (v: unknown) => (v === true ? 'yes' : v === false ? 'no' : v == null || v === '' ? '—' : String(v))

  return (
    <Modal
      title={merging ? 'Add or update guests from a list' : 'Add guests from a list'}
      onClose={onClose}
      wide
      footer={
        rows && (
          <>
            <button onClick={() => (review ? setReview(false) : setRows(null))}>Back</button>
            {merging && !review ? (
              <button className="primary" disabled={!fieldsOk || !preview.length} onClick={() => setReview(true)}>
                Next: review changes
              </button>
            ) : (
              <button className="primary" disabled={!fieldsOk || !preview.length} onClick={doImport}>
                {plan ? 'Apply changes' : `Add ${preview.length} guests`}
              </button>
            )}
          </>
        )
      }
    >
      {!rows ? (
        <>
          <div className="import-ways">
            <button
              className="way"
              onClick={() => {
                onClose()
                useDialog.getState().open({ kind: 'guest-grid' })
              }}
            >
              <b>⌨ Type them in</b>
              <span>A simple table, right here. Best for a short list or a few late additions.</span>
            </button>
            <div className="way static">
              <b>⬇ Use our template</b>
              <span>Fill it in with Excel, Numbers or Google Sheets, then upload it below.</span>
              <div className="btn-row">
                <TemplateButtons />
              </div>
            </div>
          </div>
          <p>
            <b>Already have a list?</b> Copy the rows from Excel or Google Sheets and paste them below (include the header row if you have one), or upload a CSV / Excel file. RSVP sites (Zola, The Knot, Google Forms…) can all export CSV.
          </p>
          {merging && <p className="muted">Already have guests? Import your updated list — we'll match people up, keep everyone's seats, and show you what changed before anything is saved.</p>}
          <textarea className="paste" rows={8} placeholder={'Name\tSide\tGroup\tDietary\nAunty May\tBride\tFamily\tVegetarian'} value={paste} onChange={(e) => setPaste(e.target.value)} />
          <div className="btn-row">
            <button className="primary" disabled={!paste.trim()} onClick={() => load(parseDelimited(paste))}>
              Continue
            </button>
            <button onClick={fromFile}>Upload CSV / Excel…</button>
          </div>
        </>
      ) : plan ? (
        <MergeReview
          plan={plan}
          fmt={fmt}
          skipNew={skipNew}
          setSkipNew={setSkipNew}
          skipChanges={skipChanges}
          setSkipChanges={setSkipChanges}
          missingAction={missingAction}
          setMissingAction={setMissingAction}
          seatedIds={new Set(Object.keys(layout.assignments))}
          tableChanged={(m) => { const t = findTable(m.incoming.table); return !!t && layout.assignments[m.existing.id]?.tableId !== t.id }}
        />
      ) : (
        <>
          <Check label="First row is a header" checked={hasHeader} onChange={setHasHeader} />
          <p className="muted">Check what each column means. We guessed from the headers.</p>
          <div className="map-scroll">
            <table className="mapping">
              <thead>
                <tr>
                  {rows[0].map((h, i) => (
                    <th key={i}>
                      <select value={mapping[i] ?? 'ignore'} onChange={(e) => setMapping(mapping.map((m, j) => (j === i ? (e.target.value as GuestField) : m)))} aria-label={`Column ${i + 1}`}>
                        {(Object.keys(GUEST_FIELD_LABELS) as GuestField[]).map((f) => (
                          <option key={f} value={f}>
                            {GUEST_FIELD_LABELS[f]}
                          </option>
                        ))}
                      </select>
                      {hasHeader && <div className="hdr">{h}</div>}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {body.slice(0, 6).map((r, i) => (
                  <tr key={i}>
                    {rows[0].map((_, j) => (
                      <td key={j}>{r[j]}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!fieldsOk && <p className="err">Pick which column holds the guest's name.</p>}
          <p>
            <b>{preview.length}</b> guests found{preview.some((p) => p.guest.plusOneOf) ? ' (including plus-ones)' : ''}.
          </p>
        </>
      )}
    </Modal>
  )
}

function MergeReview(p: {
  plan: MergePlan
  fmt: (v: unknown) => string
  skipNew: Set<number>
  setSkipNew: (s: Set<number>) => void
  skipChanges: Set<string>
  setSkipChanges: (s: Set<string>) => void
  missingAction: MissingAction
  setMissingAction: (a: MissingAction) => void
  seatedIds: Set<string>
  tableChanged: (m: MergePlan['matched'][number]) => boolean
}) {
  const changed = p.plan.matched.filter((m) => m.changes.length || p.tableChanged(m))
  const same = p.plan.matched.length - changed.length
  const toggle = <T,>(set: Set<T>, v: T, fn: (s: Set<T>) => void) => {
    const n = new Set(set)
    if (n.has(v)) n.delete(v)
    else n.add(v)
    fn(n)
  }
  return (
    <div className="merge">
      <p>
        <b>{p.plan.matched.length}</b> matched ({same} unchanged) · <b>{p.plan.added.length}</b> new · <b>{p.plan.missing.length}</b> not in the new list. Seats are kept for everyone who matched.
      </p>
      {changed.length > 0 && (
        <section>
          <h3>Changed ({changed.length})</h3>
          <ul className="merge-list">
            {changed.map((m) => (
              <li key={m.existing.id}>
                <label className="check">
                  <input type="checkbox" checked={!p.skipChanges.has(m.existing.id)} onChange={() => toggle(p.skipChanges, m.existing.id, p.setSkipChanges)} />
                  <span>
                    <b>{m.existing.name}</b>
                    {m.how === 'similar' && <em className="warn"> (matched “{m.incoming.guest.name}” by similar spelling)</em>}
                    {m.changes.map((c) => (
                      <span key={String(c.field)} className="chg">
                        {FIELD_LABEL[c.field] ?? String(c.field)}: <s>{p.fmt(c.from)}</s> → {p.fmt(c.to)}
                      </span>
                    ))}
                    {p.tableChanged(m) && <span className="chg">Table → {m.incoming.table}</span>}
                  </span>
                </label>
              </li>
            ))}
          </ul>
        </section>
      )}
      {p.plan.added.length > 0 && (
        <section>
          <h3>New guests ({p.plan.added.length})</h3>
          <ul className="merge-list cols">
            {p.plan.added.map((a, i) => (
              <li key={a.guest.id}>
                <label className="check">
                  <input type="checkbox" checked={!p.skipNew.has(i)} onChange={() => toggle(p.skipNew, i, p.setSkipNew)} />
                  <span>{a.guest.name}</span>
                </label>
              </li>
            ))}
          </ul>
        </section>
      )}
      {p.plan.missing.length > 0 && (
        <section>
          <h3>Not in the new list ({p.plan.missing.length})</h3>
          <p className="muted">
            {p.plan.missing
              .slice(0, 12)
              .map((g) => g.name + (p.seatedIds.has(g.id) ? ' (seated)' : ''))
              .join(', ')}
            {p.plan.missing.length > 12 ? '…' : ''}
          </p>
          <Select<MissingAction>
            label="What should happen to them?"
            value={p.missingAction}
            options={[
              { value: 'keep', label: 'Keep them as they are' },
              { value: 'decline', label: 'Mark as declined (keeps them on file)' },
              { value: 'remove', label: 'Remove them from the guest list' },
            ]}
            onChange={p.setMissingAction}
          />
        </section>
      )}
    </div>
  )
}

/* ------------------------------ Export ------------------------------ */

function ExportDialog({ onClose }: { onClose: () => void }) {
  const data = usePlan((s) => s.data)
  const layout = useActiveLayout()
  const [o, setO] = useState<PrintOptions>({ plan: true, tableLists: true, alphabetical: true, caterer: true, paper: 'A3', orientation: 'landscape', scale: 0 })
  const [busy, setBusy] = useState(false)
  const [embed, setEmbed] = useState(false)
  const openDialog = useDialog((s) => s.open)
  const [size, setSize] = useState<{ w: number; h: number } | null>(null)
  const run = async (fn: () => Promise<void> | void) => {
    setBusy(true)
    try {
      await fn()
    } catch (e) {
      toast((e as Error).message, 'error')
    } finally {
      setBusy(false)
    }
  }
  const checkSize = async () => {
    const r = await renderLayoutPng(data, layout, { mode: 'seating', maxPx: 200 })
    setSize({ w: r.widthMm, h: r.heightMm })
  }
  const fits = size ? planFits(size.w, size.h, o) : true
  return (
    <Modal title="Export & print" onClose={onClose} wide>
      <div className="export-grid">
        <section>
          <h3>Plan file (everything)</h3>
          <p className="muted">One file with your floor plans, layouts, guests and versions. Open it on any device with “Open…”. This is your backup.</p>
          <button className="primary" disabled={busy} onClick={() => run(() => saveToFile(true))}>
            Save plan file…
          </button>
          <button className="link" onClick={() => openDialog({ kind: 'venue-export' })}>
            Save “{layout.name}” as a venue template (no guests)…
          </button>
        </section>
        <section>
          <h3>Spreadsheet</h3>
          <p className="muted">Guests with their table & seat in every layout, plus a sheet per layout listing each table. Excel / Google Sheets.</p>
          <button disabled={busy} onClick={() => run(() => exportXlsx(data))}>
            Download .xlsx
          </button>
        </section>
        <section>
          <h3>Picture — {layout.name}</h3>
          <p className="muted">High-resolution PNG for WhatsApp, the venue or signage.</p>
          <Check label="Include editable plan data" checked={embed} onChange={setEmbed} />
          <p className={embed ? 'warn small-note' : 'muted small-note'}>
            {embed ? 'This picture will secretly contain your whole plan — every guest’s details too. Only tick this for your own backup, not for files you send to vendors.' : 'Lets you re-open the picture later with “Open…”. Off by default to protect guest privacy.'}
          </p>
          <div className="btn-row">
            <button disabled={busy} onClick={() => run(() => exportPng(data, layout, 'seating', embed))}>
              With names
            </button>
            <button disabled={busy} onClick={() => run(() => exportPng(data, layout, 'design', embed))}>
              Layout only
            </button>
          </div>
        </section>
        <section className="span2">
          <h3>Print / PDF — {layout.name}</h3>
          <p className="muted">Opens your browser's print window. Choose “Save as PDF” there to get a PDF. (PDFs made this way can't be re-opened for editing — keep your plan file for that.)</p>
          <div className="grid2">
            <div>
              <Check label="Floor plan with names" checked={o.plan} onChange={(b) => setO({ ...o, plan: b })} />
              <Check label="Guest list per table" checked={o.tableLists} onChange={(b) => setO({ ...o, tableLists: b })} />
              <Check label="Alphabetical “find your seat”" checked={o.alphabetical} onChange={(b) => setO({ ...o, alphabetical: b })} />
              <Check label="Caterer summary (dietary per table)" checked={o.caterer} onChange={(b) => setO({ ...o, caterer: b })} />
            </div>
            <div>
              <div className="grid2">
                <Select label="Paper" value={o.paper} options={['A4', 'A3', 'Letter', 'Tabloid'].map((v) => ({ value: v as PrintOptions['paper'], label: v }))} onChange={(v) => setO({ ...o, paper: v })} />
                <Select label="Orientation" value={o.orientation} options={[{ value: 'landscape', label: 'Landscape' }, { value: 'portrait', label: 'Portrait' }]} onChange={(v) => setO({ ...o, orientation: v as PrintOptions['orientation'] })} />
              </div>
              <Select
                label="Plan scale"
                value={String(o.scale)}
                options={[
                  { value: '0', label: 'Fit to page' },
                  { value: '50', label: '1:50' },
                  { value: '100', label: '1:100' },
                  { value: '200', label: '1:200' },
                  { value: '250', label: '1:250' },
                  { value: '500', label: '1:500' },
                ]}
                onChange={(v) => {
                  setO({ ...o, scale: Number(v) })
                  if (Number(v) && !size) checkSize()
                }}
              />
              {o.scale > 0 && !fits && <p className="warn">At 1:{o.scale} the plan is bigger than {o.paper}. Try a larger paper, a smaller scale, or “Fit to page”.</p>}
            </div>
          </div>
          <button className="primary" disabled={busy || !(o.plan || o.tableLists || o.alphabetical || o.caterer)} onClick={() => run(() => printPlan(data, layout, o))}>
            {busy ? 'Preparing…' : 'Print / Save as PDF'}
          </button>
        </section>
      </div>
    </Modal>
  )
}

/* ------------------------------ Snapshots ------------------------------ */

function SnapshotsDialog({ onClose }: { onClose: () => void }) {
  const data = usePlan((s) => s.data)
  const mutate = usePlan((s) => s.mutate)
  const [name, setName] = useState('')
  const save = () => {
    const { snapshots: _s, ...rest } = data
    mutate((d) => void d.snapshots.unshift({ id: newId(), name: name.trim() || new Date().toLocaleString(), createdAt: new Date().toISOString(), data: JSON.stringify(rest) }))
    setName('')
    toast('Version saved.')
  }
  const restore = (id: string) => {
    const snap = data.snapshots.find((s) => s.id === id)
    if (!snap || !confirm(`Go back to “${snap.name}”? Your current state is saved as a version first, so you can come back.`)) return
    const { snapshots: _s, ...rest } = data
    const parsed = JSON.parse(snap.data)
    mutate((d) => {
      const auto = { id: newId(), name: `Before restoring “${snap.name}”`, createdAt: new Date().toISOString(), data: JSON.stringify(rest) }
      const keep = [auto, ...d.snapshots]
      Object.assign(d, parsed, { snapshots: keep })
    })
    const ui = useUi.getState()
    if (!usePlan.getState().data.layouts.some((l) => l.id === ui.layoutId)) ui.set({ layoutId: usePlan.getState().data.layouts[0].id })
    onClose()
    toast(`Restored “${snap.name}”.`)
  }
  return (
    <Modal title="Versions" onClose={onClose}>
      <p className="muted">Save a named restore point before big changes (e.g. “Before Mum's changes”). Versions are kept inside your plan file.</p>
      <div className="inline">
        <input value={name} placeholder="Version name" onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && save()} aria-label="Version name" />
        <button className="primary" onClick={save}>
          Save version
        </button>
      </div>
      <ul className="snapshots">
        {data.snapshots.length === 0 && <li className="muted">No versions yet.</li>}
        {data.snapshots.map((s) => (
          <li key={s.id}>
            <span>
              <b>{s.name}</b>
              <small>{new Date(s.createdAt).toLocaleString()}</small>
            </span>
            <span className="btn-row">
              <button onClick={() => restore(s.id)}>Restore</button>
              <button className="icon danger-text" aria-label={`Delete ${s.name}`} onClick={() => confirm(`Delete version “${s.name}”?`) && mutate((d) => void (d.snapshots = d.snapshots.filter((x) => x.id !== s.id)))}>
                ✕
              </button>
            </span>
          </li>
        ))}
      </ul>
    </Modal>
  )
}

/* ------------------------------ Settings ------------------------------ */

function SettingsDialog({ onClose }: { onClose: () => void }) {
  const data = usePlan((s) => s.data)
  const mutate = usePlan((s) => s.mutate)
  const s = data.settings
  const set = (p: Partial<typeof s>) => mutate((d) => void Object.assign(d.settings, p))
  const [skip, setSkip] = useState(s.skipNumbers.join(', '))
  return (
    <Modal title="Plan settings" onClose={onClose} footer={<button className="primary" onClick={onClose}>Done</button>}>
      <Select<UnitSystem> label="Units" value={data.units} options={[{ value: 'metric', label: 'Metric (m, cm)' }, { value: 'imperial', label: 'Imperial (ft, in)' }]} onChange={(v) => mutate((d) => void (d.units = v))} />
      <h3>Chairs</h3>
      <div className="grid2">
        <LengthInput label="Chair width" value={s.chairWidth} units={data.units} onChange={(mm) => set({ chairWidth: mm })} />
        <LengthInput label="Chair depth" value={s.chairDepth} units={data.units} onChange={(mm) => set({ chairDepth: mm })} />
        <LengthInput label="Gap between chairs" value={s.chairGap} units={data.units} min={0} onChange={(mm) => set({ chairGap: mm })} />
      </div>
      <h3>Spacing warnings</h3>
      <div className="grid2">
        <LengthInput label="Min. gap between tables" value={s.tableGap} units={data.units} onChange={(mm) => set({ tableGap: mm })} help="About 1.5 m lets chairs push back and waiters pass" />
        <LengthInput label="Clear zone in front of exits" value={s.exitClearance} units={data.units} onChange={(mm) => set({ exitClearance: mm })} />
      </div>
      <h3>Table numbers</h3>
      <label className="field">
        <span>Numbers to skip (e.g. 4, 13)</span>
        <input value={skip} onChange={(e) => setSkip(e.target.value)} onBlur={() => set({ skipNumbers: parseSkipList(skip) })} placeholder="e.g. 4, 13" />
      </label>
    </Modal>
  )
}

/* ------------------------------ New plan ------------------------------ */

function NewPlanDialog({ onClose }: { onClose: () => void }) {
  const [name, setName] = useState('')
  const [units, setUnits] = useState<UnitSystem>('metric')
  const [style, setStyle] = useState<'banquet' | 'theatre'>('banquet')
  const [w, setW] = useState(20000)
  const [d, setD] = useState(15000)
  const create = async () => {
    const wd = newWedding(name.trim() || 'Our Wedding', units)
    wd.layouts = [newLayout(style === 'theatre' ? 'Ceremony' : 'Reception', style, w, d)]
    await startNewPlan(wd)
    onClose()
  }
  return (
    <Modal
      title="Start a new plan"
      onClose={onClose}
      footer={
        <>
          <button onClick={onClose}>Cancel</button>
          <button className="primary" onClick={create}>
            Create
          </button>
        </>
      }
    >
      <p className="warn">This replaces the plan open in this browser. Save your current plan first if you want to keep it.</p>
      <TextInput label="Wedding name" value={name} placeholder="e.g. Mei & Daniel" onChange={setName} />
      <div className="grid2">
        <Select<UnitSystem> label="Units" value={units} options={[{ value: 'metric', label: 'Metric (m)' }, { value: 'imperial', label: 'Imperial (ft)' }]} onChange={setUnits} />
        <Select label="First layout" value={style} options={[{ value: 'banquet', label: 'Banquet (dinner tables)' }, { value: 'theatre', label: 'Theatre (rows, ceremony)' }]} onChange={(v) => setStyle(v as 'banquet' | 'theatre')} />
      </div>
      <div className="grid2">
        <LengthInput label="Room width" value={w} units={units} onChange={setW} />
        <LengthInput label="Room length" value={d} units={units} onChange={setD} />
      </div>
      <p className="muted">You can upload the venue's floor plan right after.</p>
    </Modal>
  )
}

/* ------------------------------ Help & DWG ------------------------------ */

function HelpDialog({ onClose }: { onClose: () => void }) {
  return (
    <Modal title="Help & shortcuts" onClose={onClose} wide>
      <h3>Getting started</h3>
      <ol>
        <li>
          <b>Design:</b> upload the venue's floor plan and set its scale (click two points, type the real distance), or set a room size.
        </li>
        <li>Pick a table size on the left and click the plan to place it. Add screens, speakers, toilets, the reception desk and so on.</li>
        <li>
          <b>Seating:</b> paste your guest list, then drag names onto tables.
        </li>
        <li>
          <b>Save</b> your plan file often — it's your backup and lets you open the plan on another device.
        </li>
      </ol>
      <h3>Keyboard shortcuts</h3>
      <ShortcutList />
      <p className="muted">
        Right-click (or long-press on a tablet) the plan for quick actions. Text size, dark mode, fonts and colourblind mode are under <b>Aa</b> in the top bar.
      </p>
      <h3>Privacy</h3>
      <p className="muted">Everything stays on this device. There are no accounts and nothing is uploaded. Your plan is saved in this browser and in the plan files you save.</p>
    </Modal>
  )
}

function DwgDialog({ onClose }: { onClose: () => void }) {
  return (
    <Modal title="DWG files need one extra step" onClose={onClose} footer={<button className="primary" onClick={onClose}>OK</button>}>
      <p>DWG is AutoCAD's own closed format, and browsers can't open it. Ask the venue (or whoever sent it) for a <b>PDF</b> of the floor plan — venues almost always have one — or convert it yourself:</p>
      <ul>
        <li>
          <b>AutoCAD / DWG TrueView (free):</b> File → Plot / Export → PDF.
        </li>
        <li>
          <b>Autodesk Viewer (free, online):</b> open the DWG, then print to PDF.
        </li>
        <li>Then upload the PDF here and set the scale using a wall whose length is written on the drawing.</li>
      </ul>
    </Modal>
  )
}
