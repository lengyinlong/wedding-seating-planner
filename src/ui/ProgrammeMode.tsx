import { useMemo, useState, type KeyboardEvent } from 'react'
import { FIXTURE_BY_KIND } from '../model/catalog'
import { newId } from '../model/factory'
import { normaliseName } from '../model/guests'
import { AV_LABELS, formatDuration, formatTime, hasAv, newItem, parseTime, people, programmeEnd, programmeFromTemplate, similarPeople, TEMPLATE_OPTIONS, timeline, type TimedItem } from '../model/programme'
import type { AvCues, Programme, ProgrammeItem } from '../model/types'
import { printGuestProgramme, printRunSheet } from '../io/programmePrint'
import { toast, usePlan, useUi } from '../store/store'
import { Check, Modal, Section, Select, TextInput } from './controls'

/* ------------------------------ Mode root ------------------------------ */

export function ProgrammeMode() {
  const programmes = usePlan((s) => s.data.programmes)
  const [activeId, setActiveId] = useState<string | null>(null)
  const active = programmes.find((p) => p.id === activeId) ?? programmes[0]
  return (
    <div className="workspace programme-ws">
      <aside className="left" aria-label="Events">
        <EventList activeId={active?.id} onPick={setActiveId} />
      </aside>
      <main className="center prog-main">{active ? <ProgrammeEditor p={active} /> : <EmptyProgramme onCreated={setActiveId} />}</main>
      <aside className="right" aria-label="People and printouts">
        <PeoplePanel />
      </aside>
    </div>
  )
}

function useFixtureResolver() {
  const layouts = usePlan((s) => s.data.layouts)
  return (layoutId: string | undefined) => (kind: string) => {
    const l = layouts.find((x) => x.id === layoutId)
    const f = l?.fixtures.find((x) => x.kind === kind || x.kind.startsWith(kind))
    return f?.id
  }
}

function TemplatePicker({ onCreated, compact }: { onCreated: (id: string) => void; compact?: boolean }) {
  const { layouts, programmes } = usePlan((s) => s.data)
  const mutate = usePlan((s) => s.mutate)
  const resolve = useFixtureResolver()
  const create = (tpl: string) => {
    // Link to the layout whose name/style fits best.
    const wantTheatre = tpl === 'ceremony'
    const layout = layouts.find((l) => (wantTheatre ? l.style === 'theatre' : l.style === 'banquet')) ?? layouts[0]
    const label = TEMPLATE_OPTIONS.find((t) => t.id === tpl)?.label ?? 'Programme'
    const name = tpl === 'blank' ? layout?.name ?? 'Programme' : label
    const date = programmes.find((p) => p.date)?.date
    const p = tpl === 'blank' ? { id: newId(), name, layoutId: layout?.id, startTime: '18:00', items: [newItem('First item', 15)] } : programmeFromTemplate(tpl, name, layout?.id, resolve(layout?.id))
    if (date) p.date = date
    mutate((d) => void d.programmes.push(p))
    onCreated(p.id)
  }
  return (
    <div className={compact ? 'btn-row' : 'template-grid'}>
      {TEMPLATE_OPTIONS.map((t) => (
        <button key={t.id} onClick={() => create(t.id)}>
          {t.label}
        </button>
      ))}
      <button onClick={() => create('blank')}>Blank</button>
    </div>
  )
}

function EmptyProgramme({ onCreated }: { onCreated: (id: string) => void }) {
  return (
    <div className="coming-soon">
      <h2>Order of service</h2>
      <p>Plan the running order for each part of the day — times, who's responsible, where it happens and the music/AV cues. Start from a typical running order and edit it:</p>
      <TemplatePicker onCreated={onCreated} />
    </div>
  )
}

