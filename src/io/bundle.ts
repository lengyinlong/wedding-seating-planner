import JSZip from 'jszip'
import type { AssetMap, WeddingData } from '../model/types'
import { SCHEMA_VERSION } from '../model/types'
import { DEFAULT_SETTINGS } from '../model/factory'

export const BUNDLE_EXT = '.seatplan'
export const BUNDLE_MIME = 'application/x-seatplan+zip'
export const VENUE_EXT = '.seatvenue'
export type BundleKind = 'plan' | 'venue'
const FORMAT = 'wedding-seating-planner'

interface Manifest {
  format: typeof FORMAT
  schemaVersion: number
  appVersion: string
  savedAt: string
  /** 'venue' = a reusable venue template (room, floor plan, fixtures, tables; no guests). */
  kind?: BundleKind
  assets: { id: string; name: string; type: string; path: string }[]
}

/** Pack the wedding + assets into one zip file (the ".seatplan" bundle). */
export async function writeBundle(data: WeddingData, assets: AssetMap, kind: BundleKind = 'plan'): Promise<Blob> {
  const zip = new JSZip()
  const used = usedAssetIds(data)
  const manifest: Manifest = {
    format: FORMAT,
    schemaVersion: SCHEMA_VERSION,
    appVersion: import.meta.env?.VITE_APP_VERSION ?? 'dev',
    savedAt: new Date().toISOString(),
    kind,
    assets: [],
  }
  for (const [id, a] of Object.entries(assets)) {
    if (!used.has(id)) continue
    const path = `assets/${id}-${safeName(a.name)}`
    zip.file(path, a.blob)
    manifest.assets.push({ id, name: a.name, type: a.type, path })
  }
  zip.file('manifest.json', JSON.stringify(manifest, null, 2))
  zip.file('plan.json', JSON.stringify(data, null, 2))
  return zip.generateAsync({ type: 'blob', mimeType: BUNDLE_MIME, compression: 'DEFLATE' })
}

export async function readBundle(file: Blob): Promise<{ data: WeddingData; assets: AssetMap; kind: BundleKind }> {
  let zip: JSZip
  try {
    zip = await JSZip.loadAsync(file)
  } catch {
    throw new Error('This file is not a seating plan (it could not be opened as a .seatplan file).')
  }
  const mf = zip.file('manifest.json')
  const pf = zip.file('plan.json')
  if (!mf || !pf) throw new Error('This file is missing plan data. Is it a .seatplan file?')
  const manifest = JSON.parse(await mf.async('string')) as Manifest
  if (manifest.format !== FORMAT) throw new Error('This file was not made by Seat Planner.')
  if (manifest.schemaVersion > SCHEMA_VERSION)
    throw new Error('This plan was saved by a newer version of the app. Please refresh the page to update.')
  const data = migrate(JSON.parse(await pf.async('string')))
  const assets: AssetMap = {}
  for (const a of manifest.assets) {
    const f = zip.file(a.path)
    if (!f) continue
    const buf = await f.async('arraybuffer')
    assets[a.id] = { name: a.name, type: a.type, blob: new Blob([buf], { type: a.type }) }
  }
  return { data, assets, kind: manifest.kind ?? 'plan' }
}

/** Bring older plan JSON up to the current schema. Add a case per schema bump. */
export function migrate(raw: unknown): WeddingData {
  const d = raw as Partial<WeddingData> & { schemaVersion?: number }
  if (!d || typeof d !== 'object' || !Array.isArray(d.layouts)) throw new Error('Plan data is damaged or incomplete.')
  // v1 is the first version; fill any missing optional collections defensively.
  return {
    ...(d as WeddingData),
    schemaVersion: SCHEMA_VERSION,
    settings: { ...DEFAULT_SETTINGS, ...(d.settings ?? {}) },
    tableTypes: d.tableTypes ?? [],
    guests: d.guests ?? [],
    rules: d.rules ?? [],
    programmes: d.programmes ?? [],
    snapshots: d.snapshots ?? [],
  }
}

export function usedAssetIds(data: WeddingData): Set<string> {
  const s = new Set<string>()
  const scan = (d: WeddingData) => {
    for (const l of d.layouts) {
      if (l.background) {
        s.add(l.background.assetId)
        if (l.background.sourceAssetId) s.add(l.background.sourceAssetId)
      }
    }
  }
  scan(data)
  for (const snap of data.snapshots) {
    try {
      scan(JSON.parse(snap.data))
    } catch {
      /* ignore */
    }
  }
  return s
}

function safeName(n: string) {
  return n.replace(/[^\w.-]+/g, '_').slice(0, 60)
}

export function bundleFileName(name: string) {
  return `${name.trim().replace(/[\\/:*?"<>|]+/g, '').replace(/\s+/g, '-') || 'wedding'}${BUNDLE_EXT}`
}

/** A venue template: one layout (room, floor plan, fixtures, tables) with no guests or seats. */
export function venueTemplate(data: WeddingData, layoutId: string, venueName: string): WeddingData {
  const l = data.layouts.find((x) => x.id === layoutId) ?? data.layouts[0]
  const usedTypes = new Set(l.tables.map((t) => t.typeId))
  return {
    ...data,
    name: venueName,
    guests: [],
    rules: [],
    programmes: [],
    snapshots: [],
    crewSheets: undefined,
    lastBackupAt: undefined,
    tableTypes: data.tableTypes.filter((t) => usedTypes.has(t.id) || t.quantity != null),
    layouts: [{ ...structuredClone(l), assignments: {} }],
  }
}
