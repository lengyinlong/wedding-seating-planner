import JSZip from 'jszip'
import { useEffect, useMemo, useState } from 'react'
import { create } from 'zustand'
import { buildSheetHtml, sheetData, sheetFileName } from '../io/dayof'
import { renderLayoutPng } from '../io/exports'
import { download } from '../io/files'
import { tableLabel } from '../model/labels'
import { seatLabel } from '../model/presets'
import { formatTime, nowMinutes, nowNext, people, timeline } from '../model/programme'
import { normaliseName } from '../model/guests'
import type { WeddingData } from '../model/types'
import { toast, usePlan, useUi } from '../store/store'
import { Check, Section } from './controls'

/* Options live in a store so they survive the brief mode switch while floor plans render. */
interface CrewOpts {
  selected: string[] | null
  reception: boolean
  fullSheet: boolean
  maps: boolean
  onlyMine: boolean
  dietary: boolean
  set: (p: Partial<CrewOpts>) => void
}
const useCrew = create<CrewOpts>()((set) => ({ selected: null, reception: true, fullSheet: true, maps: true, onlyMine: false, dietary: false, set: (p) => set(p) }))

/** Fingerprint of everything a sheet shows, to warn when sheets are out of date. */
export function sheetsHash(d: WeddingData): string {
  const s = JSON.stringify([d.programmes, d.guests.map((g) => [g.id, g.name, g.rsvp, g.householdLabel]), d.layouts.map((l) => [l.name, l.tables.map((t) => [t.id, t.number, t.name]), l.assignments])])
  let h = 5381
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0
  return (h >>> 0).toString(36)
}

async function toJpeg(url: string, quality = 0.82): Promise<string> {
  const img = new Image()
  img.src = url
  await img.decode()
  const c = document.createElement('canvas')
  c.width = img.width
  c.height = img.height
  const ctx = c.getContext('2d')!
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, c.width, c.height)
  ctx.drawImage(img, 0, 0)
  return c.toDataURL('image/jpeg', quality)
}

interface SheetFile {
  name: string
  html: string
}

async function buildSheets(data: WeddingData, o: CrewOpts, keys: string[]): Promise<SheetFile[]> {
  const ui = useUi.getState()
  let maps: { name: string; img: string }[] | undefined
  if (o.maps) {
    ui.set({ busy: 'Drawing floor plans…' })
    try {
      maps = []
      for (const l of data.layouts.filter((l) => l.tables.length)) {
        const r = await renderLayoutPng(data, l, { mode: 'seating', maxPx: 2200 })
        maps.push({ name: l.name, img: await toJpeg(r.url) })
      }
    } finally {
      ui.set({ busy: null, mode: 'dayof' })
    }
  }
  const files: SheetFile[] = []
  const list = people(data.programmes)
  for (const k of keys) {
    const person = list.find((p) => p.key === k)
    if (!person) continue
    files.push({ name: sheetFileName(data.name, person.name), html: buildSheetHtml(sheetData(data, { personKey: k, personName: person.name, onlyMine: o.onlyMine, maps })) })
  }
  if (o.reception) files.push({ name: sheetFileName(data.name, 'reception-desk'), html: buildSheetHtml(sheetData(data, { guestLookup: true, includeDietary: o.dietary, maps })) })
  if (o.fullSheet) files.push({ name: sheetFileName(data.name, 'full-run-sheet'), html: buildSheetHtml(sheetData(data, { maps })) })
  return files
}

function markSent() {
  usePlan.getState().mutate((d) => void (d.crewSheets = { at: new Date().toISOString(), hash: sheetsHash(d) }))
}

/* ------------------------------ Mode ------------------------------ */

export function DayOfMode() {
  return (
    <div className="dayof">
      <div className="dayof-col">
        <LiveNow />
        <GuestFinder />
      </div>
      <div className="dayof-col">
        <SendToCrew />
      </div>
    </div>
  )
}

function useClock(ms = 30_000) {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), ms)
    return () => clearInterval(t)
  }, [ms])
  return now
}

export function LiveNow() {
  const programmes = usePlan((s) => s.data.programmes)
  const now = useClock()
  const rows = programmes.map((p) => {
    const items = timeline(p)
    return { p, ...nowNext(items, nowMinutes(p, now)), items }
  })
  const today = rows.filter((r) => r.now || r.next)
  return (
    <Section title="Happening now">
      {!programmes.length ? (
        <p className="muted">Add an order of service in Programme mode to see what's on now and next.</p>
      ) : today.length ? (
        today.map(({ p, now: n, next }) => (
          <div key={p.id} className="live-card">
            <small>{p.name}</small>
            {n && (
              <div>
                <b className="now-tag">NOW</b> {formatTime(n.start)} {n.title}
                {n.owners.length > 0 && <span className="muted"> — {n.owners.join(', ')}</span>}
              </div>
            )}
            {next && (
              <div>
                <b className="next-tag">NEXT</b> {formatTime(next.start)} {next.title}
              </div>
            )}
          </div>
        ))
      ) : (
        <p className="muted">{programmes.some((p) => p.date) ? 'Nothing scheduled right now.' : 'Set the date on each event (Programme mode) and this shows what’s on now and next, live, on the day.'}</p>
      )}
    </Section>
  )
}

