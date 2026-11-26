import { autoSeat } from './autoseat'
import { newFixture, newGuest, newId, newLayout, newWedding } from './factory'
import { defaultBanquetOptions, defaultTheatreOptions, generateBanquet, generateTheatre } from './presets'
import { programmeFromTemplate } from './programme'
import type { Fixture, Guest, Layout, WeddingData } from './types'

/* Fictional names only — combined at random, not real people. */
const SURNAMES = ['Tan', 'Lim', 'Lee', 'Ng', 'Wong', 'Chua', 'Goh', 'Ong', 'Teo', 'Koh', 'Kumar', 'Pillai', 'Rahman', 'Ismail', 'Fernandez', 'Smith', 'Nguyen', 'Garcia']
const GIVEN = ['Wei Ling', 'Jun Hao', 'Mei Xin', 'Kai Wen', 'Hui Min', 'Zhi Hao', 'Priya', 'Arjun', 'Nurul', 'Farid', 'Sophie', 'Daniel', 'Grace', 'Marcus', 'Chloe', 'Ethan', 'Rachel', 'Ryan', 'Alicia', 'Ben', 'Siti', 'Hafiz', 'Jasmine', 'Lucas']
const KIDS = ['Ella', 'Noah', 'Mia', 'Leo', 'Zara', 'Aiden']

function rng(seed: number) {
  let s = seed
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296
    return s / 4294967296
  }
}

function fx(kind: string, x: number, y: number, patch: Partial<Fixture> = {}): Fixture {
  return { ...newFixture(kind, x, y), ...patch }
}

/** A realistic, fully worked example so people can explore every feature. */
export function sampleWedding(today = new Date()): WeddingData {
  const r = rng(42)
  const pick = <T,>(a: T[]) => a[Math.floor(r() * a.length)]
  const w = newWedding('Sample: Mei & Daniel', 'metric')
  const date = new Date(today.getFullYear(), today.getMonth() + 3, 14)
  const iso = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`

  // --- Reception hall 26 × 20 m with venue fixtures.
  const rec: Layout = newLayout('Reception', 'banquet', 26000, 20000)
  rec.fixtures.push(
    fx('screen', 5500, 600, { label: 'Screen (left)', notes: '3 m screen, HDMI from AV desk' }),
    fx('screen', 20500, 600, { label: 'Screen (right)' }),
    fx('speaker', 9000, 900),
    fx('speaker', 17000, 900),
    fx('av-desk', 13000, 18800, { notes: 'AV crew sits here; mics charged by 6 pm' }),
    fx('reception', 3000, 18800, { label: 'Reception / registration' }),
    fx('gift', 5500, 18800, { label: 'Angpao box' }),
    fx('door', 1500, 20000, { label: 'Main entrance' }),
    fx('fire-exit', 25900, 10000, { rotation: 90 }),
    fx('toilet', 24800, 18800, { width: 2400, depth: 2000 }),
    fx('kitchen', 25900, 4000, { rotation: 90 }),
    fx('bride-room', 0, 0, { offPlan: 'Level 3, Bridal Suite 301' }),
    fx('groom-room', 0, 0, { offPlan: 'Level 3, Room 305' }),
  )

  // --- Guests: two sides, families, friends, colleagues, with households, kids and needs.
  const guests: Guest[] = []
  const addParty = (side: 'bride' | 'groom', group: string, size: number, kids = 0) => {
    const surname = pick(SURNAMES)
    const hh = size + kids > 1 ? newId() : undefined
    const label = size + kids > 1 ? `The ${surname} family` : undefined
    for (let i = 0; i < size; i++) {
      const g = newGuest(`${pick(GIVEN)} ${surname}`, { side, group, household: hh, householdLabel: label, rsvp: r() < 0.92 ? 'attending' : r() < 0.5 ? 'pending' : 'declined' })
      if (r() < 0.12) g.dietary = pick(['Vegetarian', 'Halal', 'No beef', 'No seafood'])
      if (r() < 0.05) g.allergies = pick(['Peanuts', 'Shellfish', 'Gluten'])
      if (group.includes('relatives') && r() < 0.25) g.elderly = true
      guests.push(g)
    }
    for (let i = 0; i < kids; i++) guests.push(newGuest(`${pick(KIDS)} ${surname}`, { side, group, household: hh, householdLabel: label, child: true, highChair: r() < 0.3, rsvp: 'attending' }))
  }
  for (let i = 0; i < 14; i++) addParty('bride', "Bride's relatives", 2 + Math.floor(r() * 3), r() < 0.4 ? 1 : 0)
  for (let i = 0; i < 14; i++) addParty('groom', "Groom's relatives", 2 + Math.floor(r() * 3), r() < 0.4 ? 1 : 0)
  for (let i = 0; i < 18; i++) addParty('bride', 'Uni friends', 1)
  for (let i = 0; i < 16; i++) addParty('groom', 'Colleagues', 1)
  for (let i = 0; i < 10; i++) addParty(r() < 0.5 ? 'bride' : 'groom', 'Church friends', r() < 0.5 ? 2 : 1)
  guests[0].wheelchair = true
  w.guests = guests
  const coming = guests.filter((g) => g.rsvp !== 'declined').length

  // --- Generate the banquet around the fixtures.
  const gen = generateBanquet(rec, w.tableTypes, w.settings, { ...defaultBanquetOptions('chinese', coming), aisle: true })
  rec.tables = gen.tables
  rec.fixtures.push(...gen.fixtures)
  w.tableTypes.push(...gen.newTypes)

  // --- Ceremony layout in the same hall.
  const cer: Layout = newLayout('Ceremony', 'theatre', 26000, 20000)
  cer.fixtures = rec.fixtures.filter((f) => ['screen', 'speaker', 'av-desk', 'door', 'fire-exit', 'toilet', 'reception'].includes(f.kind)).map((f) => ({ ...f, id: newId() }))
  const th = generateTheatre(cer, w.settings, { ...defaultTheatreOptions(coming), maxSeatsPerBlock: 10 })
  cer.tables = th.tables
  cer.fixtures.push(...th.fixtures)

  w.layouts = [cer, rec]

  // --- A few seating wishes, then auto-seat both layouts.
  const ids = (n: number, group: string) => guests.filter((g) => g.group === group).slice(0, n).map((g) => g.id)
  w.rules = [
    { id: newId(), kind: 'apart', guestIds: ids(2, 'Colleagues') },
    { id: newId(), kind: 'near', guestIds: guests.filter((g) => g.elderly).map((g) => g.id), fixtureKind: 'toilet' },
  ]
  for (const l of w.layouts) l.assignments = autoSeat(l, guests, w.rules, { groupBy: 'group', includePending: false, useVipTables: true }).assignments

  // --- Order of service for both events, on the wedding date.
  const resolver = (l: Layout) => (kind: string) => l.fixtures.find((f) => f.kind === kind || f.kind.startsWith(kind))?.id
  const ceremony = programmeFromTemplate('ceremony', 'Ceremony', cer.id, resolver(cer))
  const dinner = programmeFromTemplate('chinese-dinner', 'Wedding dinner', rec.id, resolver(rec))
  ceremony.date = dinner.date = iso
  dinner.startTime = '18:30'
  w.programmes = [ceremony, dinner]
  return w
}
