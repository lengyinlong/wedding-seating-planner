import type { Table } from './types'

/** Next n table numbers starting from `start`, skipping numbers in `skip` (e.g. 4, 13). */
export function numberSequence(count: number, skip: number[], start = 1): number[] {
  const skipSet = new Set(skip)
  const out: number[] = []
  for (let n = start; out.length < count; n++) if (!skipSet.has(n)) out.push(n)
  return out
}

/** Smallest unused, non-skipped number. */
export function nextFreeNumber(tables: Table[], skip: number[]): number {
  const used = new Set(tables.map((t) => t.number).filter((n): n is number => n != null))
  const skipSet = new Set(skip)
  let n = 1
  while (used.has(n) || skipSet.has(n)) n++
  return n
}

/**
 * Renumber tables in reading order (top-to-bottom rows, left-to-right), VIP tables first.
 * Tables within `rowTolerance` mm vertically are treated as one row.
 * Returns map tableId -> number. Cocktail tables are not numbered.
 */
export function renumberReadingOrder(tables: Table[], skip: number[], rowTolerance = 800): Record<string, number> {
  const numbered = tables.filter((t) => t.shape !== 'cocktail' && t.shape !== 'row')
  const vip = numbered.filter((t) => t.vip)
  const rest = numbered.filter((t) => !t.vip).sort((a, b) => a.y - b.y)
  const rows: Table[][] = []
  for (const t of rest) {
    const row = rows[rows.length - 1]
    if (row && Math.abs(row[0].y - t.y) <= rowTolerance) row.push(t)
    else rows.push([t])
  }
  const ordered = [...vip.sort((a, b) => a.x - b.x), ...rows.flatMap((r) => r.sort((a, b) => a.x - b.x))]
  const nums = numberSequence(ordered.length, skip)
  return Object.fromEntries(ordered.map((t, i) => [t.id, nums[i]]))
}

export function tableLabel(t: Pick<Table, 'number' | 'name' | 'vip'> & { shape?: Table['shape'] }): string {
  if (t.shape === 'row') return `Row ${t.name ?? ''}`.trim()
  const num = t.number != null ? `Table ${t.number}` : ''
  if (num && t.name) return `${num} – ${t.name}`
  return t.name || num || (t.vip ? 'Main table' : 'Table')
}

export function shortTableLabel(t: Pick<Table, 'number' | 'name' | 'vip'>): string {
  if (t.number != null) return String(t.number)
  return t.name || (t.vip ? 'VIP' : '')
}

/** Parse "4, 13, 14" into [4, 13, 14]. */
export function parseSkipList(s: string): number[] {
  return [...new Set(s.split(/[^0-9]+/).filter(Boolean).map(Number))].filter((n) => n > 0).sort((a, b) => a - b)
}
