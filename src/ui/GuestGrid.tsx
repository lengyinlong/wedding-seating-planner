import { useMemo, useRef, useState } from 'react'
import { normaliseName, rowsToGuests, type GuestField } from '../model/guests'
import { tableLabel } from '../model/labels'
import { toast, usePlan, useUi } from '../store/store'
import { Modal } from './controls'
import { copyTemplateHeaders, downloadTemplateCsv, downloadTemplateXlsx } from '../io/guestTemplate'
import { kbd } from './shortcuts'

type Kind = 'text' | 'side' | 'rsvp' | 'yn' | 'num'
interface Col {
  field: GuestField
  label: string
  kind: Kind
  width: number
  extra?: boolean
  list?: string
  placeholder?: string
}

const COLS: Col[] = [
  { field: 'name', label: 'Full name *', kind: 'text', width: 200, placeholder: 'e.g. Aunty May Lim' },
  { field: 'household', label: 'Household / party', kind: 'text', width: 150, list: 'grid-households', placeholder: 'e.g. Lim family' },
  { field: 'side', label: 'Side', kind: 'side', width: 100 },
  { field: 'group', label: 'Group', kind: 'text', width: 140, list: 'grid-groups', placeholder: 'e.g. Family' },
  { field: 'rsvp', label: 'RSVP', kind: 'rsvp', width: 110 },
  { field: 'dietary', label: 'Dietary', kind: 'text', width: 130, list: 'grid-dietary' },
  { field: 'plusOnes', label: 'Plus-ones', kind: 'num', width: 80 },
  { field: 'allergies', label: 'Allergies', kind: 'text', width: 130, extra: true },
  { field: 'child', label: 'Child', kind: 'yn', width: 60, extra: true },
  { field: 'wheelchair', label: 'Wheelchair', kind: 'yn', width: 80, extra: true },
  { field: 'phone', label: 'Phone', kind: 'text', width: 120, extra: true },
  { field: 'table', label: 'Table', kind: 'text', width: 80, extra: true },
  { field: 'notes', label: 'Notes', kind: 'text', width: 180, extra: true },
]

const DIETARY = ['Vegetarian', 'Vegan', 'Halal', 'Kosher', 'Gluten-free', 'Dairy-free', 'No pork', 'No beef', 'Pescatarian', 'Kids meal']
const blankRow = () => COLS.map(() => '')
const START_ROWS = 8

