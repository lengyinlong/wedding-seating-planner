import { memo } from 'react'
import { Ellipse, Group, Rect, Text } from 'react-konva'
import type Konva from 'konva'
import { FIXTURE_BY_KIND } from '../model/catalog'
import type { Fixture } from '../model/types'

interface Props {
  f: Fixture
  selected: boolean
  draggable: boolean
  dim: boolean
  exitClearance: number
  showClearance: boolean
  onSelect: (e: Konva.KonvaEventObject<MouseEvent | TouchEvent>) => void
  onChange: (p: Partial<Fixture>) => void
  snap: number
}

export const FixtureNode = memo(function FixtureNode({ f, selected, draggable, dim, exitClearance, showClearance, onSelect, onChange, snap }: Props) {
  const def = FIXTURE_BY_KIND[f.kind]
  const colour = def?.color ?? '#666'
  const area = def?.area
  const solid = f.kind === 'pillar' || f.kind === 'wall'
  const fontSize = Math.max(Math.min(f.width, f.depth, 2500) * 0.28, 120)
  const showText = Math.min(f.width, f.depth) >= 250 || f.width >= 1200
  const text = f.label || def?.label || f.kind

  return (
    <Group
      id={f.id}
      name="fixture"
      x={f.x}
      y={f.y}
      rotation={f.rotation}
      draggable={draggable}
      opacity={dim ? 0.45 : 1}
      onMouseDown={onSelect}
      onTap={onSelect}
      onDragEnd={(e) => {
        const x = snap ? Math.round(e.target.x() / snap) * snap : e.target.x()
        const y = snap ? Math.round(e.target.y() / snap) * snap : e.target.y()
        e.target.position({ x, y })
        onChange({ x, y })
      }}
      onTransformEnd={(e) => {
        const n = e.target
        const width = Math.max(50, Math.round(f.width * n.scaleX()))
        const depth = Math.max(50, Math.round(f.depth * n.scaleY()))
        n.scale({ x: 1, y: 1 })
        onChange({ x: n.x(), y: n.y(), rotation: Math.round(n.rotation()), width, depth })
      }}
    >
      {showClearance && def?.exit && (
        <Rect x={-f.width / 2} y={f.depth / 2} width={f.width} height={exitClearance} fill="rgba(198,40,40,0.08)" stroke="rgba(198,40,40,0.5)" strokeWidth={15} dash={[80, 60]} listening={false} />
      )}
      {f.shape === 'ellipse' ? (
        <Ellipse radiusX={f.width / 2} radiusY={f.depth / 2} fill={solid ? colour : colour + (area ? '22' : '40')} stroke={selected ? '#1a73e8' : colour} strokeWidth={selected ? 50 : 25} />
      ) : (
        <Rect
          x={-f.width / 2}
          y={-f.depth / 2}
          width={f.width}
          height={f.depth}
          fill={solid ? colour : colour + (area ? '22' : '40')}
          stroke={selected ? '#1a73e8' : colour}
          strokeWidth={selected ? 50 : 25}
          dash={area ? [120, 60] : undefined}
          cornerRadius={area ? 0 : 40}
        />
      )}
      {showText && !solid && (
        <Group rotation={-f.rotation}>
          <Text text={text} fontSize={fontSize} fontStyle="bold" fill={colour} align="center" width={Math.max(f.width, f.depth, 3000)} offsetX={Math.max(f.width, f.depth, 3000) / 2} offsetY={fontSize / 2} listening={false} />
        </Group>
      )}
    </Group>
  )
})
