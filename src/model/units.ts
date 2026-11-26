import type { Mm, UnitSystem } from './types'

export const MM_PER_INCH = 25.4
export const MM_PER_FOOT = 304.8

/** Format a length for display in the chosen unit system. */
export function formatLength(mm: Mm, units: UnitSystem): string {
  if (!Number.isFinite(mm)) return '–'
  if (units === 'imperial') {
    const totalIn = Math.round(mm / MM_PER_INCH)
    const ft = Math.floor(Math.abs(totalIn) / 12)
    const inch = Math.abs(totalIn) % 12
    const sign = totalIn < 0 ? '-' : ''
    if (ft === 0) return `${sign}${inch}″`
    return inch === 0 ? `${sign}${ft}′` : `${sign}${ft}′ ${inch}″`
  }
  const abs = Math.abs(mm)
  if (abs >= 1000) return `${trim(mm / 1000, 2)} m`
  return `${trim(mm / 10, 1)} cm`
}

function trim(n: number, digits: number): string {
  return String(Number(n.toFixed(digits)))
}

/** Value in the "input" unit (metres or feet) for editable number fields. */
export function toInputUnit(mm: Mm, units: UnitSystem): number {
  return units === 'imperial' ? round(mm / MM_PER_FOOT, 3) : round(mm / 1000, 3)
}

export function fromInputUnit(value: number, units: UnitSystem): Mm {
  return units === 'imperial' ? value * MM_PER_FOOT : value * 1000
}

export function inputUnitLabel(units: UnitSystem): string {
  return units === 'imperial' ? 'ft' : 'm'
}

function round(n: number, d: number) {
  const f = 10 ** d
  return Math.round(n * f) / f
}

/**
 * Parse a free-form length typed by a user. Accepts:
 *   "1.8", "1.8m", "180cm", "1800mm", "6ft", "6'", "6' 2\"", "6ft 2in", "72in", "72\""
 * A bare number is interpreted in the default unit (m for metric, ft for imperial).
 * Returns null if it cannot be parsed or is not positive.
 */
export function parseLength(input: string, units: UnitSystem): Mm | null {
  const s = input.trim().toLowerCase().replace(/,/g, '.').replace(/[’′]/g, "'").replace(/[”″]/g, '"')
  if (!s) return null

  // feet + inches combos: 6' 2", 6ft 2in, 6 ft 2
  const ftIn = s.match(/^(\d+(?:\.\d+)?)\s*(?:'|ft|feet|foot)\s*(\d+(?:\.\d+)?)\s*(?:"|in|inch|inches)?$/)
  if (ftIn) return positive(parseFloat(ftIn[1]) * MM_PER_FOOT + parseFloat(ftIn[2]) * MM_PER_INCH)

  const m = s.match(/^(\d+(?:\.\d+)?|\.\d+)\s*([a-z'"]*)$/)
  if (!m) return null
  const n = parseFloat(m[1])
  switch (m[2]) {
    case '':
      return positive(units === 'imperial' ? n * MM_PER_FOOT : n * 1000)
    case 'm':
    case 'meter':
    case 'meters':
    case 'metre':
    case 'metres':
      return positive(n * 1000)
    case 'cm':
      return positive(n * 10)
    case 'mm':
      return positive(n)
    case "'":
    case 'ft':
    case 'feet':
    case 'foot':
      return positive(n * MM_PER_FOOT)
    case '"':
    case 'in':
    case 'inch':
    case 'inches':
      return positive(n * MM_PER_INCH)
    default:
      return null
  }
}

function positive(n: number): number | null {
  return Number.isFinite(n) && n > 0 ? n : null
}

/** Diameter from circumference (venues sometimes quote circumference). */
export function diameterFromCircumference(c: Mm): Mm {
  return c / Math.PI
}
