import * as XLSX from 'xlsx'
import { layoutBounds } from '../model/bounds'
import { tableLabel } from '../model/labels'
import { seatingForLayout } from '../model/seating'
import type { Guest, Layout, WeddingData } from '../model/types'
import { formatLength } from '../model/units'
import { stageRef, useView } from '../canvas/view'
import { EMPTY_FILTERS, useAssets, useUi } from '../store/store'
import { embedInPng } from './pngEmbed'
import { writeBundle } from './bundle'
import { download } from './files'
import { SIDE_LABELS, RSVP_LABELS } from '../ui/guestView'

const nextFrame = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))

/** Render the active layout (whole room, not just what's on screen) to a PNG data URL. */
export async function renderLayoutPng(data: WeddingData, layout: Layout, opts: { mode: 'design' | 'seating'; maxPx?: number }): Promise<{ url: string; widthMm: number; heightMm: number }> {
  const ui = useUi.getState()
  const prev = { mode: ui.mode, selection: ui.selection, layoutId: ui.layoutId, tool: ui.tool, showGrid: ui.showGrid, filters: ui.filters, search: ui.search }
  ui.set({ mode: opts.mode, selection: [], layoutId: layout.id, tool: null, showGrid: false, filters: EMPTY_FILTERS, search: '' })
  await nextFrame()
  let st = stageRef.current
  if (!st) throw new Error('Canvas not ready')
  // A freshly mounted canvas loads the floor-plan image asynchronously; wait for it.
  if (layout.background) for (let i = 0; i < 60 && !stageRef.current?.findOne('.bg'); i++) await nextFrame()
  st = stageRef.current!
  const v = useView.getState()
  const b = layoutBounds(layout, data.settings.chairDepth)
  const pad = 600
  const area = { x: (b.minX - pad) * v.scale + v.x, y: (b.minY - pad) * v.scale + v.y, width: (b.maxX - b.minX + pad * 2) * v.scale, height: (b.maxY - b.minY + pad * 2) * v.scale }
  const maxPx = opts.maxPx ?? 4000
  const pixelRatio = maxPx / Math.max(area.width, area.height)
  // Draw a white backdrop behind the export.
  const url = st.toDataURL({ ...area, pixelRatio, mimeType: 'image/png' })
  const withBg = await flatten(url)
  ui.set(prev)
  return { url: withBg, widthMm: b.maxX - b.minX + pad * 2, heightMm: b.maxY - b.minY + pad * 2 }
}

function flatten(url: string): Promise<string> {
  return new Promise((resolve) => {
    const img = new Image()
    img.onload = () => {
      const c = document.createElement('canvas')
      c.width = img.width
      c.height = img.height
      const ctx = c.getContext('2d')!
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(0, 0, c.width, c.height)
      ctx.drawImage(img, 0, 0)
      resolve(c.toDataURL('image/png'))
    }
    img.src = url
  })
}

export async function exportPng(data: WeddingData, layout: Layout, mode: 'design' | 'seating', embed = false) {
  const { url } = await renderLayoutPng(data, layout, { mode, maxPx: 5000 })
  let blob = await (await fetch(url)).blob()
  // Opt-in: hide the whole plan inside the picture so it can be re-opened for editing.
  if (embed) blob = await embedInPng(blob, await writeBundle(data, useAssets.getState().assets))
  download(blob, `${slug(data.name)}-${slug(layout.name)}-${mode}.png`)
}

const slug = (s: string) => s.trim().replace(/[\\/:*?"<>|]+/g, '').replace(/\s+/g, '-') || 'plan'

/* ------------------------------ Spreadsheet ------------------------------ */

export function exportXlsx(data: WeddingData) {
  const wb = XLSX.utils.book_new()
  const hhLabel = householdLabels(data.guests)
  const rows = data.guests.map((g) => {
    const r: Record<string, string | number> = {
      'Guest ID': g.externalId || g.id,
      Name: g.name,
      Household: hhLabel.get(g.id) ?? '',
      Side: g.side ? SIDE_LABELS[g.side] : '',
      Group: g.group,
      Dietary: g.dietary,
      Allergies: g.allergies,
      RSVP: RSVP_LABELS[g.rsvp],
      'Plus-one of': g.plusOneOf ? (data.guests.find((x) => x.id === g.plusOneOf)?.name ?? '') : '',
      Child: g.child ? 'Yes' : '',
      'High chair': g.highChair ? 'Yes' : '',
      Elderly: g.elderly ? 'Yes' : '',
      Wheelchair: g.wheelchair ? 'Yes' : '',
      Phone: g.phone ?? '',
      Notes: g.notes,
    }
    for (const l of data.layouts) {
      const a = l.assignments[g.id]
      const t = a && l.tables.find((x) => x.id === a.tableId)
      r[`Table (${l.name})`] = t ? (t.number ?? t.name ?? '') : ''
      r[`Seat (${l.name})`] = a?.seat != null ? a.seat + 1 : ''
    }
    return r
  })
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), 'Guests')
  for (const l of data.layouts) {
    const seating = seatingForLayout(l, data.guests)
    const byId = new Map(data.guests.map((g) => [g.id, g]))
    const tRows = l.tables.map((t) => {
      const s = seating[t.id]
      const names = [...s.chairs.filter(Boolean), ...s.overflow].map((id) => byId.get(id!)?.name ?? '')
      return { Table: tableLabel(t), Seats: t.seats, Seated: s.count, Guests: names.join(', '), Dietary: dietarySummary(names.length ? [...s.chairs, ...s.overflow].filter(Boolean).map((id) => byId.get(id!)!) : []) }
    })
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(tRows), sheetName(`Tables - ${l.name}`))
  }
  XLSX.writeFile(wb, `${slug(data.name)}-guests.xlsx`)
}

