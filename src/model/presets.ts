import { newFixture, newId, rectOutline } from './factory'
import { renumberReadingOrder } from './labels'
import type { Fixture, Layout, Mm, Settings, Table, TableGeometry, TableType } from './types'

/* ------------------------------------------------------------------ */
/*  Room helpers                                                       */
/* ------------------------------------------------------------------ */

export interface Rect {
  minX: number
  minY: number
  maxX: number
  maxY: number
}

const rw = (r: Rect) => r.maxX - r.minX
const rh = (r: Rect) => r.maxY - r.minY

/** The usable room rectangle: room outline bbox, else floor-plan image bbox, else null. */
export function roomRect(l: Layout): Rect | null {
  const o = l.room.outline
  if (o.length >= 3) {
    const xs = o.map((p) => p.x)
    const ys = o.map((p) => p.y)
    return { minX: Math.min(...xs), minY: Math.min(...ys), maxX: Math.max(...xs), maxY: Math.max(...ys) }
  }
  const bg = l.background
  if (bg) return { minX: bg.x, minY: bg.y, maxX: bg.x + bg.pxWidth * bg.mmPerPx, maxY: bg.y + bg.pxHeight * bg.mmPerPx }
  return null
}

function circleHitsRect(cx: number, cy: number, r: number, b: Rect): boolean {
  const nx = Math.max(b.minX, Math.min(cx, b.maxX))
  const ny = Math.max(b.minY, Math.min(cy, b.maxY))
  return Math.hypot(cx - nx, cy - ny) < r
}

/** Grid cell centres inside `region`, row by row (front first), columns centred in the region. */
function gridRows(region: Rect, pitchX: number, pitchY: number, footR: number, exclusions: Rect[], gap: number): { x: number; y: number }[][] {
  const minX = region.minX + footR
  const maxX = region.maxX - footR
  const minY = region.minY + footR
  const maxY = region.maxY - footR
  if (maxX < minX || maxY < minY) return []
  const cols = Math.floor((maxX - minX) / pitchX) + 1
  const offX = (maxX - minX - (cols - 1) * pitchX) / 2
  const rows: { x: number; y: number }[][] = []
  for (let y = minY; y <= maxY + 1e-6; y += pitchY) {
    const row: { x: number; y: number }[] = []
    for (let c = 0; c < cols; c++) {
      const x = minX + offX + c * pitchX
      if (exclusions.some((e) => circleHitsRect(x, y, footR + gap / 2, e))) continue
      row.push({ x, y })
    }
    if (row.length) rows.push(row)
  }
  return rows
}

/** Take cells row by row; the last, partial row uses the cells closest to `centreX`. */
function takeCells(rows: { x: number; y: number }[][], needed: number, centreX: number) {
  const out: { x: number; y: number }[] = []
  for (const row of rows) {
    if (out.length >= needed) break
    const left = needed - out.length
    if (row.length <= left) out.push(...row)
    else out.push(...[...row].sort((a, b) => Math.abs(a.x - centreX) - Math.abs(b.x - centreX)).slice(0, left))
  }
  return out
}

/** Bottom edge (max y) of existing fixtures of these kinds in the front third of the room, or null. */
function frontFixtureBottom(layout: Layout, room: Rect, kinds: string[]): number | null {
  const limit = room.minY + rh(room) / 3
  const hits = layout.fixtures.filter((f) => !f.offPlan && kinds.includes(f.kind) && f.y < limit)
  if (!hits.length) return null
  return Math.max(...hits.map((f) => f.y + (Math.abs(Math.cos((f.rotation * Math.PI) / 180)) * f.depth + Math.abs(Math.sin((f.rotation * Math.PI) / 180)) * f.width) / 2))
}

/* ------------------------------------------------------------------ */
/*  Banquet presets                                                    */
/* ------------------------------------------------------------------ */

export type BanquetPreset = 'chinese' | 'western' | 'long' | 'cabaret'