function EventList({ activeId, onPick }: { activeId?: string; onPick: (id: string) => void }) {
  const programmes = usePlan((s) => s.data.programmes)
  const [adding, setAdding] = useState(false)
  return (
    <div className="panel-scroll">
      <Section title="Events">
        <ul className="event-list">
          {programmes.map((p) => {
            const t = timeline(p)
            return (
              <li key={p.id}>
                <button className={p.id === activeId ? 'active' : ''} onClick={() => onPick(p.id)}>
                  <b>{p.name}</b>
                  <small>
                    {t.length ? `${formatTime(t[0].start)}–${formatTime(programmeEnd(p))}` : p.startTime} · {p.items.length} items
                  </small>
                </button>
              </li>
            )
          })}
        </ul>
        {adding ? (
          <>
            <p className="muted">Start from:</p>
            <TemplatePicker
              compact
              onCreated={(id) => {
                setAdding(false)
                onPick(id)
              }}
            />
          </>
        ) : (
          programmes.length > 0 && <button onClick={() => setAdding(true)}>+ Add event</button>
        )}
      </Section>
      <Section title="Tips">
        <ul className="tips">
          <li>Times flow automatically: change a duration and everything after shifts.</li>
          <li>Pin a time (📌) for things that must start at a set time, like the march-in.</li>
          <li>People named here get their own highlighted sheet in Day-of.</li>
        </ul>
      </Section>
    </div>
  )
}

/* ------------------------------ Editor ------------------------------ */

function mutateProgramme(id: string, fn: (p: Programme) => void) {
  usePlan.getState().mutate((d) => {
    const p = d.programmes.find((x) => x.id === id)
    if (p) fn(p)
  })
}

function ProgrammeEditor({ p }: { p: Programme }) {
  const { layouts, programmes } = usePlan((s) => s.data)
  const items = useMemo(() => timeline(p), [p])
  const layout = layouts.find((l) => l.id === p.layoutId)
  const known = useMemo(() => people(programmes).map((x) => x.name), [programmes])
  const [open, setOpen] = useState<string | null>(null)

  return (
    <div className="prog-editor">
      <div className="prog-head">
        <TextInput label="Event" value={p.name} onChange={(s) => mutateProgramme(p.id, (x) => void (x.name = s || x.name))} />
        <label className="field">
          <span>Date</span>
          <input type="date" value={p.date ?? ''} onChange={(e) => mutateProgramme(p.id, (x) => void (x.date = e.target.value || undefined))} />
        </label>
        <TimeField label="Starts" value={p.startTime} onChange={(t) => mutateProgramme(p.id, (x) => void (x.startTime = t))} />
        <Select
          label="Happens in layout"
          value={p.layoutId ?? ''}
          options={[{ value: '', label: '— none —' }, ...layouts.map((l) => ({ value: l.id, label: l.name }))]}
          onChange={(v) => mutateProgramme(p.id, (x) => void (x.layoutId = v || undefined))}
        />
        <div className="prog-head-actions">
          <span className="muted">
            Ends {formatTime(programmeEnd(p))} · {formatDuration(programmeEnd(p) - (items[0]?.start ?? 0))}
          </span>
          <button
            className="link danger-text"
            onClick={() => {
              if (confirm(`Delete the “${p.name}” programme? (Undo can bring it back)`)) usePlan.getState().mutate((d) => void (d.programmes = d.programmes.filter((x) => x.id !== p.id)))
            }}
          >
            Delete event
          </button>
        </div>
      </div>

      <ol className="items" aria-label={`${p.name} running order`}>
        {items.map((it, idx) => (
          <ItemRow key={it.id} p={p} it={it} idx={idx} count={items.length} layoutFixtures={layout?.fixtures ?? []} known={known} open={open === it.id} onToggle={() => setOpen(open === it.id ? null : it.id)} />
        ))}
      </ol>
      <div className="btn-row pad">
        <button
          className="primary"
          onClick={() => {
            const it = newItem()
            mutateProgramme(p.id, (x) => void x.items.push(it))
            setOpen(it.id)
          }}
        >
          + Add item
        </button>
      </div>
    </div>
  )
}

