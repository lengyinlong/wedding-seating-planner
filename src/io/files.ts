import { BUNDLE_EXT, BUNDLE_MIME } from './bundle'

/* Minimal typings for the File System Access API (Chromium only). */
interface FsWritable {
  write(data: Blob): Promise<void>
  close(): Promise<void>
}
export interface FsFileHandle {
  name: string
  getFile(): Promise<File>
  createWritable(): Promise<FsWritable>
}
type SavePicker = (opts: unknown) => Promise<FsFileHandle>
type OpenPicker = (opts: unknown) => Promise<FsFileHandle[]>

const w = (typeof window === 'undefined' ? {} : window) as unknown as { showSaveFilePicker?: SavePicker; showOpenFilePicker?: OpenPicker }

export const canSaveInPlace = typeof w.showSaveFilePicker === 'function'

const bundleTypes = [{ description: 'Seating plan', accept: { [BUNDLE_MIME]: [BUNDLE_EXT] } }]

/** Trigger a browser download of a blob. */
export function download(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

/**
 * Save the bundle. With the File System Access API we keep writing to the same file
 * (true "Save"); otherwise we download a copy.
 * Returns the handle used (if any) so later saves can reuse it.
 */
export async function saveBundleFile(blob: Blob, suggestedName: string, handle: FsFileHandle | null, saveAs = false): Promise<FsFileHandle | null> {
  if (canSaveInPlace) {
    let h = handle
    if (!h || saveAs) {
      try {
        h = await w.showSaveFilePicker!({ suggestedName, types: bundleTypes })
      } catch (e) {
        if ((e as DOMException).name === 'AbortError') throw e
        h = null
      }
    }
    if (h) {
      const wr = await h.createWritable()
      await wr.write(blob)
      await wr.close()
      return h
    }
  }
  download(blob, suggestedName)
  return null
}

/** Let the user pick a file to open. */
export function pickFile(accept: string): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = accept
    input.onchange = () => resolve(input.files?.[0] ?? null)
    input.addEventListener('cancel', () => resolve(null))
    input.click()
  })
}
