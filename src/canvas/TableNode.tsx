import { memo, useMemo } from 'react'
import { Arc, Circle, Ellipse, Group, Rect, Text } from 'react-konva'
import type Konva from 'konva'
import { chairPositions, seatFit, tableRadius } from '../model/geometry'
import { shortTableLabel } from '../model/labels'
import type { Guest, Settings, Table } from '../model/types'
import type { TableSeating } from '../model/seating'
import { inkOn } from '../ui/guestView'

export interface ChairGuest {
  guest: Guest
  colour: string
  dim: boolean
  /** Colourblind mode: short letter drawn on the chair. */
  letter?: string
}

interface Props {
  table: Table
  settings: Settings
  selected: boolean
  draggable: boolean
  /** Seating mode: guests per chair. */
  seating?: TableSeating
  guestById?: Map<string, ChairGuest>
  showNames: boolean
  /** Name font size in mm (scaled so names stay legible when zoomed out). */
  nameSize: number
  /** Rows: distance to the next row behind (mm), to fit name labels. */
  rowGap?: number
  highlightGuest?: string | null
  dropTarget?: { seat?: number } | null
  /** Spacing/safety problem highlight. */
  issue?: 'warn' | 'error'
  onSelect: (e: Konva.KonvaEventObject<MouseEvent | TouchEvent>) => void
  onMove: (x: number, y: number) => void
  onGuestDragStart?: (guestId: string) => void
  onGuestDragEnd?: (guestId: string, e: Konva.KonvaEventObject<DragEvent>) => void
  onGuestClick?: (guestId: string) => void
  snap: number
  /** Colourblind-safe status colours. */
  cb?: boolean
}

const TABLE_FILL = '#fbf7f0'
const TABLE_STROKE = '#8a7a63'

/** Status colours; colourblind mode swaps red/amber/green for vermillion/yellow/blue. */
export function statusColours(cb?: boolean) {
  return cb
    ? { error: '#D55E00', errorFill: 'rgba(213,94,0,0.16)', warn: '#B8860B', warnFill: 'rgba(240,228,66,0.25)', ok: '#0072B2' }
    : { error: '#c62828', errorFill: 'rgba(198,40,40,0.14)', warn: '#e69f00', warnFill: 'rgba(230,159,0,0.16)', ok: '#2e7d32' }
}

function TableTop({ t, stroke, fill }: { t: Table; stroke: string; fill: string }) {
  const sw = 20
  switch (t.shape) {
    case 'round':
      return <Circle radius={t.width / 2} fill={fill} stroke={stroke} strokeWidth={sw} />
    case 'cocktail':
      return <Circle radius={t.width / 2} fill={fill} stroke={stroke} strokeWidth={sw} dash={[60, 40]} />
    case 'oval':
      return <Ellipse radiusX={t.width / 2} radiusY={t.depth / 2} fill={fill} stroke={stroke} strokeWidth={sw} />
    case 'rect':
    case 'square':
      return <Rect x={-t.width / 2} y={-t.depth / 2} width={t.width} height={t.depth} fill={fill} stroke={stroke} strokeWidth={sw} cornerRadius={30} />
    case 'halfmoon':
      return <Arc innerRadius={0} outerRadius={t.width / 2} angle={180} fill={fill} stroke={stroke} strokeWidth={sw} />
    case 'row':
      // invisible hit area behind the chairs so the whole row can be grabbed
      return <Rect x={-t.width / 2 - 100} y={-300} width={t.width + 200} height={600} fill="rgba(0,0,0,0.001)" stroke={stroke === TABLE_STROKE ? undefined : stroke} strokeWidth={sw} dash={[80, 60]} />
    case 'serpentine': {
      const inner = t.innerRadius ?? 1000
      const sweep = t.arcDeg ?? 90
      return <Arc innerRadius={inner} outerRadius={inner + t.depth} angle={sweep} rotation={90 - sweep / 2} fill={fill} stroke={stroke} strokeWidth={sw} />
    }
  }
}