function TimeField({ label, value, onChange, placeholder }: { label: string; value: string; onChange: (v: string) => void; placeholder?: string }) {
  const [text, setText] = useState(value)
  const [err, setErr] = useState(false)
  const [prev, setPrev] = useState(value)
  if (prev !== value) {
    setPrev(value)
    setText(value)
  }
  const commit = () => {
    if (!text.trim()) {
      setErr(false)
      if (value) onChange('')
      return
    }
    const m = parseTime(text)
    if (m == null) return setErr(true)
    setErr(false)
    const t = formatTime(m)
    setText(t)
    if (t !== value) onChange(t)
  }
  return (
    <label className="field time-field">
      <span>{label}</span>
      <input value={text} placeholder={placeholder ?? '19:30'} className={err ? 'invalid' : ''} aria-invalid={err} inputMode="numeric" onChange={(e) => setText(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === 'Enter' && (e.currentTarget as HTMLInputElement).blur()} />
    </label>
  )
}

function ItemRow({ p, it, idx, count, layoutFixtures, known, open, onToggle }: { p: Programme; it: TimedItem; idx: number; count: number; layoutFixtures: { id: string; kind: string; label: string; offPlan?: string }[]; known: string[]; open: boolean; onToggle: () => void }) {
  const set = (patch: Partial<ProgrammeItem>) => mutateProgramme(p.id, (x) => void Object.assign(x.items.find((i) => i.id === it.id)!, patch))
  const move = (dir: -1 | 1) =>
    mutateProgramme(p.id, (x) => {
      const i = x.items.findIndex((i) => i.id === it.id)
      const j = i + dir
      if (j < 0 || j >= x.items.length) return
      ;[x.items[i], x.items[j]] = [x.items[j], x.items[i]]
    })
  const loc = layoutFixtures.find((f) => f.id === it.locationFixtureId)
  return (
    <li className={`item-row ${open ? 'open' : ''} ${it.overlap ? 'overlap' : ''}`}>
      {it.gapBefore > 0 && <div className="gap-note">{formatDuration(it.gapBefore)} break</div>}
      <div className="item-main">
        <div className="item-time">
          <b>{formatTime(it.start)}</b>
          <button className={`pin ${it.fixedTime ? 'on' : ''}`} title={it.fixedTime ? `Pinned at ${it.fixedTime} — click to let it flow` : 'Pin to this time'} aria-pressed={!!it.fixedTime} onClick={() => set({ fixedTime: it.fixedTime ? undefined : formatTime(it.start) })}>
            📌
          </button>
        </div>
        <input className="item-title" aria-label="Item" value={it.title} onChange={(e) => set({ title: e.target.value })} />
        <label className="dur">
          <input type="number" min={0} max={600} step={5} value={it.durationMin} aria-label="Duration in minutes" onChange={(e) => set({ durationMin: Math.max(0, Number(e.target.value) || 0) })} />
          <span>min</span>
        </label>
        <OwnersInput owners={it.owners} known={known} onChange={(owners) => set({ owners })} />
        <span className="item-where" title="Where">
          {loc ? loc.label || FIXTURE_BY_KIND[loc.kind]?.label : it.locationText || ''}
        </span>
        <span className="item-flags">
          {hasAv(it.av) && <span className="badge" title="Has AV cues">AV</span>}
          {!it.guestFacing && <span className="badge" title="Hidden from the guest programme">crew only</span>}
        </span>
        <span className="item-actions">
          <button className="icon small" aria-label="Move up" disabled={idx === 0} onClick={() => move(-1)}>
            ▲
          </button>
          <button className="icon small" aria-label="Move down" disabled={idx === count - 1} onClick={() => move(1)}>
            ▼
          </button>
          <button className="icon small" aria-label={open ? 'Hide details' : 'Show details'} aria-expanded={open} onClick={onToggle}>
            {open ? '▴' : '⋯'}
          </button>
        </span>
      </div>
      {it.overlap && <div className="warn small-note">Starts before the previous item ends — check the pinned time.</div>}
      {open && (
        <div className="item-details">
          <div className="grid3">
            <TimeField label="Pinned start (blank = follows previous)" value={it.fixedTime ?? ''} placeholder="flows" onChange={(t) => set({ fixedTime: t || undefined })} />
            <Select
              label="Where"
              value={it.locationFixtureId ?? ''}
              options={[{ value: '', label: '— not on the plan —' }, ...layoutFixtures.map((f) => ({ value: f.id, label: `${f.label || FIXTURE_BY_KIND[f.kind]?.label}${f.offPlan ? ` (${f.offPlan})` : ''}` }))]}
              onChange={(v) => set({ locationFixtureId: v || undefined })}
            />
            <TextInput label="…or describe the place" value={it.locationText ?? ''} placeholder="e.g. Hotel lobby" onChange={(s) => set({ locationText: s || undefined })} />
          </div>
          <h4>AV & music cues</h4>
          <div className="grid3">
            {(Object.keys(AV_LABELS) as (keyof AvCues)[]).map((k) => (
              <TextInput key={k} label={AV_LABELS[k]} value={it.av[k] ?? ''} onChange={(s) => set({ av: { ...it.av, [k]: s || undefined } })} />
            ))}
          </div>
          <label className="field">
            <span>Notes for the crew</span>
            <textarea rows={2} defaultValue={it.notes} key={it.id} onBlur={(e) => e.target.value !== it.notes && set({ notes: e.target.value })} />
          </label>
          <div className="grid3">
            <Check label="Show on the guest programme" checked={it.guestFacing} onChange={(b) => set({ guestFacing: b })} />
            {it.guestFacing && <TextInput label="Wording for guests (optional)" value={it.guestText ?? ''} placeholder={it.title} onChange={(s) => set({ guestText: s || undefined })} />}
          </div>
          <div className="btn-row">
            <button
              onClick={() =>
                mutateProgramme(p.id, (x) => {
                  const i = x.items.findIndex((i) => i.id === it.id)
                  x.items.splice(i + 1, 0, { ...structuredClone(x.items[i]), id: newId(), fixedTime: undefined })
                })
              }
            >
              Duplicate
            </button>
            <button className="danger-text" onClick={() => mutateProgramme(p.id, (x) => void (x.items = x.items.filter((i) => i.id !== it.id)))}>
              Delete item
            </button>
          </div>
        </div>
      )}
    </li>
  )
}

/** Chips for people responsible; suggests names already used so spellings stay consistent. */
function OwnersInput({ owners, known, onChange }: { owners: string[]; known: string[]; onChange: (o: string[]) => void }) {
  const [text, setText] = useState('')
  const listId = 'people-list'
  const add = (raw: string) => {
    const name = raw.trim().replace(/,$/, '').trim()
    if (!name) return
    // Reuse the existing spelling if it's the same person typed differently.
    const canonical = known.find((k) => normaliseName(k) === normaliseName(name)) ?? name
    if (!owners.some((o) => normaliseName(o) === normaliseName(canonical))) onChange([...owners, canonical])
    setText('')
  }
  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault()
      add(text)
    } else if (e.key === 'Backspace' && !text && owners.length) onChange(owners.slice(0, -1))
  }
  return (
    <span className="owners" title="Who's responsible">
      {owners.map((o) => (
        <span key={o} className="chip on small">
          {o}
          <button className="x" aria-label={`Remove ${o}`} onClick={() => onChange(owners.filter((x) => x !== o))}>
            ×
          </button>
        </span>
      ))}
      <input list={listId} value={text} placeholder={owners.length ? '' : 'Who?'} aria-label="Add person responsible" onChange={(e) => setText(e.target.value)} onKeyDown={onKey} onBlur={() => add(text)} />
      <datalist id={listId}>
        {known.map((k) => (
          <option key={k} value={k} />
        ))}
      </datalist>
    </span>
  )
}

