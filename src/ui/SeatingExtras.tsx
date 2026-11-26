import { useEffect, useId, useState } from 'react'
import { useDialog } from '../canvas/tools'
import { FIXTURE_BY_KIND } from '../model/catalog'
import { newId } from '../model/factory'
import type { Guest, SeatingRule } from '../model/types'
import { mutateLayout, undo, useActiveLayout, usePlan, useUi } from '../store/store'
import { Section } from './controls'

/** "Auto-seat…" button and the "Auto-seated N guests — Undo" bar shown after applying it. */
export function AutoSeatBar() {
  const open = useDialog((s) => s.open)
  const last = useUi((s) => s.lastAutoSeat)
  const setUi = useUi((s) => s.set)
  const layout = useActiveLayout()
  const seated = Object.keys(layout.assignments).length
  useEffect(() => {
    if (!last) return
    const t = setTimeout(() => setUi({ lastAutoSeat: null }), 20_000)
    return () => clearTimeout(t)
  }, [last, setUi])
  return (
    <div className="autoseat-bar">
      {last ? (
        <div className="undo-bar" role="status">
          <span>
            Auto-seated <b>{last.count}</b> guests. Move anyone you like.
          </span>
          <button
            onClick={() => {
              undo()
              setUi({ lastAutoSeat: null })
            }}
          >
            Undo
          </button>
          <button className="link" onClick={() => setUi({ lastAutoSeat: null })}>
            Keep
          </button>
        </div>
      ) : (
        <div className="btn-row">
          <button className="primary" onClick={() => open({ kind: 'autoseat' })} disabled={!layout.tables.some((t) => t.seats > 0)} title="Fill empty seats by household, group and your rules">
            ✨ Auto-seat…
          </button>
          {seated > 0 && (
            <button
              className="link"
              onClick={() => {
                if (!confirm(`Unseat all ${seated} guests on “${layout.name}”? (Undo can bring them back)`)) return
                mutateLayout((l) => void (l.assignments = {}))
              }}
            >
              Clear seats
            </button>
          )}
        </div>
      )}
    </div>
  )
}

const NEAR_KINDS = ['stage', 'toilet', 'door', 'fire-exit', 'dance-floor', 'bar', 'buffet', 'kids', 'speaker', 'screen']

/** Per-guest rules: keep together with / keep apart from / seat near. */
export function RulesEditor({ g }: { g: Guest }) {
  const { guests, rules } = usePlan((s) => s.data)
  const mutate = usePlan((s) => s.mutate)
  const listId = useId()
  const [who, setWho] = useState('')
  const mine = rules.filter((r) => r.guestIds.includes(g.id))
  const nameOf = (id: string) => guests.find((x) => x.id === id)?.name ?? '?'
  const other = guests.find((x) => x.id !== g.id && x.name.toLowerCase() === who.trim().toLowerCase())

  const addPair = (kind: 'together' | 'apart') => {
    if (!other) return
    mutate((d) => {
      // Extend an existing "together" group that already holds either guest, otherwise make a new rule.
      const ex = kind === 'together' ? d.rules.find((r) => r.kind === 'together' && (r.guestIds.includes(g.id) || r.guestIds.includes(other.id))) : undefined
      if (ex) ex.guestIds = [...new Set([...ex.guestIds, g.id, other.id])]
      else d.rules.push({ id: newId(), kind, guestIds: [g.id, other.id] })
    })
    setWho('')
  }
  const near = mine.find((r): r is Extract<SeatingRule, { kind: 'near' }> => r.kind === 'near')

  return (
    <Section title="Seating wishes">
      <label className="field">
        <span>Another guest</span>
        <input list={listId} value={who} placeholder="Type a name…" onChange={(e) => setWho(e.target.value)} />
        <datalist id={listId}>
          {guests
            .filter((x) => x.id !== g.id)
            .map((x) => (
              <option key={x.id} value={x.name} />
            ))}
        </datalist>
      </label>
      <div className="btn-row">
        <button disabled={!other} onClick={() => addPair('together')}>
          Keep together
        </button>
        <button disabled={!other} onClick={() => addPair('apart')}>
          Keep apart
        </button>
      </div>
      <label className="field">
        <span>Seat near</span>
        <select
          value={near?.fixtureKind ?? ''}
          onChange={(e) =>
            mutate((d) => {
              d.rules = d.rules.filter((r) => !(r.kind === 'near' && r.guestIds.length === 1 && r.guestIds[0] === g.id))
              if (e.target.value) d.rules.push({ id: newId(), kind: 'near', guestIds: [g.id], fixtureKind: e.target.value })
            })
          }
        >
          <option value="">— anywhere —</option>
          {NEAR_KINDS.map((k) => (
            <option key={k} value={k}>
              {FIXTURE_BY_KIND[k]?.label ?? k}
            </option>
          ))}
        </select>
      </label>
      {mine.filter((r) => r.kind !== 'near').length > 0 && (
        <ul className="rules">
          {mine
            .filter((r) => r.kind !== 'near')
            .map((r) => (
              <li key={r.id}>
                <span>
                  {r.kind === 'together' ? 'Together with ' : 'Apart from '}
                  {r.guestIds
                    .filter((id) => id !== g.id)
                    .map(nameOf)
                    .join(', ')}
                </span>
                <button className="icon small" aria-label="Remove rule" onClick={() => mutate((d) => void (d.rules = d.rules.filter((x) => x.id !== r.id)))}>
                  ✕
                </button>
              </li>
            ))}
        </ul>
      )}
    </Section>
  )
}

/** All rules in the plan, for review in the seating summary. */
export function RulesList() {
  const { guests, rules } = usePlan((s) => s.data)
  const mutate = usePlan((s) => s.mutate)
  const setUi = useUi((s) => s.set)
  const nameOf = (id: string) => guests.find((x) => x.id === id)?.name ?? '?'
  if (!rules.length) return null
  return (
    <Section title={`Seating wishes (${rules.length})`} defaultOpen={false}>
      <ul className="rules">
        {rules.map((r) => (
          <li key={r.id}>
            <button className="link" onClick={() => setUi({ selection: [r.guestIds[0]] })}>
              {r.kind === 'together' && `Together: ${r.guestIds.map(nameOf).join(', ')}`}
              {r.kind === 'apart' && `Apart: ${r.guestIds.map(nameOf).join(' / ')}`}
              {r.kind === 'near' && `${r.guestIds.map(nameOf).join(', ')} near ${FIXTURE_BY_KIND[r.fixtureKind]?.label.toLowerCase() ?? r.fixtureKind}`}
            </button>
            <button className="icon small" aria-label="Remove rule" onClick={() => mutate((d) => void (d.rules = d.rules.filter((x) => x.id !== r.id)))}>
              ✕
            </button>
          </li>
        ))}
      </ul>
    </Section>
  )
}
