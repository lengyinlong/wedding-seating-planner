import { useMemo, useState } from 'react'
import { useDialog } from '../canvas/tools'
import { fitTo } from '../canvas/view'
import { layoutBounds } from '../model/bounds'
import { newFixture, newId, newLayout } from '../model/factory'
import { autoSeat, DEFAULT_AUTOSEAT, type AutoSeatOptions } from '../model/autoseat'
import { defaultBanquetOptions, defaultTheatreOptions, generateBanquet, generateTheatre, PRESET_INFO, type AisleStyle, type BanquetOptions, type BanquetPreset, type TheatreOptions } from '../model/presets'
import type { LayoutStyle } from '../model/types'
import { mutateLayout, toast, useActiveLayout, usePlan, useUi } from '../store/store'
import { Check, LengthInput, Modal, NumberInput, Select, TextInput } from './controls'

/* ------------------------------ Generate layout ------------------------------ */

export function GenerateDialog({ onClose }: { onClose: () => void }) {
  const layout = useActiveLayout()
  const { guests, settings, tableTypes, units } = usePlan((s) => s.data)
  const mutate = usePlan((s) => s.mutate)
  const coming = guests.filter((g) => g.rsvp !== 'declined').length || 100
  const [preset, setPreset] = useState<BanquetPreset>('chinese')
  const [bo, setBo] = useState<BanquetOptions>(() => defaultBanquetOptions('chinese', coming))
  const [to, setTo] = useState<TheatreOptions>(() => defaultTheatreOptions(coming))
  const theatre = layout.style === 'theatre'

  const result = useMemo(() => (theatre ? generateTheatre(layout, settings, to) : generateBanquet(layout, tableTypes, settings, bo)), [theatre, layout, settings, tableTypes, to, bo])
  const seatedHere = Object.keys(layout.assignments).length
  const ok = result.placed >= result.needed

  const pick = (p: BanquetPreset) => {
    setPreset(p)
    setBo({ ...defaultBanquetOptions(p, bo.guests) })
  }

  const apply = () => {
    if (layout.tables.length && !confirm(`Replace the ${layout.tables.length} tables on “${layout.name}”?${seatedHere ? ` ${seatedHere} guests will be unseated (Undo brings them back).` : ''}`)) return
    mutate((d) => {
      const l = d.layouts.find((x) => x.id === layout.id)!
      l.tables = result.tables
      l.assignments = {}
      for (const f of result.fixtures) if (!l.fixtures.some((x) => x.kind === f.kind && !x.offPlan)) l.fixtures.push(f)
      if (result.outline) l.room.outline = result.outline
      d.tableTypes.push(...result.newTypes)
    })
    onClose()
    toast(result.message)
    requestAnimationFrame(() => {
      const st = usePlan.getState().data
      const l = st.layouts.find((x) => x.id === layout.id)!
      fitTo(layoutBounds(l, st.settings.chairDepth))
    })
  }

  return (
    <Modal
      title={theatre ? `Add rows of chairs — ${layout.name}` : `Generate a layout — ${layout.name}`}
      onClose={onClose}
      wide
      footer={
        <>
          <span className={ok ? 'muted grow' : 'warn grow'} role="status">
            {result.message}
          </span>
          <button onClick={onClose}>Cancel</button>
          <button className="primary" disabled={!result.tables.length} onClick={apply}>
            {layout.tables.length ? 'Replace layout' : 'Create layout'}
          </button>
        </>
      }
    >
      <p className="muted">We'll place everything to fit your room, then you can move, add or delete anything. Existing fixtures (screens, toilets…) are kept.</p>
      {theatre ? (
        <div className="grid3">
          <NumberInput label="Guests" value={to.guests} min={1} max={3000} onChange={(n) => setTo({ ...to, guests: n })} />
          <Select<AisleStyle>
            label="Aisle"
            value={to.aisle}
            options={[
              { value: 'centre', label: 'Centre aisle (bride left / groom right)' },
              { value: 'sides', label: 'Side aisles only' },
              { value: 'none', label: 'No aisle' },
            ]}
            onChange={(v) => setTo({ ...to, aisle: v })}
          />
          <LengthInput label="Aisle width" value={to.aisleWidth} units={units} onChange={(mm) => setTo({ ...to, aisleWidth: mm })} />
          <LengthInput label="Row spacing (front to front)" value={to.rowSpacing} units={units} onChange={(mm) => setTo({ ...to, rowSpacing: mm })} help="0.9–1 m is comfortable" />
          <NumberInput label="Max seats per side (0 = fill)" value={to.maxSeatsPerBlock} min={0} max={40} onChange={(n) => setTo({ ...to, maxSeatsPerBlock: n })} />
          <LengthInput label="Space at the front (altar)" value={to.frontGap} units={units} onChange={(mm) => setTo({ ...to, frontGap: mm })} />
          <NumberInput label="Reserved front rows (family)" value={to.reserveRows} min={0} max={10} onChange={(n) => setTo({ ...to, reserveRows: n })} />
          <Check label="Add a ceremony arch" checked={to.arch} onChange={(b) => setTo({ ...to, arch: b })} />
        </div>
      ) : (
        <>
          <div className="preset-cards" role="radiogroup" aria-label="Style">
            {(Object.keys(PRESET_INFO) as BanquetPreset[]).map((p) => (
              <button key={p} role="radio" aria-checked={preset === p} className={`preset-card ${preset === p ? 'active' : ''}`} onClick={() => pick(p)}>
                <b>{PRESET_INFO[p].label}</b>
                <small>{PRESET_INFO[p].blurb}</small>
              </button>
            ))}
          </div>
          <div className="grid3">
            <NumberInput label="Guests" value={bo.guests} min={1} max={3000} onChange={(n) => setBo({ ...bo, guests: n })} />
            <NumberInput label="Seats per table" value={bo.seatsPerTable} min={1} max={30} onChange={(n) => setBo({ ...bo, seatsPerTable: n })} />
            <LengthInput label={preset === 'long' ? 'Table length' : 'Table diameter'} value={bo.tableSize} units={units} onChange={(mm) => setBo({ ...bo, tableSize: mm })} />
            {preset === 'long' && (
              <>
                <LengthInput label="Table breadth" value={bo.tableBreadth} units={units} onChange={(mm) => setBo({ ...bo, tableBreadth: mm })} />
                <NumberInput label="Tables joined per line" value={bo.tablesPerLine} min={1} max={12} onChange={(n) => setBo({ ...bo, tablesPerLine: n })} />
              </>
            )}
          </div>
          <div className="grid3">
            <Check label="Stage at the front" checked={bo.stage} onChange={(b) => setBo({ ...bo, stage: b })} />
            <Check label="Dance floor" checked={bo.danceFloor} onChange={(b) => setBo({ ...bo, danceFloor: b })} />
            {preset !== 'long' && <Check label="March-in aisle down the middle" checked={bo.aisle} onChange={(b) => setBo({ ...bo, aisle: b })} />}
            <Check label={preset === 'chinese' || preset === 'cabaret' ? 'VIP / main table' : 'Head table'} checked={bo.mainTable} onChange={(b) => setBo({ ...bo, mainTable: b })} />
            {bo.mainTable && <NumberInput label="Seats at main table" value={bo.mainTableSeats} min={2} max={30} onChange={(n) => setBo({ ...bo, mainTableSeats: n })} />}
          </div>
        </>
      )}
    </Modal>
  )
}