/* ------------------------------ People & printouts ------------------------------ */

function PeoplePanel() {
  const data = usePlan((s) => s.data)
  const mutate = usePlan((s) => s.mutate)
  const setUi = useUi((s) => s.set)
  const list = people(data.programmes)
  const similar = similarPeople(list)
  const [guestOpen, setGuestOpen] = useState(false)

  const rename = (fromKeys: string[], to: string) =>
    mutate((d) => {
      for (const p of d.programmes)
        for (const it of p.items) {
          const mapped = it.owners.map((o) => (fromKeys.includes(normaliseName(o)) ? to : o))
          it.owners = mapped.filter((o, i) => mapped.findIndex((x) => normaliseName(x) === normaliseName(o)) === i)
        }
    })

  return (
    <div className="panel-scroll">
      <Section title={`People (${list.length})`}>
        {list.length === 0 ? (
          <p className="muted">Add who's responsible for each item (MC, AV crew, photographer…). Each person can get their own highlighted run sheet.</p>
        ) : (
          <ul className="people">
            {list.map((x) => (
              <li key={x.key}>
                <span>
                  {x.name}
                  {x.variants.length > 1 && (
                    <button className="link" title={`Also written: ${x.variants.slice(1).join(', ')}`} onClick={() => rename([x.key], x.name)}>
                      {' '}
                      (tidy {x.variants.length} spellings)
                    </button>
                  )}
                </span>
                <small>{x.items} items</small>
              </li>
            ))}
          </ul>
        )}
        {similar.map(([a, b]) => (
          <p key={a.key + b.key} className="warn">
            “{a.name}” and “{b.name}” look like the same person.{' '}
            <button className="link" onClick={() => rename([a.key, b.key], a.items >= b.items ? a.name : b.name)}>
              Merge
            </button>
          </p>
        ))}
      </Section>
      <Section title="Print & share">
        <div className="btn-col">
          <button disabled={!data.programmes.length} onClick={() => printRunSheet(data, data.programmes)}>
            Print full run sheet
          </button>
          <button disabled={!data.programmes.length} onClick={() => setGuestOpen(true)}>
            Guest programme…
          </button>
          <button className="primary" disabled={!list.length} onClick={() => setUi({ mode: 'dayof' })}>
            Send sheets to the crew →
          </button>
        </div>
      </Section>
      {guestOpen && <GuestProgrammeDialog onClose={() => setGuestOpen(false)} />}
    </div>
  )
}

