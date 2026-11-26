import { useMemo, useState } from 'react'
import { parseQuickList } from '../model/guests'
import { seatingForLayout, seatingIssues } from '../model/seating'
import { tableLabel } from '../model/labels'
import { seatLabel } from '../model/presets'
import { checkRules } from '../model/autoseat'
import { AutoSeatBar, RulesEditor, RulesList } from './SeatingExtras'
import type { Guest, Rsvp, Side } from '../model/types'
import { EMPTY_FILTERS, mutateLayout, useActiveLayout, usePlan, useUi, type ColourBy, type Filters } from '../store/store'
import { useDialog } from '../canvas/tools'
import { colourLetters, colourMap, colourKey, FLAG_LABELS, guestColour, guestFlags, matchesFilters, matchesSearch, RSVP_LABELS, SIDE_LABELS, filtersActive } from './guestView'
import { Check, Section, Select, TextInput } from './controls'
import { usePrefs } from '../store/prefs'
import { inkOn } from './guestView'

export function GuestPanel() {
  const guests = usePlan((s) => s.data.guests)
  const mutate = usePlan((s) => s.mutate)
  const layout = useActiveLayout()
  const { colourBy, filters, search, selection } = useUi()
  const setUi = useUi((s) => s.set)
  const open = useDialog((s) => s.open)
  const [quick, setQuick] = useState('')
  const [show, setShow] = useState<'unseated' | 'all' | 'seated'>('unseated')
  const cmap = useMemo(() => colourMap(guests, colourBy), [guests, colourBy])
  const cb = usePrefs((s) => s.colourblind)
  const letters = useMemo(() => (cb ? colourLetters(cmap, colourBy) : null), [cb, cmap, colourBy])

  const tableOf = (g: Guest) => {
    const a = layout.assignments[g.id]
    return a ? layout.tables.find((t) => t.id === a.tableId) : undefined
  }
  const visible = guests.filter((g) => {
    const seated = !!layout.assignments[g.id]
    if (show === 'unseated' && (seated || g.rsvp === 'declined')) return false
    if (show === 'seated' && !seated) return false
    return matchesSearch(g, search) && matchesFilters(g, filters)
  })
  const unseatedCount = guests.filter((g) => !layout.assignments[g.id] && g.rsvp !== 'declined').length

  const addQuick = () => {
    const list = parseQuickList(quick)
    if (!list.length) return
    mutate((d) => void d.guests.push(...list))
    setQuick('')
  }

  return (
    <div className="panel-scroll guest-panel">
      <Section title={`Guests (${guests.length})`} actions={<button className="link" onClick={() => open({ kind: 'guests-import' })}>Import…</button>}>
        <label className="field">
          <span>Quick add — one per line, “+1” for a guest</span>
          <textarea rows={2} value={quick} placeholder={'Aunty May\nJohn Tan +1'} onChange={(e) => setQuick(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && (e.ctrlKey || e.metaKey) && addQuick()} />
        </label>
        <div className="btn-row">
          <button className="primary" disabled={!quick.trim()} onClick={addQuick}>
            Add
          </button>
          <button onClick={() => open({ kind: 'guests-import' })}>Paste / import list</button>
        </div>
        <div className="btn-row">
          <button onClick={() => open({ kind: 'guest-grid' })} title="Type guests into a simple table">
            ⌨ Type in a table
          </button>
          <button onClick={() => open({ kind: 'guests-import' })} title="Download an Excel / CSV template to fill in">
            ⬇ Get a template
          </button>
        </div>
      </Section>

      <AutoSeatBar />

      <div className="guest-tools">
        <input className="search" type="search" placeholder="Search guests…" value={search} onChange={(e) => setUi({ search: e.target.value })} aria-label="Search guests" />
        <div className="seg" role="tablist" aria-label="Show">
          {(['unseated', 'seated', 'all'] as const).map((k) => (
            <button key={k} className={show === k ? 'active' : ''} role="tab" aria-selected={show === k} onClick={() => setShow(k)}>
              {k === 'unseated' ? `To seat (${unseatedCount})` : k === 'seated' ? 'Seated' : 'All'}
            </button>
          ))}
        </div>
        <FilterBar />
      </div>

      <ul className="guest-list" aria-label="Guest list">
        {visible.length === 0 && <li className="muted empty">{guests.length === 0 ? 'No guests yet. Add some above.' : show === 'unseated' ? 'Everyone matching is seated 🎉' : 'No guests match.'}</li>}
        {visible.map((g) => {
          const t = tableOf(g)
          const sel = selection.includes(g.id)
          return (
            <li
              key={g.id}
              className={`guest ${sel ? 'selected' : ''}`}
              draggable
              onDragStart={(e) => {
                e.dataTransfer.setData('text/guest-id', g.id)
                e.dataTransfer.effectAllowed = 'move'
                setUi({ draggingGuest: g.id })
              }}
              onDragEnd={() => setUi({ draggingGuest: null })}
              onClick={() => setUi({ selection: sel ? [] : [g.id] })}
              title="Drag onto a table or chair — or tap here, then tap a table"
            >
              <Dot colour={guestColour(g, colourBy, cmap)} letter={letters?.[colourKey(g, colourBy)]} />
              <span className="g-name">
                {g.name}
                {g.plusOneOf && <small> (+1)</small>}
              </span>
              <span className="g-badges">
                {g.dietary && <span className="badge" title={g.dietary}>{g.dietary.slice(0, 6)}</span>}
                {g.allergies && <span className="badge err" title={`Allergy: ${g.allergies}`}>!</span>}
                {g.child && <span className="badge" title="Child">child</span>}
                {g.wheelchair && <span className="badge" title="Wheelchair">♿</span>}
                {g.rsvp !== 'attending' && <span className={`badge rsvp-${g.rsvp}`}>{g.rsvp === 'pending' ? '?' : '✕'}</span>}
              </span>
              <span className="g-table">{t ? (t.number ?? t.name ?? '•') : ''}</span>
            </li>
          )
        })}
      </ul>

      <Section title="Colour by" defaultOpen>
        <Select<ColourBy>
          label="Colour guests by"
          value={colourBy}
          options={[
            { value: 'side', label: 'Side (bride / groom)' },
            { value: 'group', label: 'Group' },
            { value: 'dietary', label: 'Dietary' },
            { value: 'rsvp', label: 'RSVP' },
            { value: 'none', label: 'No colours' },
          ]}
          onChange={(v) => setUi({ colourBy: v })}
        />
        {colourBy !== 'none' && (
          <ul className="legend">
            {Object.entries(cmap)
              .filter(([k]) => guests.some((g) => colourKey(g, colourBy) === k))
              .map(([k, c]) => (
                <li key={k}>
                  <Dot colour={c} letter={letters?.[k]} />
                  {colourBy === 'side' ? SIDE_LABELS[k] : colourBy === 'rsvp' ? RSVP_LABELS[k] : k}
                </li>
              ))}
          </ul>
        )}
      </Section>
    </div>
  )
}

function Dot({ colour, letter }: { colour: string; letter?: string }) {
  return letter ? (
    <span className="g-dot lettered" style={{ background: colour, color: inkOn(colour), textShadow: 'none' }} aria-hidden>
      {letter}
    </span>
  ) : (
    <span className="g-dot" style={{ background: colour }} aria-hidden />
  )
}

function FilterBar() {
  const guests = usePlan((s) => s.data.guests)
  const filters = useUi((s) => s.filters)
  const setUi = useUi((s) => s.set)
  const [open, setOpen] = useState(false)
  const groups = [...new Set(guests.map((g) => g.group.trim() || '(no group)'))].sort()
  const dietary = [...new Set(guests.map((g) => g.dietary.trim() || '(none)'))].sort()
  const toggle = (k: keyof Filters, v: string) => {
    const cur = filters[k]
    setUi({ filters: { ...filters, [k]: cur.includes(v) ? cur.filter((x) => x !== v) : [...cur, v] } })
  }
  const active = filtersActive(filters)
  const chips = (k: keyof Filters, values: string[], label: (v: string) => string) => (
    <div className="chips">
      {values.map((v) => (
        <button key={v} className={`chip ${filters[k].includes(v) ? 'on' : ''}`} aria-pressed={filters[k].includes(v)} onClick={() => toggle(k, v)}>
          {label(v)}
        </button>
      ))}
    </div>
  )
  return (
    <div className="filters">
      <div className="btn-row">
        <button className={active ? 'active' : ''} onClick={() => setOpen(!open)} aria-expanded={open}>
          Filter{active ? ` (${Object.values(filters).flat().length})` : ''} ▾
        </button>
        {active && (
          <button className="link" onClick={() => setUi({ filters: EMPTY_FILTERS })}>
            Clear
          </button>
        )}
      </div>
      {open && (
        <div className="filter-body">
          <h4>Side</h4>
          {chips('side', ['bride', 'groom', 'both', ''], (v) => SIDE_LABELS[v])}
          <h4>RSVP</h4>
          {chips('rsvp', ['attending', 'pending', 'declined'], (v) => RSVP_LABELS[v])}
          <h4>Group</h4>
          {chips('group', groups, (v) => v)}
          <h4>Dietary</h4>
          {chips('dietary', dietary, (v) => v)}
          <h4>Needs</h4>
          {chips('flags', Object.keys(FLAG_LABELS), (v) => FLAG_LABELS[v])}
          <p className="muted">Matching guests stay bright on the plan; everyone else fades.</p>
        </div>
      )}
    </div>
  )
}

/* ------------------------------- Right panel ------------------------------- */

export function SeatingInspector() {
  const selection = useUi((s) => s.selection)
  const guests = usePlan((s) => s.data.guests)
  const g = selection.length === 1 ? guests.find((x) => x.id === selection[0]) : undefined
  return g ? <GuestEditor g={g} /> : <SeatingSummary />
}

function GuestEditor({ g }: { g: Guest }) {
  const mutate = usePlan((s) => s.mutate)
  const guests = usePlan((s) => s.data.guests)
  const layout = useActiveLayout()
  const setUi = useUi((s) => s.set)
  const set = (p: Partial<Guest>) => mutate((d) => void Object.assign(d.guests.find((x) => x.id === g.id)!, p))
  const a = layout.assignments[g.id]
  const groups = [...new Set(guests.map((x) => x.group).filter(Boolean))]
  const diets = [...new Set(['Vegetarian', 'Vegan', 'Halal', 'No beef', 'No pork', 'No seafood', ...guests.map((x) => x.dietary).filter(Boolean)])]
  const household = g.household ? guests.filter((x) => x.household === g.household && x.id !== g.id) : []

  return (
    <div className="panel-scroll">
      <Section title={g.name}>
        <TextInput label="Name" value={g.name} onChange={(s) => s.trim() && set({ name: s.trim() })} />
        <div className="grid2">
          <Select<Side> label="Side" value={g.side} options={(['', 'bride', 'groom', 'both'] as Side[]).map((v) => ({ value: v, label: SIDE_LABELS[v] }))} onChange={(v) => set({ side: v })} />
          <Select<Rsvp> label="RSVP" value={g.rsvp} options={(['attending', 'pending', 'declined'] as Rsvp[]).map((v) => ({ value: v, label: RSVP_LABELS[v] }))} onChange={(v) => set({ rsvp: v })} />
        </div>
        <TextInput label="Group" value={g.group} list="groups-list" placeholder="e.g. Dad's colleagues" onChange={(s) => set({ group: s })} />
        <datalist id="groups-list">{groups.map((x) => <option key={x} value={x} />)}</datalist>
        <TextInput label="Dietary" value={g.dietary} list="diet-list" onChange={(s) => set({ dietary: s })} />
        <datalist id="diet-list">{diets.map((x) => <option key={x} value={x} />)}</datalist>
        <TextInput label="Allergies" value={g.allergies} onChange={(s) => set({ allergies: s })} />
        <div className="grid2">
          <Check label="Child" checked={g.child} onChange={(b) => set({ child: b })} />
          <Check label="High chair" checked={g.highChair} onChange={(b) => set({ highChair: b })} />
          <Check label="Elderly" checked={g.elderly} onChange={(b) => set({ elderly: b })} />
          <Check label="Wheelchair" checked={g.wheelchair} onChange={(b) => set({ wheelchair: b })} />
        </div>
        <TextInput label="Household label (for cards & lists)" value={g.householdLabel ?? ''} placeholder="e.g. Mr & Mrs Tan & family" onChange={(s) => mutate((d) => d.guests.forEach((x) => (x.id === g.id || (g.household && x.household === g.household) ? (x.householdLabel = s || undefined) : undefined)))} />
        {household.length > 0 && <p className="muted">Same household: {household.map((x) => x.name).join(', ')}</p>}
        <label className="field">
          <span>Notes</span>
          <textarea rows={2} defaultValue={g.notes} key={g.id} onBlur={(e) => e.target.value !== g.notes && set({ notes: e.target.value })} />
        </label>
      </Section>
      <Section title={`Seat — ${layout.name}`}>
        <Select
          label="Table"
          value={a?.tableId ?? ''}
          options={[{ value: '', label: '— not seated —' }, ...layout.tables.filter((t) => t.seats > 0).map((t) => ({ value: t.id, label: tableLabel(t) }))]}
          onChange={(v) => mutateLayout((l) => (v ? (l.assignments[g.id] = { tableId: v, pinned: true }) : delete l.assignments[g.id]))}
        />
        {a && (() => {
          const t = layout.tables.find((x) => x.id === a.tableId)
          if (!t) return null
          return (
            <Select
              label="Seat"
              value={a.seat != null ? String(a.seat) : ''}
              options={[{ value: '', label: 'Any free seat' }, ...Array.from({ length: t.seats }, (_, i) => ({ value: String(i), label: `Seat ${seatLabel(t, i)}` }))]}
              onChange={(v) => mutateLayout((l) => void (l.assignments[g.id] = { tableId: t.id, seat: v === '' ? undefined : Number(v), pinned: true }))}
            />
          )
        })()}
        {household.length > 0 && a && (
          <button className="link" onClick={() => mutateLayout((l) => household.forEach((h) => (l.assignments[h.id] = { tableId: a.tableId, pinned: true })))}>
            Seat their household at the same table
          </button>
        )}
        <p className="muted">Tip: with a guest selected, tap any table or chair on the plan to seat them.</p>
      </Section>
      <RulesEditor g={g} />
      <div className="btn-row pad">
        <button
          className="danger-text"
          onClick={() => {
            if (!confirm(`Remove ${g.name} from the guest list?`)) return
            mutate((d) => {
              d.guests = d.guests.filter((x) => x.id !== g.id)
              for (const l of d.layouts) delete l.assignments[g.id]
            })
            setUi({ selection: [] })
          }}
        >
          Remove guest
        </button>
      </div>
    </div>
  )
}

function SeatingSummary() {
  const layout = useActiveLayout()
  const guests = usePlan((s) => s.data.guests)
  const setUi = useUi((s) => s.set)
  const seating = useMemo(() => seatingForLayout(layout, guests), [layout, guests])
  const rules = usePlan((s) => s.data.rules)
  const issues = [...seatingIssues(layout, guests, seating, tableLabel), ...checkRules(layout, guests, rules).map((r) => ({ message: r.message, guestId: r.rule.guestIds[0] }))]
  const seated = Object.keys(layout.assignments).length
  const coming = guests.filter((g) => g.rsvp !== 'declined').length
  const seats = layout.tables.reduce((a, t) => a + t.seats, 0)
  const flags = guests.reduce<Record<string, number>>((acc, g) => {
    for (const f of guestFlags(g)) acc[f] = (acc[f] ?? 0) + 1
    return acc
  }, {})
  return (
    <div className="panel-scroll">
      <Section title="Progress">
        <div className="progress" aria-label={`${seated} of ${coming} seated`}>
          <div style={{ width: `${coming ? Math.min(100, (seated / coming) * 100) : 0}%` }} />
        </div>
        <dl className="stats">
          <dt>Seated</dt>
          <dd>
            {seated} / {coming}
          </dd>
          <dt>Seats available</dt>
          <dd className={coming > seats ? 'err' : ''}>{seats}</dd>
          {Object.entries(flags).map(([k, n]) => (
            <FragmentStat key={k} label={FLAG_LABELS[k]} n={n} />
          ))}
        </dl>
      </Section>
      <Section title={`Check-ups (${issues.length})`}>
        {issues.length === 0 ? (
          <p className="muted">No problems found.</p>
        ) : (
          <ul className="issues">
            {issues.map((i, k) => (
              <li key={k}>
                <button className="link" onClick={() => setUi({ selection: i.guestId ? [i.guestId] : [] })}>
                  {i.message}
                </button>
              </li>
            ))}
          </ul>
        )}
      </Section>
      <RulesList />
      <Section title="How to seat people">
        <ul className="tips">
          <li>Drag a name from the list onto a table (any free chair) or onto a specific chair.</li>
          <li>On a tablet: tap a name, then tap the table.</li>
          <li>Drag a name on the plan to another chair to move or swap; drop it on empty floor to unseat.</li>
        </ul>
      </Section>
    </div>
  )
}

function FragmentStat({ label, n }: { label: string; n: number }) {
  return (
    <>
      <dt>{label}</dt>
      <dd>{n}</dd>
    </>
  )
}