export const PRESET_INFO: Record<BanquetPreset, { label: string; blurb: string }> = {
  chinese: { label: 'Chinese banquet', blurb: 'Round tables of 10, stage at the front, VIP main table, march-in aisle down the middle.' },
  western: { label: 'Western rounds', blurb: 'Round tables of 8–10, head table at the front, dance floor in the middle.' },
  long: { label: 'Long / family-style tables', blurb: 'Long rows of rectangular tables placed end to end.' },
  cabaret: { label: 'Cabaret', blurb: 'Round tables with the side facing the stage left open so everyone can see.' },
}

export interface BanquetOptions {
  preset: BanquetPreset
  guests: number
  seatsPerTable: number
  /** Round: diameter. Long: table length (one table; they are joined end to end). */
  tableSize: Mm
  /** Long tables only. */
  tableBreadth: Mm
  /** Number of tables per long line (long preset). */
  tablesPerLine: number
  stage: boolean
  danceFloor: boolean
  aisle: boolean
  /** Chinese: VIP/main table. Western: head table. */
  mainTable: boolean
  mainTableSeats: number
}

export function defaultBanquetOptions(preset: BanquetPreset, guests: number): BanquetOptions {
  const base = { preset, guests: Math.max(guests, 10), stage: true, danceFloor: false, aisle: false, mainTable: true, mainTableSeats: 10, tableBreadth: 900, tablesPerLine: 3 }
  switch (preset) {
    case 'chinese':
      return { ...base, seatsPerTable: 10, tableSize: 1800, aisle: true, mainTableSeats: 12 }
    case 'western':
      return { ...base, seatsPerTable: 8, tableSize: 1524, stage: false, danceFloor: true, mainTableSeats: 10 }
    case 'cabaret':
      return { ...base, seatsPerTable: 7, tableSize: 1800, mainTable: false }
    case 'long':
      return { ...base, seatsPerTable: 8, tableSize: 2400, mainTable: true, stage: false }
  }
}

export interface Generated {
  tables: Table[]
  fixtures: Fixture[]
  /** Set when there was no room and one was sized to fit. */
  outline?: { x: number; y: number }[]
  newTypes: TableType[]
  needed: number
  placed: number
  seats: number
  message: string
}

function findOrMakeType(types: TableType[], geom: TableGeometry, seats: number, name: string, made: TableType[]): string {
  const same = (t: TableGeometry) => t.shape === geom.shape && Math.abs(t.width - geom.width) < 1 && Math.abs(t.depth - geom.depth) < 1 && (t.rectSeating ?? '') === (geom.rectSeating ?? '')
  const hit = [...types, ...made].find(same)
  if (hit) return hit.id
  const t: TableType = { ...geom, id: newId(), name, seats }
  made.push(t)
  return t.id
}

const fmtM = (mm: number) => `${Number((mm / 1000).toFixed(2))} m`

