import { memo, useMemo } from 'react'
import { Arc, Circle, Ellipse, Group, Rect, Text } from 'react-konva'
import type Konva from 'konva'
import { chairPositions, seatFit } from '../model/geometry'
import { shortTableLabel } from '../model/labels'
import type { Guest, Settings, Table } from '../model/types'
import type { TableSeating } from '../model/seating'

export interface ChairGuest {
  guest: Guest
  colour: string
  dim: boolean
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
  highlightGuest?: string | null
  dropTarget?: { seat?: number } | null
  onSelect: (e: Konva.KonvaEventObject<MouseEvent | TouchEvent>) => void
  onMove: (x: number, y: number) => void
  onGuestDragStart?: (guestId: string) => void
  onGuestDragEnd?: (guestId: string, e: Konva.KonvaEventObject<DragEvent>) => void
  onGuestClick?: (guestId: string) => void
  snap: number
}

const TABLE_FILL = '#fbf7f0'
const TABLE_STROKE = '#8a7a63'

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
    case 'serpentine': {
      const inner = t.innerRadius ?? 1000
      const sweep = t.arcDeg ?? 90
      return <Arc innerRadius={inner} outerRadius={inner + t.depth} angle={sweep} rotation={90 - sweep / 2} fill={fill} stroke={stroke} strokeWidth={sw} />
    }
  }
}

/** Label position: centre of the table top (serpentine/halfmoon need offsets). */
function labelCentre(t: Table) {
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
  const stroke = p.selected ? '#1a73e8' : fit === 'overfull' ? '#c62828' : fit === 'cramped' ? '#e69f00' : TABLE_STROKE
  const lc = labelCentre(t)
  const label = shortTableLabel(t)
  const fontSize = Math.min(Math.max(t.width, 800) * 0.22, 380)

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
      <TableTop t={t} stroke={stroke} fill={p.dropTarget && p.dropTarget.seat == null ? '#fff3c4' : t.vip ? '#fdeef3' : TABLE_FILL} />
      <Group x={lc.x} y={lc.y} rotation={-t.rotation}>
        <Text text={label} fontSize={fontSize} fontStyle="bold" fill="#3d3326" align="center" verticalAlign="middle" width={2000} height={fontSize * 1.2} offsetX={1000} offsetY={p.seating ? fontSize * 0.85 : fontSize * 0.6} listening={false} />
        {p.seating && t.seats > 0 && (
          <Text
            text={`${count}/${t.seats}`}
            fontSize={fontSize * 0.7}
            fill={over ? '#c62828' : count === t.seats ? '#2e7d32' : '#6b5d48'}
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
            <Group key={'n' + i} x={lx} y={ly} rotation={-t.rotation}>
              <Text
                text={cg.guest.name.length > 14 ? cg.guest.name.split(/\s+/)[0] : cg.guest.name}
                fontSize={p.nameSize}
                fill="#222"
                opacity={cg.dim ? 0.3 : 1}
                align="center"
                width={p.nameSize * 9}
                offsetX={p.nameSize * 4.5}
                offsetY={p.nameSize / 2}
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
