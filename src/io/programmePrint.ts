import { formatDuration, formatTime, formatTime12, timeline } from '../model/programme'
import type { Programme, WeddingData } from '../model/types'
import { avText, locationName } from './dayof'
import { printHtmlDocument } from './exports'

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)
const FONT = `system-ui, -apple-system, "Segoe UI", "Noto Sans", "PingFang SC", "Microsoft YaHei", sans-serif`

function dateText(p: Programme) {
  if (!p.date) return ''
  return new Date(p.date + 'T00:00').toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
}

/** Detailed run sheet for the MC, AV crew and coordinator: one page per event. */
export function runSheetHtml(data: WeddingData, programmes: Programme[]): string {
  const pages = programmes.map((p) => {
    const layout = data.layouts.find((l) => l.id === p.layoutId)
    const rows = timeline(p)
      .map(
        (it) => `<tr class="${it.overlap ? 'warn' : ''}">
        <td class="time">${formatTime(it.start)}<small>${formatDuration(it.durationMin)}</small></td>
        <td><b>${esc(it.title)}</b>${it.notes ? `<div class="n">${esc(it.notes)}</div>` : ''}</td>
        <td>${esc(it.owners.join(', '))}</td>
        <td>${esc(locationName(it, layout))}</td>
        <td class="av">${esc(avText(it))}</td>
      </tr>`,
      )
      .join('')
    return `<section class="page"><h1>${esc(p.name)}</h1><p class="sub">${esc(data.name)}${p.date ? ' · ' + esc(dateText(p)) : ''} · starts ${formatTime(timeline(p)[0]?.start ?? 0)}</p>
      <table><thead><tr><th>Time</th><th>What</th><th>Who</th><th>Where</th><th>AV / music</th></tr></thead><tbody>${rows}</tbody></table></section>`
  })
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(data.name)} — run sheet</title><style>
    @page { size: A4 landscape; margin: 12mm; }
    body { font-family: ${FONT}; color: #222; margin: 0; font-size: 10pt; }
    .page { page-break-after: always; } .page:last-child { page-break-after: auto; }
    h1 { font-size: 17pt; margin: 0; } .sub { color: #666; margin: 1mm 0 4mm; }
    table { width: 100%; border-collapse: collapse; }
    th { text-align: left; font-size: 9pt; color: #666; border-bottom: 0.4mm solid #333; padding: 1.5mm 2mm; }
    td { border-bottom: 0.2mm solid #ccc; padding: 2mm; vertical-align: top; }
    tr { break-inside: avoid; }
    .time { white-space: nowrap; font-weight: 700; width: 18mm; } .time small { display: block; font-weight: 400; color: #777; }
    .n { color: #555; margin-top: 1mm; } .av { color: #4a3a8a; width: 60mm; }
    tr.warn td { background: #fff4d6; }
  </style></head><body>${pages.join('')}</body></html>`
}

export interface GuestProgrammeOptions {
  showTimes: boolean
  /** Optional line under the names, e.g. "Saturday, 14 March 2027 · The Fullerton". */
  subtitle: string
}

/** A pretty, guest-facing programme: only items marked for guests, no crew details. */
export function guestProgrammeHtml(data: WeddingData, programmes: Programme[], o: GuestProgrammeOptions): string {
  const sections = programmes
    .map((p) => {
      const items = timeline(p).filter((i) => i.guestFacing)
      if (!items.length) return ''
      return `<section><h2>${esc(p.name)}</h2><ol>${items
        .map((i) => `<li>${o.showTimes ? `<span class="t">${formatTime12(i.start)}</span>` : ''}<span class="x">${esc(i.guestText?.trim() || i.title)}</span></li>`)
        .join('')}</ol></section>`
    })
    .join('<div class="orn">✦</div>')
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(data.name)} — programme</title><style>
    @page { size: A5 portrait; margin: 14mm; }
    body { font-family: Georgia, "Times New Roman", "Noto Serif", "Songti SC", serif; color: #3a2e22; text-align: center; margin: 0; }
    h1 { font-weight: 400; font-size: 26pt; letter-spacing: 0.02em; margin: 6mm 0 2mm; }
    .sub { font-style: italic; color: #7a6c58; margin-bottom: 8mm; }
    h2 { font-weight: 400; font-size: 12pt; text-transform: uppercase; letter-spacing: 0.25em; color: #a2456b; margin: 6mm 0 3mm; }
    ol { list-style: none; padding: 0; margin: 0 auto; max-width: 110mm; }
    li { display: flex; gap: 6mm; justify-content: center; padding: 1.6mm 0; font-size: 11.5pt; break-inside: avoid; }
    .t { color: #7a6c58; min-width: 18mm; text-align: right; font-variant-numeric: tabular-nums; }
    .x { text-align: ${o.showTimes ? 'left' : 'center'}; flex: ${o.showTimes ? 1 : 'none'}; }
    .orn { color: #c9a9b6; margin: 4mm 0; }
  </style></head><body><h1>${esc(data.name)}</h1>${o.subtitle ? `<div class="sub">${esc(o.subtitle)}</div>` : ''}${sections || '<p>No items are marked to show guests yet.</p>'}</body></html>`
}

export const printRunSheet = (data: WeddingData, programmes: Programme[]) => printHtmlDocument(runSheetHtml(data, programmes))
export const printGuestProgramme = (data: WeddingData, programmes: Programme[], o: GuestProgrammeOptions) => printHtmlDocument(guestProgrammeHtml(data, programmes, o))
