import { bundleFileName, readBundle, writeBundle, BUNDLE_EXT, VENUE_EXT } from './bundle'
import { extractFromPng } from './pngEmbed'
import { useDialog } from '../canvas/tools'
import { newId } from '../model/factory'
import type { AssetMap } from '../model/types'
import { loadLocal, replaceAllAssets, requestPersistence, saveAsset, saveLocal } from './autosave'
import { pickFile, saveBundleFile, type FsFileHandle } from './files'
import { loadPlan, toast, useAssets, usePlan, useUi } from '../store/store'
import type { WeddingData } from '../model/types'

let fileHandle: FsFileHandle | null = null
let starting: Promise<boolean> | null = null

/** Load the last plan from the browser and start autosaving (safe to call more than once). */
export function startPersistence(): Promise<boolean> {
  starting ??= start()
  return starting
}

async function start(): Promise<boolean> {
  let restored = false
  try {
    const saved = await loadLocal()
    if (saved) {
      loadPlan(saved.data, saved.assets)
      restored = true
    }
  } catch (e) {
    console.error(e)
  }
  if (!restored) useUi.getState().set({ layoutId: usePlan.getState().data.layouts[0].id })

  let timer: ReturnType<typeof setTimeout> | undefined
  usePlan.subscribe((s, prev) => {
    if (s.data === prev.data) return
    useUi.getState().set({ dirtySinceFileSave: true })
    clearTimeout(timer)
    timer = setTimeout(() => saveLocal(s.data).catch((e) => toast('Could not autosave: ' + (e as Error).message, 'error')), 400)
  })
  useAssets.subscribe((s, prev) => {
    for (const [id, a] of Object.entries(s.assets)) if (!prev.assets[id]) saveAsset(id, a).catch(console.error)
  })
  requestPersistence()
  window.addEventListener('beforeunload', () => {
    clearTimeout(timer)
    saveLocal(usePlan.getState().data)
  })
  return restored
}

export async function saveToFile(saveAs = false) {
  const data = markBackedUp(usePlan.getState().data)
  try {
    const blob = await writeBundle(data, useAssets.getState().assets)
    fileHandle = await saveBundleFile(blob, bundleFileName(data.name), fileHandle, saveAs)
    usePlan.getState().mutate((d) => void (d.lastBackupAt = data.lastBackupAt))
    useUi.getState().set({ dirtySinceFileSave: false, saveHandleName: fileHandle?.name ?? null })
    toast(fileHandle ? `Saved to ${fileHandle.name}` : 'Downloaded a copy of your plan. Keep it somewhere safe!')
  } catch (e) {
    if ((e as DOMException).name === 'AbortError') return
    toast('Save failed: ' + (e as Error).message, 'error')
  }
}

function markBackedUp(d: WeddingData): WeddingData {
  return { ...d, lastBackupAt: new Date().toISOString() }
}

export async function openFile(file?: File | null) {
  const f = file ?? (await pickFile(`${BUNDLE_EXT},${VENUE_EXT},.png,application/zip,image/png`))
  if (!f) return
  try {
    let src: Blob = f
    if (f.type === 'image/png' || f.name.toLowerCase().endsWith('.png')) {
      const inner = await extractFromPng(f)
      if (!inner) throw new Error('This picture has no plan data inside. Only pictures exported with “Include editable plan data” can be opened.')
      src = inner
    }
    const { data, assets, kind } = await readBundle(src)
    if (kind === 'venue') {
      pendingVenue = { data, assets }
      useDialog.getState().open({ kind: 'venue-import' })
      return
    }
    loadPlan(data, assets)
    await saveLocal(data)
    await replaceAllAssets(assets)
    fileHandle = null
    useUi.getState().set({ dirtySinceFileSave: false, saveHandleName: null, mode: 'design' })
    if (useDialog.getState().dialog?.kind === 'wizard') useDialog.getState().close()
    toast(`Opened “${data.name}”`)
  } catch (e) {
    toast((e as Error).message, 'error')
  }
}

export async function startNewPlan(data: WeddingData, assets: AssetMap = {}) {
  loadPlan(data, assets)
  await saveLocal(data)
  await replaceAllAssets(assets)
  fileHandle = null
  useUi.getState().set({ dirtySinceFileSave: true, saveHandleName: null, mode: 'design' })
}

/** Days since the plan was last saved to a file (null if never). */
export function daysSinceBackup(d: WeddingData): number | null {
  if (!d.lastBackupAt) return null
  return Math.floor((Date.now() - Date.parse(d.lastBackupAt)) / 86_400_000)
}

/** A venue template that was opened and is waiting for the user to choose what to do with it. */
export let pendingVenue: { data: WeddingData; assets: AssetMap } | null = null

/** Add the pending venue as a new layout in the current plan (keeps guests). */
export function addVenueAsLayout() {
  const v = pendingVenue
  if (!v) return
  pendingVenue = null
  const src = v.data.layouts[0]
  // Re-key assets so they can't clash with assets already in the plan.
  const idMap = new Map<string, string>()
  const add = useAssets.getState().add
  for (const [id, a] of Object.entries(v.assets)) idMap.set(id, add(a))
  const typeMap = new Map(v.data.tableTypes.map((t) => [t.id, newId()]))
  const layout = {
    ...src,
    id: newId(),
    name: v.data.name || src.name,
    tables: src.tables.map((t) => ({ ...t, id: newId(), typeId: t.typeId ? typeMap.get(t.typeId) ?? t.typeId : undefined })),
    fixtures: src.fixtures.map((f) => ({ ...f, id: newId() })),
    assignments: {},
    background: src.background ? { ...src.background, assetId: idMap.get(src.background.assetId) ?? src.background.assetId, sourceAssetId: src.background.sourceAssetId ? idMap.get(src.background.sourceAssetId) : undefined } : undefined,
  }
  usePlan.getState().mutate((d) => {
    d.layouts.push(layout)
    d.tableTypes.push(...v.data.tableTypes.map((t) => ({ ...t, id: typeMap.get(t.id)! })))
  })
  useUi.getState().set({ layoutId: layout.id, mode: 'design', selection: [] })
  toast(`Added “${layout.name}” as a new layout.`)
}

/** Start a brand-new plan from the pending venue template. */
export async function newPlanFromVenue(name: string) {
  const v = pendingVenue
  if (!v) return
  pendingVenue = null
  const now = new Date().toISOString()
  await startNewPlan({ ...v.data, id: newId(), name, createdAt: now, updatedAt: now }, v.assets)
  toast('New plan started from the venue template.')
}
