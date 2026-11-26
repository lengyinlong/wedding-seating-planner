import DxfParser from 'dxf-parser'

/** $INSUNITS codes -> millimetres per drawing unit. */
const UNIT_MM: Record<number, number> = { 1: 25.4, 2: 304.8, 4: 1, 5: 10, 6: 1000, 8: 0.0000254, 9: 0.0254, 10: 914.4, 14: 100, 15: 10000 }

interface P {
  x: number
  y: number
}

type Ent = {
  type: string
  layer?: string
  vertices?: (P & { bulge?: number })[]
  shape?: boolean
  center?: P
  radius?: number
  startAngle?: number
  endAngle?: number
  majorAxisEndPoint?: P
  axisRatio?: number
  controlPoints?: P[]
  fitPoints?: P[]
  text?: string
  startPoint?: P
  position?: P
  textHeight?: number
  height?: number
  name?: string
  xScale?: number
  yScale?: number
  rotation?: number
}

type Draw = { kind: 'path'; pts: P[]; closed: boolean } | { kind: 'text'; at: P; text: string; h: number }

const rot = (p: P, a: number): P => ({ x: p.x * Math.cos(a) - p.y * Math.sin(a), y: p.x * Math.sin(a) + p.y * Math.cos(a) })

function arcPts(c: P, r: number, a0: number, a1: number): P[] {
  let end = a1
  while (end <= a0) end += Math.PI * 2
  const n = Math.max(8, Math.ceil(((end - a0) / (Math.PI * 2)) * 72))
  return Array.from({ length: n + 1 }, (_, i) => {
    const a = a0 + ((end - a0) * i) / n
    return { x: c.x + r * Math.cos(a), y: c.y + r * Math.sin(a) }
  })
}

/** Polyline vertices with bulges (arc segments) expanded into points. */
function bulgePts(v: (P & { bulge?: number })[], closed: boolean): P[] {
  const out: P[] = []
  const n = v.length
  for (let i = 0; i < n; i++) {
    const a = v[i]
    out.push(a)
    const b = v[(i + 1) % n]
    if (!a.bulge || (i === n - 1 && !closed)) continue
    const theta = 4 * Math.atan(a.bulge)
    const d = Math.hypot(b.x - a.x, b.y - a.y)
    const r = d / (2 * Math.sin(theta / 2))
    const mx = (a.x + b.x) / 2
    const my = (a.y + b.y) / 2
    const h = r * Math.cos(theta / 2)
    const nx = -(b.y - a.y) / d
    const ny = (b.x - a.x) / d
    const c = { x: mx + nx * h, y: my + ny * h }
    const a0 = Math.atan2(a.y - c.y, a.x - c.x)
    const steps = Math.max(4, Math.ceil(Math.abs(theta) / (Math.PI / 24)))
    for (let s = 1; s < steps; s++) {
      const t = a0 + (theta * s) / steps
      out.push({ x: c.x + Math.abs(r) * Math.cos(t), y: c.y + Math.abs(r) * Math.sin(t) })
    }
  }
  return out
}

function collect(ents: Ent[], blocks: Record<string, { entities?: Ent[]; position?: P }>, out: Draw[], tf: (p: P) => P, scale: number, depth = 0) {
  for (const e of ents) {
    switch (e.type) {
      case 'LINE':
        if (e.vertices?.length) out.push({ kind: 'path', pts: e.vertices.map(tf), closed: false })
        break
      case 'LWPOLYLINE':
      case 'POLYLINE':
        if (e.vertices?.length) out.push({ kind: 'path', pts: bulgePts(e.vertices, !!e.shape).map(tf), closed: !!e.shape })
        break
      case 'CIRCLE':
        if (e.center && e.radius) out.push({ kind: 'path', pts: arcPts(e.center, e.radius, 0, Math.PI * 2).map(tf), closed: true })
        break
      case 'ARC':
        if (e.center && e.radius) out.push({ kind: 'path', pts: arcPts(e.center, e.radius, e.startAngle ?? 0, e.endAngle ?? Math.PI * 2).map(tf), closed: false })
        break
      case 'ELLIPSE': {
        if (!e.center || !e.majorAxisEndPoint) break
        const a = Math.hypot(e.majorAxisEndPoint.x, e.majorAxisEndPoint.y)
        const b = a * (e.axisRatio ?? 1)
        const ang = Math.atan2(e.majorAxisEndPoint.y, e.majorAxisEndPoint.x)
        const pts = Array.from({ length: 73 }, (_, i) => {
          const t = (i / 72) * Math.PI * 2
          const p = rot({ x: a * Math.cos(t), y: b * Math.sin(t) }, ang)
          return tf({ x: e.center!.x + p.x, y: e.center!.y + p.y })
        })
        out.push({ kind: 'path', pts, closed: true })
        break
      }
      case 'SPLINE': {
        const pts = e.fitPoints?.length ? e.fitPoints : e.controlPoints
        if (pts?.length) out.push({ kind: 'path', pts: pts.map(tf), closed: false })
        break
      }
      case 'TEXT':
      case 'MTEXT': {
        const at = e.startPoint ?? e.position
        const text = (e.text ?? '').replace(/\\P/g, ' ').replace(/\\[A-Za-z][^;]*;/g, '').replace(/[{}]/g, '')
        if (at && text.trim()) out.push({ kind: 'text', at: tf(at), text, h: (e.textHeight ?? e.height ?? 1) * scale })
        break
      }
      case 'INSERT': {
        const blk = e.name ? blocks[e.name] : undefined
        if (!blk?.entities || depth > 4 || !e.position) break
        const sx = e.xScale ?? 1
        const sy = e.yScale ?? 1
        const r = ((e.rotation ?? 0) * Math.PI) / 180
        const base = blk.position ?? { x: 0, y: 0 }
        const pos = e.position
        collect(blk.entities, blocks, out, (p) => {
          const q = rot({ x: (p.x - base.x) * sx, y: (p.y - base.y) * sy }, r)
          return tf({ x: pos.x + q.x, y: pos.y + q.y })
        }, scale * Math.abs(sx), depth + 1)
        break
      }
    }
  }
}