/** Label position: centre of the table top (serpentine/halfmoon need offsets; rows: left of the row). */
function labelCentre(t: Table) {
  if (t.shape === 'row') return { x: -t.width / 2 - 450, y: 0 }
  if (t.shape === 'halfmoon') return { x: 0, y: t.width / 6 }
  if (t.shape === 'serpentine') return { x: 0, y: (t.innerRadius ?? 1000) + t.depth / 2 }
  return { x: 0, y: 0 }
}

export const TableNode = memo(function TableNode(p: Props) {
  const { table: t, settings } = p
  const chairs = useMemo(() => chairPositions(t, t.seats, settings), [t, settings])
  const fit = seatFit(t, t.seats, settings)
  const count = p.seating?.count ?? 0
  const over = p.seating ? count > t.seats : false
  const sc = statusColours(p.cb)
  const stroke = p.selected ? '#1a73e8' : fit === 'overfull' ? sc.error : fit === 'cramped' ? sc.warn : TABLE_STROKE
  // Colourblind mode: errors are solid outlines, warnings dashed, so they differ by more than colour.
  const issueDash = p.cb && p.issue === 'error' ? undefined : [100, 70]
  const lc = labelCentre(t)
  const label = shortTableLabel(t)
  const isRow = t.shape === 'row'
  const fontSize = isRow ? 300 : Math.min(Math.max(t.width, 800) * 0.22, 380)
  const haloR = tableRadius(t) + settings.chairDepth + 150

  return (
    <Group
      id={t.id}
      x={t.x}
      y={t.y}
      rotation={t.rotation}
      draggable={p.draggable}
      onMouseDown={p.onSelect}
      onTap={p.onSelect}
      dragBoundFunc={undefined}
      onDragEnd={(e) => {
        if (e.target !== e.currentTarget) return
        const s = p.snap
        const x = s ? Math.round(e.target.x() / s) * s : e.target.x()
        const y = s ? Math.round(e.target.y() / s) * s : e.target.y()
        e.target.position({ x, y })
        p.onMove(x, y)
      }}
    >
      {p.issue &&
        (isRow ? (
          <Rect x={-t.width / 2 - 200} y={-450} width={t.width + 400} height={900} cornerRadius={200} fill={p.issue === 'error' ? sc.errorFill : sc.warnFill} stroke={p.issue === 'error' ? sc.error : sc.warn} strokeWidth={30} dash={issueDash} listening={false} />
        ) : (
          <Circle radius={haloR} fill={p.issue === 'error' ? sc.errorFill : sc.warnFill} stroke={p.issue === 'error' ? sc.error : sc.warn} strokeWidth={30} dash={issueDash} listening={false} />
        ))}
      {chairs.map((c, i) => {
        const gid = p.seating?.chairs[i]
        const cg = gid ? p.guestById?.get(gid) : undefined
        const isDrop = p.dropTarget?.seat === i
        const hl = gid != null && gid === p.highlightGuest
        return (
          <Rect
            key={i}
            x={c.x}
            y={c.y}
            rotation={c.angle}
            width={settings.chairWidth * 0.9}
            height={settings.chairDepth * 0.8}
            offsetX={(settings.chairWidth * 0.9) / 2}
            offsetY={(settings.chairDepth * 0.8) / 2}
            cornerRadius={80}
            fill={isDrop ? '#ffd54f' : cg ? cg.colour : '#ffffff'}
            opacity={cg?.dim ? 0.25 : 1}
            stroke={hl ? '#ff6f00' : isDrop ? '#f9a825' : '#9d8f7a'}
            strokeWidth={hl ? 60 : 15}
          />
        )
      })}
      {chairs.map((c, i) => {
        const gid = p.seating?.chairs[i]
        const cg = gid ? p.guestById?.get(gid) : undefined
        if (!cg?.letter) return null
        const fs = settings.chairWidth * (cg.letter.length > 1 ? 0.34 : 0.45)
        return (
          <Text
            key={'l' + i}
            x={c.x}
            y={c.y}
            rotation={-t.rotation}
            text={cg.letter}
            fontSize={fs}
            fontStyle="bold"
            fill={inkOn(cg.colour)}
            opacity={cg.dim ? 0.3 : 1}
            width={settings.chairWidth}
            height={fs}
            offsetX={settings.chairWidth / 2}
            offsetY={fs / 2}
            align="center"
            verticalAlign="middle"
            listening={false}
          />
        )
      })}
      <TableTop t={t} stroke={stroke} fill={p.dropTarget && p.dropTarget.seat == null ? '#fff3c4' : t.vip ? '#fdeef3' : TABLE_FILL} />
      <Group x={lc.x} y={lc.y} rotation={-t.rotation}>
        <Text text={label} fontSize={fontSize} fontStyle="bold" fill="#3d3326" align="center" verticalAlign="middle" width={2000} height={fontSize * 1.2} offsetX={1000} offsetY={p.seating ? fontSize * 0.85 : fontSize * 0.6} listening={false} />
        {t.reserved && !p.seating && (
          <Text text={'Reserved: ' + t.reserved} fontSize={160} fill="#a2456b" fontStyle="italic" align={isRow ? 'right' : 'center'} width={isRow ? 3000 : 3000} offsetX={isRow ? 2800 : 1500} y={isRow ? -80 : fontSize * 0.5} listening={false} />
        )}
        {p.seating && t.seats > 0 && (
          <Text
            text={`${count}/${t.seats}`}
            fontSize={fontSize * 0.7}
            fill={over ? sc.error : count === t.seats ? sc.ok : '#6b5d48'}
            fontStyle={over ? 'bold' : 'normal'}
            align="center"
            width={2000}
            offsetX={1000}
            y={fontSize * 0.35}
            listening={false}
          />
        )}
      </Group>
      {p.showNames &&
        chairs.map((c, i) => {
          const gid = p.seating?.chairs[i]
          const cg = gid ? p.guestById?.get(gid) : undefined
          if (!cg || !gid) return null
          // place label just outside the chair, kept upright
          const a = ((c.angle - 90) * Math.PI) / 180
          const lx = c.x + Math.cos(a) * settings.chairDepth * 0.9
          const ly = c.y + Math.sin(a) * settings.chairDepth * 0.9
          return (
            <Group key={'n' + i} x={isRow ? c.x : lx} y={isRow ? c.y + settings.chairDepth * 0.5 : ly} rotation={isRow ? 0 : -t.rotation}>
              <Text
                // Rows: names run vertically down the gap behind each chair, clipped to fit before the next row.
                rotation={isRow ? 90 : 0}
                text={isRow ? cg.guest.name.split(/\s+/)[0] : cg.guest.name.length > 14 ? cg.guest.name.split(/\s+/)[0] : cg.guest.name}
                fontSize={isRow ? Math.min(p.nameSize, settings.chairWidth * 0.32) : p.nameSize}
                fill="#222"
                opacity={cg.dim ? 0.3 : 1}
                align={isRow ? 'left' : 'center'}
                width={isRow ? Math.max(300, (p.rowGap ?? 950) - settings.chairDepth - 60) : p.nameSize * 9}
                wrap={isRow ? 'none' : 'word'}
                ellipsis={isRow}
                offsetX={isRow ? 0 : p.nameSize * 4.5}
                offsetY={isRow ? Math.min(p.nameSize, settings.chairWidth * 0.32) / 2 : p.nameSize / 2}
                draggable={!!p.onGuestDragEnd}
                onDragStart={(e) => {
                  e.cancelBubble = true
                  p.onGuestDragStart?.(gid)
                }}
                onDragEnd={(e) => {
                  e.cancelBubble = true
                  p.onGuestDragEnd?.(gid, e)
                }}
                onClick={(e) => {
                  e.cancelBubble = true
                  p.onGuestClick?.(gid)
                }}
                onTap={(e) => {
                  e.cancelBubble = true
                  p.onGuestClick?.(gid)
                }}
              />
            </Group>
          )
        })}
    </Group>
  )
})
