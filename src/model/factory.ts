import { nanoid } from 'nanoid'
import { defaultTableTypes, FIXTURE_BY_KIND } from './catalog'
import type { Fixture, Guest, Layout, LayoutStyle, Mm, Settings, Table, TableType, UnitSystem, WeddingData } from './types'
import { SCHEMA_VERSION } from './types'

export const newId = () => nanoid(10)

export const DEFAULT_SETTINGS: Settings = {
  chairWidth: 450,
  chairDepth: 450,
  chairGap: 100,
  tableGap: 1500,
  exitClearance: 1200,
  skipNumbers: [],
}

export function rectOutline(width: Mm, depth: Mm) {
  return [
    { x: 0, y: 0 },
    { x: width, y: 0 },
    { x: width, y: depth },
    { x: 0, y: depth },
  ]
}

export function newLayout(name: string, style: LayoutStyle = 'banquet', roomW = 20000, roomD = 15000): Layout {
  return {
    id: newId(),
    name,
    style,
    room: { outline: roomW > 0 && roomD > 0 ? rectOutline(roomW, roomD) : [] },
    tables: [],
    fixtures: [],
    assignments: {},
  }
}

export function newWedding(name = 'Our Wedding', units: UnitSystem = 'metric'): WeddingData {
  const now = new Date().toISOString()
  return {
    schemaVersion: SCHEMA_VERSION,
    id: newId(),
    name,
    units,
    settings: { ...DEFAULT_SETTINGS },
    tableTypes: defaultTableTypes().map((t) => ({ ...t, id: newId() })),
    guests: [],
    rules: [],
    programmes: [],
    layouts: [newLayout('Reception')],
    snapshots: [],
    createdAt: now,
    updatedAt: now,
  }
}

export function tableFromType(type: TableType, x: Mm, y: Mm): Table {
  const { id: typeId, name: _name, quantity: _q, seats, ...geom } = type
  return { ...geom, id: newId(), typeId, x, y, rotation: 0, seats }
}

export function newFixture(kind: string, x: Mm, y: Mm): Fixture {
  const def = FIXTURE_BY_KIND[kind]
  return {
    id: newId(),
    kind,
    label: def?.label ?? kind,
    x,
    y,
    width: def?.width ?? 1000,
    depth: def?.depth ?? 1000,
    rotation: 0,
    shape: def?.shape ?? 'rect',
  }
}

export function newGuest(name: string, extra: Partial<Guest> = {}): Guest {
  return {
    id: newId(),
    name,
    side: '',
    group: '',
    dietary: '',
    allergies: '',
    rsvp: 'pending',
    child: false,
    highChair: false,
    elderly: false,
    wheelchair: false,
    notes: '',
    ...extra,
  }
}