function GuestFinder() {
  const { guests, layouts } = usePlan((s) => s.data)
  const [q, setQ] = useState('')
  const results = useMemo(() => {
    const n = normaliseName(q)
    if (!n) return []
    return guests.filter((g) => normaliseName(`${g.name} ${g.householdLabel ?? ''}`).includes(n)).slice(0, 30)
  }, [q, guests])
  return (
    <Section title="Find a guest's seat">
      <input className="big-search" type="search" value={q} placeholder="Type a name…" aria-label="Guest name" onChange={(e) => setQ(e.target.value)} />
      <ul className="finder">
        {q && !results.length && <li className="muted">No guest matches “{q}”.</li>}
        {results.map((g) => (
          <li key={g.id}>
            <b>{g.name}</b>
            {g.rsvp === 'declined' && <span className="badge rsvp-declined">declined</span>}
            {layouts.map((l) => {
              const a = l.assignments[g.id]
              const t = a && l.tables.find((x) => x.id === a.tableId)
              return t ? (
                <div key={l.id} className="seat-line">
                  {l.name}: <b>{tableLabel(t)}</b>
                  {a.seat != null && (t.shape === 'row' ? ` seat ${seatLabel(t, a.seat)}` : `, seat ${a.seat + 1}`)}
                </div>
              ) : null
            })}
            {(g.dietary || g.allergies) && <div className="muted">{[g.dietary, g.allergies && `allergy: ${g.allergies}`].filter(Boolean).join(', ')}</div>}
          </li>
        ))}
      </ul>
    </Section>
  )
}

function SendToCrew() {
  const data = usePlan((s) => s.data)
  const setUi = useUi((s) => s.set)
  const o = useCrew()
  const list = people(data.programmes)
  const selected = o.selected ?? list.map((p) => p.key)
  const stale = data.crewSheets && data.crewSheets.hash !== sheetsHash(data)
  const count = selected.filter((k) => list.some((p) => p.key === k)).length + (o.reception ? 1 : 0) + (o.fullSheet ? 1 : 0)
  const nav = navigator as Navigator & { canShare?: (d: { files: File[] }) => boolean }
  const canShareFiles = typeof nav.canShare === 'function' && nav.canShare({ files: [new File(['x'], 'x.html', { type: 'text/html' })] })

  const run = async (how: 'download' | 'share') => {
    const opts = useCrew.getState()
    try {
      const files = await buildSheets(usePlan.getState().data, opts, selected)
      if (!files.length) return
      if (how === 'share') {
        const fs = files.map((f) => new File([f.html], f.name, { type: 'text/html' }))
        await navigator.share({ files: fs, title: `${data.name} — day-of sheets` })
      } else if (files.length === 1) {
        download(new Blob([files[0].html], { type: 'text/html' }), files[0].name)
      } else {
        const zip = new JSZip()
        for (const f of files) zip.file(f.name, f.html)
        download(await zip.generateAsync({ type: 'blob' }), sheetFileName(data.name, 'day-of-sheets').replace(/\.html$/, '.zip'))
      }
      markSent()
      toast(how === 'share' ? 'Shared!' : `Downloaded ${files.length} sheet${files.length > 1 ? 's' : ''}. Send each person their file (WhatsApp, email…).`)
    } catch (e) {
      if ((e as DOMException).name !== 'AbortError') toast('Could not make the sheets: ' + (e as Error).message, 'error')
    }
  }

  return (
    <Section title="Send sheets to the crew">
      <p className="muted">
        Each person gets one small file that opens on their phone with no internet or app — their parts are starred, and on the day it shows what's on <b>now</b> and <b>next</b>. If plans change, send fresh copies.
      </p>
      {stale && (
        <p className="warn" role="status">
          ⚠ Things have changed since you sent sheets on {new Date(data.crewSheets!.at).toLocaleString()}. Send fresh copies.
        </p>
      )}
      <h4>People in your programme</h4>
      {list.length === 0 ? (
        <p className="muted">
          No one yet — add who's responsible for each item in{' '}
          <button className="link" onClick={() => setUi({ mode: 'programme' })}>
            Programme
          </button>
          .
        </p>
      ) : (
        <div className="crew-list">
          {list.map((p) => (
            <Check key={p.key} label={`${p.name} (${p.items})`} checked={selected.includes(p.key)} onChange={(b) => o.set({ selected: b ? [...selected, p.key] : selected.filter((k) => k !== p.key) })} />
          ))}
        </div>
      )}
      <h4>Also make</h4>
      <Check label="Reception desk sheet — guest search with tables & seats" checked={o.reception} onChange={(b) => o.set({ reception: b })} />
      {o.reception && (
        <div className="indent">
          <Check label="Include dietary needs & allergies (only if the desk needs them)" checked={o.dietary} onChange={(b) => o.set({ dietary: b })} />
        </div>
      )}
      <Check label="Full run sheet for the coordinator" checked={o.fullSheet} onChange={(b) => o.set({ fullSheet: b })} />
      <h4>Options</h4>
      <Check label="Include floor plans with names" checked={o.maps} onChange={(b) => o.set({ maps: b })} />
      <Check label="Each person sees only their own items" checked={o.onlyMine} onChange={(b) => o.set({ onlyMine: b })} />
      <div className="btn-row">
        <button className="primary" disabled={!count} onClick={() => run('download')}>
          Download {count} sheet{count === 1 ? '' : 's'}
        </button>
        {canShareFiles && (
          <button disabled={!count} onClick={() => run('share')}>
            Share…
          </button>
        )}
      </div>
      <p className="muted small-note">Tip: open a sheet and use your browser's Print → Save as PDF if someone prefers paper.</p>
    </Section>
  )
}
