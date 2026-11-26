import { openDB, type IDBPDatabase } from 'idb'
import type { AssetMap, WeddingData } from '../model/types'

const DB_NAME = 'seat-planner'
const DB_VERSION = 1

let dbp: Promise<IDBPDatabase> | null = null
function db() {
  dbp ??= openDB(DB_NAME, DB_VERSION, {
    upgrade(d) {
      d.createObjectStore('plans')
      d.createObjectStore('assets')
    },
  })
  return dbp
}

const CURRENT = 'current'

export async function saveLocal(data: WeddingData): Promise<void> {
  await (await db()).put('plans', data, CURRENT)
}

export async function saveAsset(id: string, asset: AssetMap[string]): Promise<void> {
  await (await db()).put('assets', asset, id)
}

export async function replaceAllAssets(assets: AssetMap): Promise<void> {
  const d = await db()
  const tx = d.transaction('assets', 'readwrite')
  await tx.store.clear()
  for (const [id, a] of Object.entries(assets)) await tx.store.put(a, id)
  await tx.done
}

export async function loadLocal(): Promise<{ data: WeddingData; assets: AssetMap } | null> {
  const d = await db()
  const data = (await d.get('plans', CURRENT)) as WeddingData | undefined
  if (!data) return null
  const assets: AssetMap = {}
  let cursor = await d.transaction('assets').store.openCursor()
  while (cursor) {
    assets[String(cursor.key)] = cursor.value
    cursor = await cursor.continue()
  }
  return { data, assets }
}

export async function clearLocal(): Promise<void> {
  const d = await db()
  await d.clear('plans')
  await d.clear('assets')
}

/** Ask the browser not to evict our storage (helps on Safari/Firefox). */
export async function requestPersistence(): Promise<boolean> {
  try {
    return (await navigator.storage?.persist?.()) ?? false
  } catch {
    return false
  }
}