export function generateBanquet(layout: Layout, types: TableType[], settings: Settings, o: BanquetOptions): Generated {
  const made: TableType[] = []
  const fixtures: Fixture[] = []
  const tables: Table[] = []
  const cd = settings.chairDepth
  const gap = settings.tableGap

  const isLong = o.preset === 'long'
  const geom: TableGeometry = isLong
    ? { shape: 'rect', width: o.tableSize, depth: o.tableBreadth, rectSeating: 'long-sides' }
    : { shape: 'round', width: o.tableSize, depth: o.tableSize, openArcDeg: o.preset === 'cabaret' ? 120 : undefined }
  const seatsPer = Math.max(1, o.seatsPerTable)
  const mainSeats = o.mainTable ? o.mainTableSeats : 0
  const needed = Math.max(0, Math.ceil((o.guests - mainSeats) / seatsPer))

  // Footprint of one table including chairs.
  const footR = isLong ? 0 : o.tableSize / 2 + cd
  const pitch = isLong ? 0 : o.tableSize + gap

  let room = roomRect(layout)
  let outline: Generated['outline']
  if (!room) {
    // Size a room to fit: aim for ~4:3 with margins and a front zone.
    const perTableArea = isLong ? (o.tableSize + 0) * (o.tableBreadth + 2 * cd + 1200) : pitch * pitch
    const area = needed * perTableArea * 1.15 + 6000 * 12000
    const w = Math.ceil(Math.sqrt((area * 4) / 3) / 1000) * 1000
    const h = Math.ceil(area / w / 1000) * 1000 + 4000
    room = { minX: 0, minY: 0, maxX: w, maxY: h }
    outline = rectOutline(w, h)
  }
  const W = rw(room)
  const cx = room.minX + W / 2
  const wallMargin = 600
  let frontY = room.minY + wallMargin

  // Stage at the front (top). If the layout already has one near the front, build around it.
  const existingStage = frontFixtureBottom(layout, room, ['stage'])
  if (existingStage != null) frontY = Math.max(frontY, existingStage + 1200)
  else if (o.stage) {
    const sw = Math.min(6000, W * 0.4)
    const st = newFixture('stage', cx, room.minY + 1500)
    Object.assign(st, { width: sw, depth: 3000 })
    fixtures.push(st)
    frontY = room.minY + 3000 + 1200
  }

  const exclusions: Rect[] = []

  // Main / head table.
  if (o.mainTable) {
    let main: Table
    if (o.preset === 'chinese' || o.preset === 'cabaret') {
      // The main table sits front-centre (at the head of the aisle); other tables may flank it.
      const d = Math.max(o.tableSize, mainSeats > 12 ? 2400 : 2000)
      const g: TableGeometry = { shape: 'round', width: d, depth: d }
      main = { ...g, id: newId(), typeId: findOrMakeType(types, g, mainSeats, `${fmtM(d)} Round (main)`, made), x: cx, y: frontY + d / 2 + cd, rotation: 0, seats: mainSeats, vip: true, name: 'Main table' }
      const r = d / 2 + cd
      exclusions.push({ minX: cx - r, minY: main.y - r, maxX: cx + r, maxY: main.y + r })
    } else {
      // Head table: one-sided rectangle facing the room.
      const len = Math.max(2400, Math.ceil((mainSeats * (settings.chairWidth + settings.chairGap)) / 600) * 600)
      const g: TableGeometry = { shape: 'rect', width: len, depth: 900, rectSeating: 'one-side' }
      main = { ...g, id: newId(), typeId: findOrMakeType(types, g, mainSeats, `${fmtM(len)} Head table`, made), x: cx, y: frontY + cd + 450, rotation: 0, seats: mainSeats, vip: true, name: 'Head table' }
      frontY = main.y + 450 + cd + gap
    }
    tables.push(main)
  }

  const region: Rect = { minX: room.minX + wallMargin, minY: frontY, maxX: room.maxX - wallMargin, maxY: room.maxY - wallMargin }

  if (o.danceFloor) {
    const s = Math.min(6000, W * 0.3)
    const df = newFixture('dance-floor', cx, frontY + s / 2)
    Object.assign(df, { width: s, depth: s })
    fixtures.push(df)
    exclusions.push({ minX: cx - s / 2, minY: frontY, maxX: cx + s / 2, maxY: frontY + s })
  }

  let cells: { x: number; y: number }[] = []
  if (isLong) {
    // Lines of tables end to end, running across the room.
    const lineLen = o.tableSize * Math.max(1, o.tablesPerLine)
    const linePitchY = o.tableBreadth + 2 * cd + Math.max(900, gap - 600)
    const colPitch = lineLen + gap
    const rows = gridRows(region, colPitch, linePitchY, 0, exclusions, 0).map((row) => row.filter((p) => p.x - lineLen / 2 >= region.minX - 1 && p.x + lineLen / 2 <= region.maxX + 1))
    // Ensure lines aren't cut off at the top: shift by half breadth + chair.
    const lines = takeCells(rows.map((r) => r.map((p) => ({ x: p.x, y: p.y + o.tableBreadth / 2 + cd }))).filter((r) => r.every((p) => p.y + o.tableBreadth / 2 + cd <= region.maxY)), Math.ceil(needed / o.tablesPerLine), cx)
    for (const line of lines) for (let i = 0; i < o.tablesPerLine; i++) cells.push({ x: line.x - lineLen / 2 + o.tableSize * (i + 0.5), y: line.y })
    cells = cells.slice(0, needed)
  } else if (o.aisle) {
    const aw = 2000
    const aisle = newFixture('aisle', cx, (frontY + region.maxY) / 2)
    Object.assign(aisle, { width: aw, depth: region.maxY - frontY })
    fixtures.push(aisle)
    const left = gridRows({ ...region, maxX: cx - aw / 2 }, pitch, pitch, footR, exclusions, gap)
    const right = gridRows({ ...region, minX: cx + aw / 2 }, pitch, pitch, footR, exclusions, gap)
    // Re-centre halves against the aisle: shift each half so tables hug the aisle symmetrically.
    const rows: { x: number; y: number }[][] = []
    for (let i = 0; i < Math.max(left.length, right.length); i++) rows.push([...(left[i] ?? []), ...(right[i] ?? [])])
    cells = takeCells(rows, needed, cx)
  } else {
    cells = takeCells(gridRows(region, pitch, pitch, footR, exclusions, gap), needed, cx)
  }

  const typeId = findOrMakeType(types, geom, seatsPer, isLong ? `${fmtM(o.tableSize)} × ${fmtM(o.tableBreadth)} Rectangle` : `${fmtM(o.tableSize)} Round${o.preset === 'cabaret' ? ' (cabaret)' : ''}`, made)
  for (const c of cells) tables.push({ ...geom, id: newId(), typeId, x: Math.round(c.x), y: Math.round(c.y), rotation: 0, seats: seatsPer })

  const nums = renumberReadingOrder(tables, settings.skipNumbers)
  for (const t of tables) t.number = nums[t.id]

  const placed = cells.length
  const seats = tables.reduce((a, t) => a + t.seats, 0)
  let message = `Placed ${tables.length} tables with ${seats} seats for ${o.guests} guests.`
  if (placed < needed) message = `Only ${placed} of ${needed} tables fit in this room (${seats} seats for ${o.guests} guests). Try more seats per table, smaller tables, or a bigger room.`
  return { tables, fixtures, outline, newTypes: made, needed, placed, seats, message }
}