function GuestProgrammeDialog({ onClose }: { onClose: () => void }) {
  const data = usePlan((s) => s.data)
  const [showTimes, setShowTimes] = useState(true)
  const [chosen, setChosen] = useState<string[]>(data.programmes.map((p) => p.id))
  const firstDate = data.programmes.find((p) => p.date)?.date
  const [subtitle, setSubtitle] = useState(firstDate ? new Date(firstDate + 'T00:00').toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) : '')
  return (
    <Modal
      title="Guest programme"
      onClose={onClose}
      footer={
        <>
          <button onClick={onClose}>Cancel</button>
          <button
            className="primary"
            disabled={!chosen.length}
            onClick={() => {
              printGuestProgramme(
                data,
                data.programmes.filter((p) => chosen.includes(p.id)),
                { showTimes, subtitle },
              )
              toast('Opening print… choose “Save as PDF” to keep a copy.')
              onClose()
            }}
          >
            Print / Save as PDF
          </button>
        </>
      }
    >
      <p className="muted">A pretty A5 programme for guests. Only items ticked “Show on the guest programme” appear — no crew names, cues or notes.</p>
      {data.programmes.map((p) => (
        <Check key={p.id} label={p.name} checked={chosen.includes(p.id)} onChange={(b) => setChosen(b ? [...chosen, p.id] : chosen.filter((x) => x !== p.id))} />
      ))}
      <Check label="Show times" checked={showTimes} onChange={setShowTimes} />
      <TextInput label="Line under your names" value={subtitle} placeholder="e.g. Saturday, 14 March 2027 · The Grand Ballroom" onChange={setSubtitle} />
    </Modal>
  )
}
