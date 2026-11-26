import { bundleFileName, readBundle, writeBundle, BUNDLE_EXT } from './bundle'
import { loadLocal, replaceAllAssets, requestPersistence, saveAsset, saveLocal } from './autosave'
import { pickFile, saveBundleFile, type FsFileHandle } from './files'
import { loadPlan, toast, useAssets, usePlan, useUi } from '../store/store'
import type { WeddingData } from '../model/types'

let fileHandle: FsFileHandle | null = null
let started = false

/** Load the last plan from the browser and start autosaving. Returns true if a plan was restored. */
export async function startPersistence(): Promise<boolean> {
  if (started) return false
  started = true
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
  const f = file ?? (await pickFile(`${BUNDLE_EXT},application/zip`))
  if (!f) return
  try {
    const { data, assets } = await readBundle(f)
    loadPlan(data, assets)
    await saveLocal(data)
    await replaceAllAssets(assets)
    fileHandle = null
    useUi.getState().set({ dirtySinceFileSave: false, saveHandleName: null, mode: 'design' })
    toast(`Opened “${data.name}”`)
  } catch (e) {
    toast((e as Error).message, 'error')
  }
}

export async function startNewPlan(data: WeddingData) {
  loadPlan(data, {})
  await saveLocal(data)
  await replaceAllAssets({})
  fileHandle = null
  useUi.getState().set({ dirtySinceFileSave: true, saveHandleName: null, mode: 'design' })
}

/** Days since the plan was last saved to a file (null if never). */
export function daysSinceBackup(d: WeddingData): number | null {
  if (!d.lastBackupAt) return null
  return Math.floor((Date.now() - Date.parse(d.lastBackupAt)) / 86_400_000)
}