function sheetName(s: string) {
  return s.replace(/[\\/?*[\]:]/g, '').slice(0, 31)
}

export function householdLabels(guests: Guest[]): Map<string, string> {
  const m = new Map<string, string>()
  const groups = new Map<string, Guest[]>()
  for (const g of guests) if (g.household) groups.set(g.household, [...(groups.get(g.household) ?? []), g])
  for (const members of groups.values()) {
    const label = members.find((x) => x.householdLabel)?.householdLabel || members.map((x) => x.name).join(' & ')
    for (const g of members) m.set(g.id, label)
  }
  return m
}

export function dietarySummary(guests: Guest[]): string {
  const counts = new Map<string, number>()
  for (const g of guests) {
    const d = g.dietary.trim()
    if (d) counts.set(d, (counts.get(d) ?? 0) + 1)
    if (g.allergies.trim()) counts.set(`Allergy: ${g.allergies.trim()}`, (counts.get(`Allergy: ${g.allergies.trim()}`) ?? 0) + 1)
    if (g.child) counts.set('Child meal', (counts.get('Child meal') ?? 0) + 1)
    if (g.highChair) counts.set('High chair', (counts.get('High chair') ?? 0) + 1)
  }
  return [...counts].map(([k, n]) => `${n}× ${k}`).join(', ')
}

/* ------------------------------ Print / PDF ------------------------------ */

export interface PrintOptions {
  plan: boolean
  tableLists: boolean
  alphabetical: boolean
  caterer: boolean
  paper: 'A4' | 'A3' | 'Letter' | 'Tabloid'
  orientation: 'landscape' | 'portrait'
  /** 0 = fit to page; otherwise 1:scale (e.g. 100 for 1:100). */
  scale: number
}

const PAPER_MM: Record<PrintOptions['paper'], [number, number]> = { A4: [210, 297], A3: [297, 420], Letter: [215.9, 279.4], Tabloid: [279.4, 431.8] }

export function paperSize(o: Pick<PrintOptions, 'paper' | 'orientation'>): { w: number; h: number } {
  const [a, b] = PAPER_MM[o.paper]
  return o.orientation === 'landscape' ? { w: b, h: a } : { w: a, h: b }
}

/** Does the plan fit on one sheet at the chosen true scale? */
export function planFits(widthMm: number, heightMm: number, o: PrintOptions): boolean {
  if (!o.scale) return true
  const { w, h } = paperSize(o)
  const margin = 24
  return widthMm / o.scale <= w - margin && heightMm / o.scale <= h - margin - 20
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)

/**
 * Build a print document and open the browser's print dialog ("Save as PDF" is available there).
 * Using the browser's renderer means names in any language print correctly.
 */