/* ------------------------------ Add / rename layout ------------------------------ */

export function AddLayoutDialog({ onClose }: { onClose: () => void }) {
  const layouts = usePlan((s) => s.data.layouts)
  const mutate = usePlan((s) => s.mutate)
  const layoutId = useUi((s) => s.layoutId)
  const cur = layouts.find((l) => l.id === layoutId)
  const [name, setName] = useState(layouts.some((l) => l.name === 'Ceremony') ? 'Tea ceremony' : 'Ceremony')
  const [style, setStyle] = useState<LayoutStyle>('theatre')
  const [copy, setCopy] = useState<'room' | 'everything' | 'blank'>('room')
  const create = () => {
    const l = newLayout(name.trim() || 'Layout', style)
    if (cur && copy !== 'blank') {
      l.room = structuredClone(cur.room)
      if (cur.background) l.background = { ...cur.background }
      l.fixtures = cur.fixtures.map((f) => ({ ...f, id: newId() }))
      if (copy === 'everything') {
        const ids = new Map(cur.tables.map((t) => [t.id, newId()]))
        l.tables = cur.tables.map((t) => ({ ...t, id: ids.get(t.id)! }))
        l.assignments = Object.fromEntries(Object.entries(cur.assignments).map(([g, a]) => [g, { ...a, tableId: ids.get(a.tableId)! }]))
      }
    }
    mutate((d) => void d.layouts.push(l))
    useUi.getState().set({ layoutId: l.id, selection: [] })
    onClose()
    if (!l.tables.length) useDialog.getState().open({ kind: 'generate' })
  }
  return (
    <Modal
      title="Add a layout"
      onClose={onClose}
      footer={
        <>
          <button onClick={onClose}>Cancel</button>
          <button className="primary" onClick={create}>
            Add layout
          </button>
        </>
      }
    >
      <p className="muted">Each layout has its own tables and seats but shares the guest list — e.g. a theatre-style ceremony and a banquet reception.</p>
      <TextInput label="Name" value={name} onChange={setName} />
      <Select<LayoutStyle>
        label="Style"
        value={style}
        options={[
          { value: 'theatre', label: 'Theatre — rows of chairs (ceremony, speeches)' },
          { value: 'banquet', label: 'Banquet — dinner tables' },
        ]}
        onChange={setStyle}
      />
      {cur && (
        <Select
          label="Start from"
          value={copy}
          options={[
            { value: 'room', label: `Same room & fixtures as “${cur.name}”` },
            { value: 'everything', label: `A copy of “${cur.name}” (tables and seats too)` },
            { value: 'blank', label: 'A blank room' },
          ]}
          onChange={(v) => setCopy(v as typeof copy)}
        />
      )}
    </Modal>
  )
}