export interface DxfImage {
  blob: Blob
  pxWidth: number
  pxHeight: number
  mmPerPx: number
  /** True if the file declared its units; otherwise millimetres were assumed. */
  unitsKnown: boolean
  unitName: string
}

/**
 * Render a DXF drawing to a PNG at a known scale, so the floor plan is to scale
 * immediately without manual calibration (when the drawing declares its units).
 */
export async function renderDxf(text: string, maxPx = 4000): Promise<DxfImage> {
  const parser = new DxfParser()
  let dxf: ReturnType<DxfParser['parseSync']>
  try {
    dxf = parser.parseSync(text)
  } catch {
    throw new Error('This DXF file could not be read. Try exporting it again as DXF (R2000 or later), or as PDF.')
  }
  if (!dxf) throw new Error('This DXF file is empty.')
  const header = (dxf.header ?? {}) as Record<string, unknown>
  const code = Number(header.$INSUNITS ?? 0)
  const unitMm = UNIT_MM[code]
  const unitsKnown = unitMm != null
  const mmPerUnit = unitMm ?? 1
  const unitName = { 1: 'inches', 2: 'feet', 4: 'millimetres', 5: 'centimetres', 6: 'metres' }[code as 1] ?? 'millimetres (assumed)'

  const draws: Draw[] = []
  collect((dxf.entities ?? []) as Ent[], (dxf.blocks ?? {}) as Record<string, { entities?: Ent[]; position?: P }>, draws, (p) => ({ x: p.x * mmPerUnit, y: p.y * mmPerUnit }), mmPerUnit)
  const pts = draws.flatMap((d) => (d.kind === 'path' ? d.pts : [d.at]))
  if (!pts.length) throw new Error('No drawable lines found in this DXF.')

  // Robust bounds: ignore stray far-away entities (1st–99th percentile, then pad).
  const xs = pts.map((p) => p.x).sort((a, b) => a - b)
  const ys = pts.map((p) => p.y).sort((a, b) => a - b)
  const q = (arr: number[], f: number) => arr[Math.min(arr.length - 1, Math.max(0, Math.floor(arr.length * f)))]
  const lo = pts.length > 200 ? 0.005 : 0
  let minX = q(xs, lo)
  let maxX = q(xs, 1 - lo)
  let minY = q(ys, lo)
  let maxY = q(ys, 1 - lo)
  const pad = Math.max(maxX - minX, maxY - minY) * 0.02
  minX -= pad
  minY -= pad
  maxX += pad
  maxY += pad
  const wMm = Math.max(maxX - minX, 1)
  const hMm = Math.max(maxY - minY, 1)
  const mmPerPx = Math.max(wMm, hMm) / maxPx
  const W = Math.max(1, Math.round(wMm / mmPerPx))
  const H = Math.max(1, Math.round(hMm / mmPerPx))

  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, W, H)
  ctx.strokeStyle = '#333'
  ctx.fillStyle = '#333'
  ctx.lineWidth = Math.max(1, W / 1500)
  ctx.lineJoin = 'round'
  // DXF y is up; canvas y is down.
  const sx = (x: number) => (x - minX) / mmPerPx
  const sy = (y: number) => (maxY - y) / mmPerPx
  for (const d of draws) {
    if (d.kind === 'path') {
      ctx.beginPath()
      d.pts.forEach((p, i) => (i ? ctx.lineTo(sx(p.x), sy(p.y)) : ctx.moveTo(sx(p.x), sy(p.y))))
      if (d.closed) ctx.closePath()
      ctx.stroke()
    } else {
      const px = d.h / mmPerPx
      if (px < 4) continue
      ctx.font = `${px}px system-ui, sans-serif`
      ctx.fillText(d.text, sx(d.at.x), sy(d.at.y))
    }
  }
  const blob = await new Promise<Blob>((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error('Could not draw DXF'))), 'image/png'))
  return { blob, pxWidth: W, pxHeight: H, mmPerPx, unitsKnown, unitName }
}