export async function printPlan(data: WeddingData, layout: Layout, o: PrintOptions) {
  const { w, h } = paperSize(o)
  const parts: string[] = []
  const byId = new Map(data.guests.map((g) => [g.id, g]))
  const seating = seatingForLayout(layout, data.guests)
  const title = `${esc(data.name)} — ${esc(layout.name)}`

  if (o.plan) {
    const img = await renderLayoutPng(data, layout, { mode: 'seating', maxPx: 6000 })
    const margin = 12
    let style: string
    let scaleNote: string
    if (o.scale) {
      style = `width:${img.widthMm / o.scale}mm;height:${img.heightMm / o.scale}mm`
      scaleNote = `Scale 1:${o.scale} on ${o.paper} — print at 100% (“Actual size”), not “Fit to page”.`
    } else {
      style = `max-width:${w - margin * 2}mm;max-height:${h - margin * 2 - 22}mm`
      scaleNote = `Not to scale — use the scale bar.`
    }
    const barMm = data.units === 'imperial' ? 3048 : 5000
    const barWidth = o.scale ? `${barMm / o.scale}mm` : `${(barMm / img.widthMm) * 100}%`
    parts.push(`<section class="page plan"><h1>${title}</h1><img src="${img.url}" style="${style}"/>
      <div class="foot"><span class="bar" style="width:${barWidth}"></span> ${formatLength(barMm, data.units)} · ${scaleNote}</div></section>`)
  }

  if (o.tableLists) {
    const cards = layout.tables
      .filter((t) => t.seats > 0)
      .map((t) => {
        const s = seating[t.id]
        const ids = [...s.chairs.filter(Boolean), ...s.overflow] as string[]
        const items = ids.map((id) => {
          const g = byId.get(id)!
          const extra = [g.dietary, g.allergies && `allergy: ${g.allergies}`, g.child && 'child', g.highChair && 'high chair', g.wheelchair && 'wheelchair'].filter(Boolean).join(', ')
          return `<li>${esc(g.name)}${extra ? ` <small>(${esc(extra)})</small>` : ''}</li>`
        })
        return `<div class="card"><h3>${esc(tableLabel(t))} <small>${s.count}/${t.seats}</small></h3><ol>${items.join('')}</ol></div>`
      })
    parts.push(`<section class="page"><h1>Tables — ${esc(layout.name)}</h1><div class="cards">${cards.join('')}</div></section>`)
  }

  if (o.alphabetical) {
    const rows = data.guests
      .filter((g) => layout.assignments[g.id])
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((g) => {
        const t = layout.tables.find((x) => x.id === layout.assignments[g.id].tableId)
        return `<tr><td>${esc(g.name)}</td><td>${t ? esc(tableLabel(t)) : ''}</td></tr>`
      })
    parts.push(`<section class="page"><h1>Find your seat — ${esc(layout.name)}</h1><table class="alpha"><thead><tr><th>Guest</th><th>Table</th></tr></thead><tbody>${rows.join('')}</tbody></table></section>`)
  }

  if (o.caterer) {
    const rows = layout.tables
      .filter((t) => t.seats > 0)
      .map((t) => {
        const s = seating[t.id]
        const gs = ([...s.chairs.filter(Boolean), ...s.overflow] as string[]).map((id) => byId.get(id)!)
        return `<tr><td>${esc(tableLabel(t))}</td><td>${gs.length}</td><td>${esc(dietarySummary(gs)) || '—'}</td></tr>`
      })
    const all = Object.keys(layout.assignments)
      .map((id) => byId.get(id))
      .filter((g): g is Guest => !!g)
    parts.push(`<section class="page"><h1>Caterer summary — ${esc(layout.name)}</h1><p>Total seated: <b>${all.length}</b>. ${esc(dietarySummary(all))}</p>
      <table class="alpha"><thead><tr><th>Table</th><th>Guests</th><th>Dietary / special</th></tr></thead><tbody>${rows.join('')}</tbody></table></section>`)
  }

  const html = `<!doctype html><html><head><meta charset="utf-8"><title>${title}</title><style>
    @page { size: ${o.paper} ${o.orientation}; margin: 12mm; }
    * { box-sizing: border-box; }
    body { font-family: system-ui, -apple-system, "Segoe UI", "Noto Sans", "PingFang SC", "Microsoft YaHei", sans-serif; color: #222; margin: 0; }
    .page { page-break-after: always; }
    .page:last-child { page-break-after: auto; }
    h1 { font-size: 16pt; margin: 0 0 4mm; }
    .plan img { display: block; }
    .foot { font-size: 9pt; color: #555; margin-top: 3mm; display: flex; align-items: center; gap: 3mm; }
    .bar { display: inline-block; height: 2mm; border: 0.3mm solid #222; border-top: 0; }
    .cards { columns: ${o.orientation === 'landscape' ? 3 : 2}; column-gap: 6mm; }
    .card { break-inside: avoid; border: 0.3mm solid #bbb; border-radius: 2mm; padding: 3mm 4mm; margin: 0 0 5mm; }
    .card h3 { margin: 0 0 2mm; font-size: 12pt; display: flex; justify-content: space-between; }
    .card ol { margin: 0; padding-left: 5mm; font-size: 10pt; }
    .card small, td small { color: #666; }
    table.alpha { width: 100%; border-collapse: collapse; font-size: 10pt; }
    table.alpha td, table.alpha th { border-bottom: 0.2mm solid #ccc; padding: 1.2mm 2mm; text-align: left; }
  </style></head><body>${parts.join('')}</body></html>`

  await printHtmlDocument(html)
}

/** Print an HTML document via a hidden iframe (the browser offers "Save as PDF"). */
export async function printHtmlDocument(html: string) {
  const frame = document.createElement('iframe')
  frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0'
  document.body.appendChild(frame)
  const doc = frame.contentDocument!
  doc.open()
  doc.write(html)
  doc.close()
  await new Promise((r) => setTimeout(r, 300))
  const imgs = Array.from(doc.images)
  await Promise.all(imgs.map((i) => (i.complete ? null : new Promise((r) => (i.onload = r)))))
  frame.contentWindow!.focus()
  frame.contentWindow!.print()
  setTimeout(() => frame.remove(), 60_000)
}