export function RenameLayoutDialog({ id, onClose }: { id: string; onClose: () => void }) {
  const layout = usePlan((s) => s.data.layouts.find((l) => l.id === id))
  const mutate = usePlan((s) => s.mutate)
  const [name, setName] = useState(layout?.name ?? '')
  const [style, setStyle] = useState<LayoutStyle>(layout?.style ?? 'banquet')
  if (!layout) return null
  return (
    <Modal
      title="Layout"
      onClose={onClose}
      footer={
        <button
          className="primary"
          onClick={() => {
            mutate((d) => void Object.assign(d.layouts.find((l) => l.id === id)!, { name: name.trim() || layout.name, style }))
            onClose()
          }}
        >
          Save
        </button>
      }
    >
      <TextInput label="Name" value={name} onChange={setName} />
      <Select<LayoutStyle> label="Style" value={style} options={[{ value: 'banquet', label: 'Banquet' }, { value: 'theatre', label: 'Theatre' }]} onChange={setStyle} />
    </Modal>
  )
}

/* ------------------------------ Off-plan room ------------------------------ */

export function OffPlanDialog({ onClose }: { onClose: () => void }) {
  const [kind, setKind] = useState('bride-room')
  const [where, setWhere] = useState('')
  const [label, setLabel] = useState('')
  const add = () => {
    const f = newFixture(kind, 0, 0)
    f.offPlan = where.trim()
    if (label.trim()) f.label = label.trim()
    mutateLayout((l) => void l.fixtures.push(f))
    onClose()
  }
  return (
    <Modal
      title="A room elsewhere in the venue"
      onClose={onClose}
      footer={
        <>
          <button onClick={onClose}>Cancel</button>
          <button className="primary" disabled={!where.trim()} onClick={add}>
            Add
          </button>
        </>
      }
    >
      <Select
        label="What is it?"
        value={kind}
        options={[
          { value: 'bride-room', label: "Bride's room" },
          { value: 'groom-room', label: "Groom's room" },
          { value: 'toilet', label: 'Toilets' },
          { value: 'coat', label: 'Coat check' },
          { value: 'kids', label: "Kids' room" },
          { value: 'reception', label: 'Reception / registration' },
        ]}
        onChange={setKind}
      />
      <TextInput label="Where is it?" value={where} placeholder="e.g. Level 2, Room 205" onChange={setWhere} />
      <TextInput label="Label (optional)" value={label} placeholder="e.g. Bridal suite" onChange={setLabel} />
    </Modal>
  )
}

/* ------------------------------ Auto-seat ------------------------------ */

export function AutoSeatDialog({ onClose }: { onClose: () => void }) {
  const layout = useActiveLayout()
  const { guests, rules } = usePlan((s) => s.data)
  const [o, setO] = useState<AutoSeatOptions>(DEFAULT_AUTOSEAT)
  const preview = useMemo(() => autoSeat(layout, guests, rules, o), [layout, guests, rules, o])
  const pending = guests.filter((g) => g.rsvp === 'pending' && !layout.assignments[g.id]).length
  const apply = () => {
    mutateLayout((l) => void (l.assignments = preview.assignments))
    useUi.getState().set({ lastAutoSeat: { count: preview.placed.length, at: Date.now() } })
    onClose()
  }
  return (
    <Modal
      title={`Auto-seat — ${layout.name}`}
      onClose={onClose}
      footer={
        <>
          <button onClick={onClose}>Cancel</button>
          <button className="primary" disabled={!preview.placed.length} onClick={apply}>
            Seat {preview.placed.length} guests
          </button>
        </>
      }
    >
      <p>Fills empty seats only. Guests you've already placed stay exactly where they are, and you can move anyone afterwards.</p>
      <ul className="tips">
        <li>Households and plus-ones sit together.</li>
        <li>“Keep together” and “keep apart” rules are followed (set them on a guest).</li>
        {layout.style === 'theatre' && <li>Bride's side fills the left, groom's side the right; reserved rows are left for you.</li>}
      </ul>
      <Select
        label="Seat people together by"
        value={o.groupBy}
        options={[
          { value: 'group', label: 'Group (and side)' },
          { value: 'side', label: 'Side only (bride / groom)' },
          { value: 'none', label: "Don't group" },
        ]}
        onChange={(v) => setO({ ...o, groupBy: v as AutoSeatOptions['groupBy'] })}
      />
      <Check label={`Include guests who haven't replied (${pending})`} checked={o.includePending} onChange={(b) => setO({ ...o, includePending: b })} />
      <Check label="Also use VIP / main tables" checked={o.useVipTables} onChange={(b) => setO({ ...o, useVipTables: b })} />
      <p role="status">
        Will seat <b>{preview.placed.length}</b> guests.
        {preview.unplaced.length > 0 && <span className="warn"> {preview.unplaced.length} won't fit — add tables or seats.</span>}
      </p>
      {preview.problems.length > 0 && (
        <ul className="issues">
          {preview.problems.map((p, i) => (
            <li key={i} className="warn">
              {p.message}
            </li>
          ))}
        </ul>
      )}
    </Modal>
  )
}
