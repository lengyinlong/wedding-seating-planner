import type { FixtureCategory, FixtureShape, Mm, TableType } from './types'

export interface FixtureDef {
  kind: string
  label: string
  category: FixtureCategory
  width: Mm
  depth: Mm
  shape: FixtureShape
  /** Short glyph drawn on canvas (emoji avoided for print consistency). */
  icon: string
  color: string
  /** Areas (stage, dance floor) are drawn as filled zones; others as compact icons. */
  area?: boolean
  /** Doors/exits need a clear zone in front of them. */
  exit?: boolean
}

export const FIXTURE_CATEGORIES: { id: FixtureCategory; label: string }[] = [
  { id: 'av', label: 'AV & screens' },
  { id: 'facilities', label: 'Reception & facilities' },
  { id: 'rooms', label: 'Bridal rooms' },
  { id: 'stage', label: 'Stage & performance' },
  { id: 'food', label: 'Food & service' },
  { id: 'guest', label: 'Guest extras' },
  { id: 'structure', label: 'Structure' },
]

const AV = '#6d4bd1'
const FAC = '#0f7b8a'
const STR = '#6b6b6b'
const STG = '#b4457a'
const FOOD = '#b8691d'
const GST = '#2f7d32'
const RMS = '#c0436b'

export const FIXTURES: FixtureDef[] = [
  // AV
  { kind: 'screen', label: 'Screen', category: 'av', width: 3000, depth: 300, shape: 'rect', icon: 'SCR', color: AV },
  { kind: 'speaker', label: 'Speaker', category: 'av', width: 500, depth: 500, shape: 'rect', icon: 'SPK', color: AV },
  { kind: 'av-desk', label: 'AV desk', category: 'av', width: 1800, depth: 750, shape: 'rect', icon: 'AV', color: AV },
  { kind: 'projector', label: 'Projector', category: 'av', width: 500, depth: 500, shape: 'rect', icon: 'PRJ', color: AV },
  { kind: 'mic', label: 'Mic stand', category: 'av', width: 400, depth: 400, shape: 'ellipse', icon: 'MIC', color: AV },
  { kind: 'lectern', label: 'Lectern', category: 'av', width: 600, depth: 500, shape: 'rect', icon: 'LEC', color: AV },
  // Facilities
  { kind: 'reception', label: 'Reception desk', category: 'facilities', width: 1800, depth: 600, shape: 'rect', icon: 'REC', color: FAC },
  { kind: 'toilet', label: 'Toilets', category: 'facilities', width: 2000, depth: 2000, shape: 'rect', icon: 'WC', color: FAC, area: true },
  { kind: 'toilet-access', label: 'Accessible toilet', category: 'facilities', width: 2000, depth: 2000, shape: 'rect', icon: 'WC♿', color: FAC, area: true },
  { kind: 'coat', label: 'Coat check', category: 'facilities', width: 2000, depth: 1000, shape: 'rect', icon: 'COAT', color: FAC },
  // Rooms
  { kind: 'bride-room', label: "Bride's room", category: 'rooms', width: 4000, depth: 3000, shape: 'rect', icon: 'BRIDE', color: RMS, area: true },
  { kind: 'groom-room', label: "Groom's room", category: 'rooms', width: 4000, depth: 3000, shape: 'rect', icon: 'GROOM', color: RMS, area: true },
  // Stage
  { kind: 'stage', label: 'Stage', category: 'stage', width: 6000, depth: 3000, shape: 'rect', icon: 'STAGE', color: STG, area: true },
  { kind: 'dance-floor', label: 'Dance floor', category: 'stage', width: 5000, depth: 5000, shape: 'rect', icon: 'DANCE', color: STG, area: true },
  { kind: 'dj', label: 'DJ / band', category: 'stage', width: 3000, depth: 2000, shape: 'rect', icon: 'DJ', color: STG, area: true },
  { kind: 'aisle', label: 'March-in aisle', category: 'stage', width: 1500, depth: 12000, shape: 'rect', icon: 'AISLE', color: STG, area: true },
  { kind: 'backdrop', label: 'Photo backdrop', category: 'stage', width: 3000, depth: 500, shape: 'rect', icon: 'PHOTO', color: STG },
  { kind: 'arch', label: 'Ceremony arch', category: 'stage', width: 2400, depth: 600, shape: 'rect', icon: 'ARCH', color: STG },
  // Food
  { kind: 'bar', label: 'Bar', category: 'food', width: 3000, depth: 800, shape: 'rect', icon: 'BAR', color: FOOD },
  { kind: 'buffet', label: 'Buffet', category: 'food', width: 4000, depth: 900, shape: 'rect', icon: 'BUFFET', color: FOOD },
  { kind: 'cake', label: 'Cake table', category: 'food', width: 1200, depth: 1200, shape: 'ellipse', icon: 'CAKE', color: FOOD },
  { kind: 'kitchen', label: 'Kitchen / service door', category: 'food', width: 1800, depth: 400, shape: 'rect', icon: 'SERV', color: FOOD },
  { kind: 'waiter', label: 'Waiter station', category: 'food', width: 1500, depth: 600, shape: 'rect', icon: 'WAIT', color: FOOD },
  // Guest extras
  { kind: 'gift', label: 'Gift / angpao table', category: 'guest', width: 1800, depth: 600, shape: 'rect', icon: 'GIFT', color: GST },
  { kind: 'photo-booth', label: 'Photo booth', category: 'guest', width: 2500, depth: 2500, shape: 'rect', icon: 'BOOTH', color: GST, area: true },
  { kind: 'guestbook', label: 'Guestbook', category: 'guest', width: 1200, depth: 600, shape: 'rect', icon: 'BOOK', color: GST },
  { kind: 'kids', label: "Kids' corner", category: 'guest', width: 3000, depth: 3000, shape: 'rect', icon: 'KIDS', color: GST, area: true },
  { kind: 'wheelchair', label: 'Wheelchair space', category: 'guest', width: 900, depth: 1300, shape: 'rect', icon: '♿', color: GST },
  // Structure
  { kind: 'door', label: 'Door', category: 'structure', width: 1800, depth: 200, shape: 'rect', icon: 'DOOR', color: STR, exit: true },
  { kind: 'fire-exit', label: 'Fire exit', category: 'structure', width: 1200, depth: 200, shape: 'rect', icon: 'EXIT', color: '#c62828', exit: true },
  { kind: 'pillar', label: 'Pillar', category: 'structure', width: 600, depth: 600, shape: 'rect', icon: '', color: STR },
  { kind: 'wall', label: 'Wall', category: 'structure', width: 4000, depth: 200, shape: 'rect', icon: '', color: STR },
  { kind: 'window', label: 'Window', category: 'structure', width: 2000, depth: 150, shape: 'rect', icon: 'WIN', color: '#5b8fb9' },
  { kind: 'stairs', label: 'Stairs', category: 'structure', width: 1500, depth: 3000, shape: 'rect', icon: 'STAIRS', color: STR, area: true },
  { kind: 'lift', label: 'Lift', category: 'structure', width: 2000, depth: 2000, shape: 'rect', icon: 'LIFT', color: STR, area: true },
  { kind: 'power', label: 'Power point', category: 'structure', width: 200, depth: 200, shape: 'rect', icon: '⚡', color: '#a68a00' },
]

