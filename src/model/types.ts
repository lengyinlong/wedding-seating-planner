/**
 * Core data model. All lengths are integers/floats in millimetres (mm),
 * all angles in degrees, all coordinates in the layout's room space (mm, y down).
 */

export type Id = string
export type Mm = number

export const SCHEMA_VERSION = 1

export type UnitSystem = 'metric' | 'imperial'

export type TableShape =
  | 'round'
  | 'rect'
  | 'square'
  | 'oval'
  | 'halfmoon'
  | 'serpentine'
  | 'cocktail'
  /** Theatre-style straight row of chairs (no table top). width = row length; chairs face the front (-y). */
  | 'row'

/** Which edges of a rectangular/square table get chairs. */
export type RectSeating = 'all' | 'long-sides' | 'one-side' | 'ends-and-one-side'

/** Which side of a serpentine (arc) table gets chairs. */
export type ArcSeating = 'outer' | 'inner' | 'both'

export interface TableGeometry {
  shape: TableShape
  /** round/halfmoon/cocktail: diameter. rect/square/oval: length (x). serpentine: outer radius*2 not used. */
  width: Mm
  /** rect/oval: breadth (y). square/round: equals width. */
  depth: Mm
  /** serpentine only: inner radius and arc sweep */
  innerRadius?: Mm
  arcDeg?: number
  rectSeating?: RectSeating
  arcSeating?: ArcSeating
  /** Degrees of the circumference left without chairs (cabaret style), centred on "front" (+y). */
  openArcDeg?: number
}

export interface TableType extends TableGeometry {
  id: Id
  name: string
  /** Default seats when placed. */
  seats: number
  /** How many of these the venue owns (optional). */
  quantity?: number
}

export interface Table extends TableGeometry {
  id: Id
  typeId?: Id
  x: Mm
  y: Mm
  rotation: number
  seats: number
  number?: number
  name?: string
  vip?: boolean
  /** Theatre rows / tables reserved for a party, e.g. "Bride's family". */
  reserved?: string
  /** Rows: number printed on the first chair (rows split by an aisle continue numbering). Default 1. */
  seatStart?: number
}

export type FixtureCategory = 'av' | 'facilities' | 'structure' | 'stage' | 'food' | 'guest' | 'rooms'

export type FixtureShape = 'rect' | 'ellipse'

export interface Fixture {
  id: Id
  kind: string
  label: string
  x: Mm
  y: Mm
  width: Mm
  depth: Mm
  rotation: number
  shape: FixtureShape
  notes?: string
  /** If set, this fixture is not on this canvas; text describes where it is (e.g. "Level 2, Room 205"). */
  offPlan?: string
}

export interface Room {
  /** Polygon outline (mm). Empty = no room outline (blank canvas). */
  outline: { x: Mm; y: Mm }[]
}

export interface Background {
  assetId: Id
  /** Original uploaded file (pdf etc), kept for re-export. */
  sourceAssetId?: Id
  sourceName: string
  pxWidth: number
  pxHeight: number
  /** Real-world mm per image pixel (set via calibration). */
  mmPerPx: number
  calibrated: boolean
  x: Mm
  y: Mm
  rotation: number
  opacity: number
  locked: boolean
}

export interface Assignment {
  tableId: Id
  /** Exact chair index (0-based) if chosen; otherwise floats to the next free chair. */
  seat?: number
  /** Manual placements are pinned; auto-seat never moves them. */
  pinned: boolean
}

export type LayoutStyle = 'banquet' | 'theatre'

export interface Layout {
  id: Id
  name: string
  style: LayoutStyle
  room: Room
  background?: Background
  tables: Table[]
  fixtures: Fixture[]
  /** guestId -> assignment */
  assignments: Record<Id, Assignment>
}

export type Side = 'bride' | 'groom' | 'both' | ''
export type Rsvp = 'pending' | 'attending' | 'declined'

export interface Guest {
  id: Id
  /** Stable ID from an imported spreadsheet (for smart merge). */
  externalId?: string
  name: string
  household?: string
  householdLabel?: string
  side: Side
  group: string
  dietary: string
  allergies: string
  rsvp: Rsvp
  /** Set if this guest is a plus-one of another guest. */
  plusOneOf?: Id
  child: boolean
  highChair: boolean
  elderly: boolean
  wheelchair: boolean
  phone?: string
  notes: string
}

/** Seating rules used by auto-seat and the check-ups. */
export type SeatingRule =
  | { id: Id; kind: 'together'; guestIds: Id[] }
  | { id: Id; kind: 'apart'; guestIds: Id[] }
  | { id: Id; kind: 'near'; guestIds: Id[]; fixtureKind: string }

export interface AvCues {
  music?: string
  video?: string
  lights?: string
  mic?: string
  other?: string
}

export interface ProgrammeItem {
  id: Id
  title: string
  durationMin: number
  /** "HH:MM" — pin this item to a clock time; otherwise it starts when the previous item ends. */
  fixedTime?: string
  /** People responsible (free text, matched case/space-insensitively). */
  owners: string[]
  /** A fixture on the linked layout (stage, screen, …). */
  locationFixtureId?: Id
  locationText?: string
  av: AvCues
  notes: string
  /** Show on the guest-facing programme. */
  guestFacing: boolean
  /** Optional wording for guests (defaults to the title). */
  guestText?: string
}

/** One order of service (e.g. Tea ceremony, Ceremony, Reception). */
export interface Programme {
  id: Id
  name: string
  /** Layout this event happens in (for locations). */
  layoutId?: Id
  /** "YYYY-MM-DD" (optional; enables live now/next on the day). */
  date?: string
  /** "HH:MM" */
  startTime: string
  items: ProgrammeItem[]
}

export interface Settings {
  chairWidth: Mm
  chairDepth: Mm
  chairGap: Mm
  tableGap: Mm
  exitClearance: Mm
  skipNumbers: number[]
}

export interface Snapshot {
  id: Id
  name: string
  createdAt: string
  /** JSON of the WeddingData (without snapshots) at the time. */
  data: string
}

export interface WeddingData {
  schemaVersion: number
  id: Id
  name: string
  units: UnitSystem
  settings: Settings
  tableTypes: TableType[]
  guests: Guest[]
  rules: SeatingRule[]
  programmes: Programme[]
  layouts: Layout[]
  snapshots: Snapshot[]
  createdAt: string
  updatedAt: string
  lastBackupAt?: string
  /** When day-of sheets were last generated, and a fingerprint of what they contained. */
  crewSheets?: { at: string; hash: string }
}

/** Binary assets (floor plan images/pdfs) live outside the JSON. */
export type AssetMap = Record<Id, { name: string; type: string; blob: Blob }>