/* ------------------------------------------------------------------ */
/*  Theatre (ceremony) rows                                            */
/* ------------------------------------------------------------------ */

export type AisleStyle = 'centre' | 'sides' | 'none'

export interface TheatreOptions {
  guests: number
  aisle: AisleStyle
  aisleWidth: Mm
  /** Centre-to-centre distance between rows. */
  rowSpacing: Mm
  /** Max seats in one block (between aisles). 0 = as many as fit. */
  maxSeatsPerBlock: number
  /** Space at the front for the altar/arch. */
  frontGap: Mm
  reserveRows: number
  arch: boolean
}

export function defaultTheatreOptions(guests: number): TheatreOptions {
  return { guests: Math.max(guests, 10), aisle: 'centre', aisleWidth: 1500, rowSpacing: 950, maxSeatsPerBlock: 0, frontGap: 3500, reserveRows: 2, arch: true }
}

/** Row labels A, B, … Z, AA, AB … skipping I and O (they look like 1 and 0). */
export function rowLabel(i: number): string {
  const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ'
  let s = ''
  let n = i
  do {
    s = letters[n % letters.length] + s
    n = Math.floor(n / letters.length) - 1
  } while (n >= 0)
  return s
}

export function generateTheatre(layout: Layout, settings: Settings, o: TheatreOptions): Generated {
  const fixtures: Fixture[] = []
  const tables: Table[] = []
  const pitch = settings.chairWidth + settings.chairGap
  let room = roomRect(layout)
  let outline: Generated['outline']
  if (!room) {
    room = { minX: 0, minY: 0, maxX: 16000, maxY: 20000 }
    outline = rectOutline(16000, 20000)
  }
  const W = rw(room)
  const H = rh(room)
  const cx = room.minX + W / 2
  const sideMargin = o.aisle === 'sides' ? Math.max(o.aisleWidth, 900) : 900
  const usable = W - 2 * sideMargin
  const blocks = o.aisle === 'centre' ? 2 : 1
  const blockWidth = (usable - (blocks === 2 ? o.aisleWidth : 0)) / blocks
  let perBlock = Math.floor((blockWidth + settings.chairGap) / pitch)
  if (o.maxSeatsPerBlock > 0) perBlock = Math.min(perBlock, o.maxSeatsPerBlock)
  perBlock = Math.max(1, perBlock)
  const perRow = perBlock * blocks
  const rowsNeeded = Math.ceil(o.guests / perRow)
  // Leave the altar space in front of any existing stage/arch rather than under it.
  const front = frontFixtureBottom(layout, room, ['stage', 'arch'])
  const firstY = Math.max(room.minY + o.frontGap, front != null ? front + 2000 : -Infinity)
  const maxRows = Math.max(0, Math.floor((room.maxY - 900 - firstY) / o.rowSpacing) + 1)
  const rows = Math.min(rowsNeeded, maxRows)

  for (let r = 0; r < rows; r++) {
    const label = rowLabel(r)
    const y = firstY + r * o.rowSpacing
    // In the last row, only place as many seats as still needed (balanced across blocks).
    const remaining = o.guests - r * perRow
    const lastRow = r === rowsNeeded - 1 && remaining < perRow
    for (let b = 0; b < blocks; b++) {
      let seats = perBlock
      if (lastRow) seats = Math.max(1, Math.ceil(remaining / blocks))
      const len = seats * pitch - settings.chairGap
      const x = blocks === 2 ? (b === 0 ? cx - o.aisleWidth / 2 - len / 2 : cx + o.aisleWidth / 2 + len / 2) : cx
      const reserved = r < o.reserveRows ? (blocks === 2 ? (b === 0 ? "Bride's family" : "Groom's family") : 'Family') : undefined
      tables.push({
        id: newId(),
        shape: 'row',
        width: len,
        depth: settings.chairDepth,
        x: Math.round(x),
        y: Math.round(y),
        rotation: 0,
        seats,
        name: label,
        seatStart: b === 0 ? 1 : perBlock + 1,
        reserved,
      })
    }
  }

  if (o.arch && front == null) {
    const arch = newFixture('arch', cx, room.minY + Math.min(1500, o.frontGap / 2))
    fixtures.push(arch)
  }
  if (o.aisle === 'centre' && rows > 0) {
    const top = room.minY + Math.min(1500, o.frontGap / 2) + 600
    const bottom = Math.min(room.maxY, firstY + (rows - 1) * o.rowSpacing + 1500)
    const aisle = newFixture('aisle', cx, (top + bottom) / 2)
    Object.assign(aisle, { width: o.aisleWidth, depth: bottom - top })
    fixtures.push(aisle)
  }

  const seats = tables.reduce((a, t) => a + t.seats, 0)
  let message = `${rows} rows (${perRow} per row${blocks === 2 ? `, ${perBlock} each side of the aisle` : ''}) — ${seats} seats for ${o.guests} guests.`
  if (rows < rowsNeeded) message = `Only ${rows} of ${rowsNeeded} rows fit (${seats} seats for ${o.guests} guests). The room is ${fmtM(H)} deep — try narrower row spacing or a smaller front gap.`
  return { tables, fixtures, outline, newTypes: [], needed: rowsNeeded, placed: rows, seats, message }
}

/** Seat label for chair i of a table: "A7" for rows, "3" for tables. */
export function seatLabel(t: Pick<Table, 'shape' | 'name' | 'seatStart'>, i: number): string {
  if (t.shape === 'row') return `${t.name ?? ''}${(t.seatStart ?? 1) + i}`
  return String(i + 1)
}