export const FIXTURE_BY_KIND: Record<string, FixtureDef> = Object.fromEntries(FIXTURES.map((f) => [f.kind, f]))

/** Starter table types; users edit/add their own per plan. */
export function defaultTableTypes(): Omit<TableType, 'id'>[] {
  return [
    { name: '1.8 m Round', shape: 'round', width: 1800, depth: 1800, seats: 10 },
    { name: '1.5 m Round', shape: 'round', width: 1500, depth: 1500, seats: 8 },
    { name: '2.4 × 0.9 m Rectangle', shape: 'rect', width: 2400, depth: 900, seats: 8, rectSeating: 'long-sides' },
    { name: '1.2 m Square', shape: 'square', width: 1200, depth: 1200, seats: 8, rectSeating: 'all' },
    { name: '2.4 × 1.2 m Oval', shape: 'oval', width: 2400, depth: 1200, seats: 10 },
    { name: '1.5 m Half-moon', shape: 'halfmoon', width: 1500, depth: 750, seats: 4 },
    { name: 'Serpentine (90°)', shape: 'serpentine', width: 0, depth: 760, innerRadius: 1200, arcDeg: 90, arcSeating: 'outer', seats: 5 },
    { name: 'Cocktail (0.8 m)', shape: 'cocktail', width: 800, depth: 800, seats: 0 },
    { name: 'Row of 10 chairs', shape: 'row', width: 5400, depth: 450, seats: 10 },
  ]
}

export const SHAPE_LABELS: Record<TableType['shape'], string> = {
  round: 'Round',
  rect: 'Rectangle',
  square: 'Square',
  oval: 'Oval',
  halfmoon: 'Half-moon',
  serpentine: 'Serpentine',
  cocktail: 'Cocktail (standing)',
  row: 'Row of chairs',
}
