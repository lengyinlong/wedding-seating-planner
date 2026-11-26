import * as XLSX from 'xlsx'
import { download } from './files'

/**
 * Guest list template. Headers are worded so the importer recognises every column
 * automatically, and hints in brackets tell people what to type.
 */
export const TEMPLATE_HEADERS = [
  'Full name',
  'Household / party',
  'Side (Bride / Groom / Both)',
  'Group',
  'RSVP (Yes / No / Pending)',
  'Dietary',
  'Allergies',
  'Plus-ones (number)',
  'Child (Y/N)',
  'Wheelchair (Y/N)',
  'Phone',
  'Table',
  'Notes',
]

const EXAMPLES = [
  ['Aunty May Lim', 'Lim family', 'Bride', 'Family', 'Yes', 'Vegetarian', '', '', '', 'Y', '', '', 'Seat near the exit'],
  ['Uncle Robert Lim', 'Lim family', 'Bride', 'Family', 'Yes', '', 'Peanuts', '', '', '', '', '', ''],
  ['Sophie Lim', 'Lim family', 'Bride', 'Family', 'Yes', 'Kids meal', '', '', 'Y', '', '', '', 'Needs a high chair'],
  ['James Tan', '', 'Groom', 'University friends', 'Pending', '', '', '1', '', '', '', '', ''],
]

const HOW_TO = [
  ['How to fill in your guest list'],
  [''],
  ['1. One row per guest. Delete the example rows (Lim family, James Tan) and type your own.'],
  ['2. Only "Full name" is required. Leave anything else blank if you don\'t know it yet.'],
  ['3. Household / party: give everyone who arrives together the same name (e.g. "Lim family") so they are kept together when seating.'],
  ['4. Side: Bride, Groom or Both.'],
  ['5. RSVP: Yes, No or Pending. Blank counts as Pending.'],
  ['6. Plus-ones: a number (e.g. 1) if the guest may bring someone you haven\'t named yet.'],
  ['7. Child / Wheelchair: type Y for yes.'],
  ['8. Table (optional): a table number or name, if you\'ve already decided.'],
  [''],
  ['When you\'re done: in Seat Planner, go to Seating → "Paste / import list" → "Upload CSV / Excel…" and pick this file.'],
  ['Using Google Sheets? File → Import this file, fill it in, then File → Download → Microsoft Excel (.xlsx) or CSV.'],
  ['You can re-import an updated list any time — people are matched up and seats are kept.'],
]

export function downloadTemplateXlsx() {
  const wb = XLSX.utils.book_new()
  const ws = XLSX.utils.aoa_to_sheet([TEMPLATE_HEADERS, ...EXAMPLES])
  ws['!cols'] = TEMPLATE_HEADERS.map((h) => ({ wch: Math.max(14, h.length + 2) }))
  ws['!cols'][0] = { wch: 24 }
  ws['!cols'][12] = { wch: 30 }
  ws['!freeze'] = { xSplit: 0, ySplit: 1 }
  XLSX.utils.book_append_sheet(wb, ws, 'Guests')
  const how = XLSX.utils.aoa_to_sheet(HOW_TO)
  how['!cols'] = [{ wch: 110 }]
  XLSX.utils.book_append_sheet(wb, how, 'How to fill in')
  const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer
  download(new Blob([out], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), 'guest-list-template.xlsx')
}

export function downloadTemplateCsv() {
  const esc = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v)
  const csv = [TEMPLATE_HEADERS, ...EXAMPLES].map((r) => r.map(esc).join(',')).join('\r\n')
  // BOM so Excel opens accented / non-Latin names correctly.
  download(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' }), 'guest-list-template.csv')
}

/** Copy the header row (tab-separated) so it pastes into separate cells in Google Sheets / Excel. */
export async function copyTemplateHeaders(): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(TEMPLATE_HEADERS.join('\t'))
    return true
  } catch {
    return false
  }
}