/** Spreadsheet-style quick entry for guests: type, Tab/Enter to move, paste blocks from Excel. */
export function GuestGridDialog({ onClose }: { onClose: () => void }) {
  const data = usePlan((s) => s.data)
  const mutate = usePlan((s) => s.mutate)
  const layoutId = useUi((s) => s.layoutId)
  const [rows, setRows] = useState<string[][]>(() => Array.from({ length: START_ROWS }, blankRow))
  const [showExtra, setShowExtra] = useState(false)
  const tableRef = useRef<HTMLTableElement>(null)
  const cols = COLS.map((c, i) => ({ ...c, i })).filter((c) => showExtra || !c.extra)

  const existing = useMemo(() => new Set(data.guests.map((g) => normaliseName(g.name))), [data.guests])
  const groups = useMemo(() => [...new Set([...data.guests.map((g) => g.group), ...rows.map((r) => r[3])].filter(Boolean))].sort(), [data.guests, rows])
  const households = useMemo(() => [...new Set([...data.guests.map((g) => g.householdLabel ?? ''), ...rows.map((r) => r[1])].filter(Boolean))].sort(), [data.guests, rows])
  const filled = rows.filter((r) => r[0].trim())
  const dupes = filled.filter((r) => existing.has(normaliseName(r[0])))
  const toAdd = filled.filter((r) => !existing.has(normaliseName(r[0])))

  const setCell = (r: number, c: number, v: string) =>
    setRows((rs) => {
      const next = rs.map((row, i) => (i === r ? row.map((x, j) => (j === c ? v : x)) : row))
      // Always keep two empty rows at the bottom to type into.
      while (next.slice(-2).some((row) => row.some(Boolean))) next.push(blankRow())
      return next
    })

  const focusCell = (r: number, visibleCol: number) => {
    requestAnimationFrame(() => tableRef.current?.querySelector<HTMLElement>(`[data-cell="${r}-${visibleCol}"]`)?.focus())
  }

  const onPaste = (e: React.ClipboardEvent, r: number, vc: number) => {
    const text = e.clipboardData.getData('text/plain')
    if (!/[\t\n]/.test(text.trim())) return // single value: let the input handle it
    e.preventDefault()
    const block = text.replace(/\r/g, '').replace(/\n$/, '').split('\n').map((l) => l.split('\t'))
    setRows((rs) => {
      const next = rs.map((row) => [...row])
      block.forEach((line, dr) => {
        while (next.length <= r + dr) next.push(blankRow())
        line.forEach((val, dc) => {
          const col = cols[vc + dc]
          if (col) next[r + dr][col.i] = normaliseCell(col.kind, val.trim())
        })
      })
      while (next.slice(-2).some((row) => row.some(Boolean))) next.push(blankRow())
      return next
    })
    toast(`Pasted ${block.length} row${block.length === 1 ? '' : 's'}`)
  }

  const onKey = (e: React.KeyboardEvent, r: number, vc: number) => {
    if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) {
      e.preventDefault()
      focusCell(e.shiftKey ? Math.max(0, r - 1) : r + 1, vc)
    } else if (e.key === 'ArrowDown' && (e.target as HTMLElement).tagName === 'INPUT') {
      e.preventDefault()
      focusCell(r + 1, vc)
    } else if (e.key === 'ArrowUp' && (e.target as HTMLElement).tagName === 'INPUT') {
      e.preventDefault()
      focusCell(Math.max(0, r - 1), vc)
    } else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault()
      save()
    }
  }

  // Don't lose typing to a stray Esc or backdrop click.
  const close = () => {
    if (rows.some((r) => r.some(Boolean)) && !confirm('Discard the guests you typed?')) return
    onClose()
  }

  const save = () => {
    if (!toAdd.length) return
    const mapping = COLS.map((c) => c.field)
    const imported = rowsToGuests(toAdd, mapping)
    let seated = 0
    mutate((d) => {
      const l = d.layouts.find((x) => x.id === layoutId) ?? d.layouts[0]
      for (const p of imported) {
        d.guests.push(p.guest)
        const v = p.table?.toLowerCase()
        const t = v ? l?.tables.find((t) => String(t.number) === v || t.name?.toLowerCase() === v || tableLabel(t).toLowerCase() === v) : undefined
        if (t && l) {
          l.assignments[p.guest.id] = { tableId: t.id, pinned: true }
          seated++
        }
      }
    })
    toast(`Added ${imported.length} guest${imported.length === 1 ? '' : 's'}${dupes.length ? ` · skipped ${dupes.length} already on your list` : ''}${seated ? ` · seated ${seated}` : ''}.`)
    onClose()
  }

  return (
    <Modal
      title="Type in your guests"
      onClose={close}
      wide
      footer={
        <>
          <span className="muted grid-count" aria-live="polite">
            {toAdd.length} ready{dupes.length ? ` · ${dupes.length} already on your list (skipped)` : ''}
          </span>
          <button onClick={close}>Cancel</button>
          <button className="primary" disabled={!toAdd.length} onClick={save} title={kbd('mod+enter')}>
            Add {toAdd.length || ''} guest{toAdd.length === 1 ? '' : 's'}
          </button>
        </>
      }
    >
      <p className="muted">
        One guest per row — only the name is required. <b>Tab</b> moves right, <b>Enter</b> moves down. You can also paste several rows straight from Excel or Google Sheets.
      </p>
      <div className="btn-row">
        <button className={showExtra ? 'active' : ''} aria-pressed={showExtra} onClick={() => setShowExtra(!showExtra)}>
          {showExtra ? 'Fewer columns' : 'More columns (allergies, phone, table…)'}
        </button>
        <TemplateButtons />
      </div>
      <div className="guest-grid-wrap">
        <table className="guest-grid" ref={tableRef}>
          <thead>
            <tr>
              <th className="rownum" aria-label="Row" />
              {cols.map((c) => (
                <th key={c.field} style={{ minWidth: c.width }}>
                  {c.label}
                </th>
              ))}
              <th aria-label="Remove row" />
            </tr>
          </thead>
          <tbody>
            {rows.map((row, r) => {
              const dup = row[0].trim() && existing.has(normaliseName(row[0]))
              return (
                <tr key={r} className={dup ? 'dup' : ''}>
                  <td className="rownum">{r + 1}</td>
                  {cols.map((c, vc) => (
                    <td key={c.field}>
                      <Cell col={c} value={row[c.i]} dataCell={`${r}-${vc}`} label={`Row ${r + 1} ${c.label.replace(' *', '')}`} onChange={(v) => setCell(r, c.i, v)} onKeyDown={(e) => onKey(e, r, vc)} onPaste={(e) => onPaste(e, r, vc)} />
                    </td>
                  ))}
                  <td>
                    {row.some(Boolean) && (
                      <button className="icon small" aria-label={`Remove row ${r + 1}`} title="Remove row" onClick={() => setRows((rs) => (rs.length > 1 ? rs.filter((_, i) => i !== r) : [blankRow()]))}>
                        ✕
                      </button>
                    )}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      {dupes.length > 0 && <p className="warn">Rows highlighted are already on your guest list and will be skipped.</p>}
      <datalist id="grid-groups">
        {groups.map((g) => (
          <option key={g} value={g} />
        ))}
      </datalist>
      <datalist id="grid-households">
        {households.map((g) => (
          <option key={g} value={g} />
        ))}
      </datalist>
      <datalist id="grid-dietary">
        {DIETARY.map((g) => (
          <option key={g} value={g} />
        ))}
      </datalist>
    </Modal>
  )
}

function normaliseCell(kind: Kind, v: string) {
  if (kind === 'yn') return /^(y|yes|true|1|x|✓|✔)$/i.test(v) ? 'Y' : ''
  if (kind === 'side') return /both|mutual/i.test(v) ? 'Both' : /bride|her/i.test(v) ? 'Bride' : /groom|his/i.test(v) ? 'Groom' : ''
  if (kind === 'rsvp') return /^(y|yes|accept|attending|coming|confirmed)/i.test(v) ? 'Yes' : /^(n|no|decline|regret)/i.test(v) ? 'No' : v ? 'Pending' : ''
  return v
}

function Cell({ col, value, dataCell, label, onChange, onKeyDown, onPaste }: { col: Col; value: string; dataCell: string; label: string; onChange: (v: string) => void; onKeyDown: (e: React.KeyboardEvent) => void; onPaste: (e: React.ClipboardEvent) => void }) {
  const common = { 'data-cell': dataCell, 'aria-label': label, onKeyDown, onPaste }
  switch (col.kind) {
    case 'side':
      return (
        <select {...common} value={value} onChange={(e) => onChange(e.target.value)}>
          <option value="">—</option>
          <option>Bride</option>
          <option>Groom</option>
          <option>Both</option>
        </select>
      )
    case 'rsvp':
      return (
        <select {...common} value={value || 'Pending'} onChange={(e) => onChange(e.target.value)}>
          <option>Pending</option>
          <option value="Yes">Attending</option>
          <option value="No">Declined</option>
        </select>
      )
    case 'yn':
      return <input {...common} type="checkbox" checked={value === 'Y'} onChange={(e) => onChange(e.target.checked ? 'Y' : '')} />
    case 'num':
      return <input {...common} type="number" min={0} max={20} inputMode="numeric" value={value} onChange={(e) => onChange(e.target.value)} />
    default:
      return <input {...common} value={value} list={col.list} placeholder={col.placeholder} onChange={(e) => onChange(e.target.value)} />
  }
}

/** Download / copy template buttons, shared by the grid and the import dialog. */
export function TemplateButtons() {
  return (
    <>
      <button onClick={downloadTemplateXlsx} title="An Excel file with the right columns, examples and instructions">
        ⬇ Excel template
      </button>
      <button onClick={downloadTemplateCsv} title="Same columns as a CSV file (opens in Excel, Numbers, Google Sheets)">
        ⬇ CSV template
      </button>
      <button
        onClick={async () => toast((await copyTemplateHeaders()) ? 'Column headings copied — paste them into cell A1 of a new Google Sheet.' : "Couldn't copy — try the Excel template instead.", 'info')}
        title="Copy the column headings to paste into a new Google Sheet"
      >
        Copy headings for Google Sheets
      </button>
    </>
  )
}
