import type { Background } from '../model/types'
import { mutateLayout, toast, useAssets, useUi, usePlan } from '../store/store'
import { useDialog } from '../canvas/tools'
import { layoutBounds } from '../model/bounds'
import { fitTo } from '../canvas/view'

export const FLOORPLAN_ACCEPT = 'image/png,image/jpeg,image/webp,image/svg+xml,application/pdf,.pdf,.png,.jpg,.jpeg,.webp,.svg,.dwg,.dxf'

/** Render a page of a PDF to a PNG blob at a resolution good enough to trace walls. */
async function renderPdfPage(file: Blob, pageNo: number): Promise<{ blob: Blob; pages: number }> {
  const pdfjs = await import('pdfjs-dist')
  const workerUrl = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise
  const page = await doc.getPage(Math.min(Math.max(pageNo, 1), doc.numPages))
  const base = page.getViewport({ scale: 1 })
  const scale = Math.min(4, 4000 / Math.max(base.width, base.height))
  const vp = page.getViewport({ scale })
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(vp.width)
  canvas.height = Math.round(vp.height)
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  await page.render({ canvas, canvasContext: ctx, viewport: vp }).promise
  const blob = await new Promise<Blob>((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error('Could not render PDF'))), 'image/png'))
  return { blob, pages: doc.numPages }
}

export async function pdfPageCount(file: Blob): Promise<number> {
  const pdfjs = await import('pdfjs-dist')
  const workerUrl = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise
  return doc.numPages
}

function imageSize(blob: Blob): Promise<{ w: number; h: number }> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob)
    const img = new Image()
    img.onload = () => {
      // SVGs without intrinsic size report 0; fall back to a sane default.
      resolve({ w: img.naturalWidth || 2000, h: img.naturalHeight || 1500 })
      URL.revokeObjectURL(url)
    }
    img.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('That image could not be opened.'))
    }
    img.src = url
  })
}

/**
 * Upload a floor plan for the active layout. The image is placed so it roughly matches
 * the current room width, then the user is asked to calibrate it.
 */
export async function uploadFloorPlan(file: File, pdfPage = 1): Promise<void> {
  const lower = file.name.toLowerCase()
  if (lower.endsWith('.dwg')) {
    useDialog.getState().open({ kind: 'dwg' })
    return
  }
  if (lower.endsWith('.dxf')) {
    try {
      useUi.getState().set({ busy: 'Reading the CAD drawing…' })
      const { renderDxf } = await import('./dxf')
      const r = await renderDxf(await file.text())
      const { add } = useAssets.getState()
      const sourceAssetId = add({ name: file.name, type: 'application/dxf', blob: file })
      const assetId = add({ name: file.name.replace(/\.dxf$/i, '') + '.png', type: 'image/png', blob: r.blob })
      const bg: Background = { assetId, sourceAssetId, sourceName: file.name, pxWidth: r.pxWidth, pxHeight: r.pxHeight, mmPerPx: r.mmPerPx, calibrated: r.unitsKnown, x: 0, y: 0, rotation: 0, opacity: 0.85, locked: true }
      mutateLayout((l) => {
        l.background = bg
        if (l.tables.length === 0 && l.fixtures.length === 0) l.room.outline = []
      })
      requestAnimationFrame(() => fitTo({ minX: 0, minY: 0, maxX: r.pxWidth * r.mmPerPx, maxY: r.pxHeight * r.mmPerPx }))
      if (r.unitsKnown) toast(`CAD drawing loaded to scale (units: ${r.unitName}). Check a wall length to be sure.`)
      else {
        useUi.getState().set({ tool: { kind: 'calibrate', points: [] } })
        toast("This DXF doesn't say what units it uses. Set the scale: click two points you know the distance between.")
      }
    } catch (e) {
      toast((e as Error).message, 'error')
    } finally {
      useUi.getState().set({ busy: null })
    }
    return
  }
  const { add } = useAssets.getState()
  let imageBlob: Blob = file
  let sourceAssetId: string | undefined
  try {
    if (file.type === 'application/pdf' || lower.endsWith('.pdf')) {
      const { blob, pages } = await renderPdfPage(file, pdfPage)
      imageBlob = blob
      sourceAssetId = add({ name: file.name, type: 'application/pdf', blob: file })
      if (pages > 1) toast(`This PDF has ${pages} pages. Using page ${pdfPage}; you can pick another page in the floor plan panel.`)
    }
    const { w, h } = await imageSize(imageBlob)
    const assetId = add({ name: sourceAssetId ? file.name.replace(/\.pdf$/i, '') + `-p${pdfPage}.png` : file.name, type: imageBlob.type || 'image/png', blob: imageBlob })
    const data = usePlan.getState().data
    const layout = data.layouts.find((l) => l.id === useUi.getState().layoutId) ?? data.layouts[0]
    const roomW = layoutBounds({ ...layout, background: undefined, tables: [], fixtures: [] }).maxX || 20000
    const mmPerPx = Math.max(roomW, 10000) / w
    const bg: Background = {
      assetId,
      sourceAssetId,
      sourceName: file.name,
      pxWidth: w,
      pxHeight: h,
      mmPerPx,
      calibrated: false,
      x: 0,
      y: 0,
      rotation: 0,
      opacity: 0.85,
      locked: true,
    }
    mutateLayout((l) => {
      l.background = bg
      // The plan itself shows the walls; drop the placeholder rectangle room.
      if (l.tables.length === 0 && l.fixtures.length === 0) l.room.outline = []
    })
    requestAnimationFrame(() => fitTo({ minX: 0, minY: 0, maxX: w * mmPerPx, maxY: h * mmPerPx }))
    useUi.getState().set({ tool: { kind: 'calibrate', points: [] } })
    toast('Now set the scale: click two points on the plan whose real distance you know (e.g. both ends of a wall).')
  } catch (e) {
    toast((e as Error).message || 'Could not open that floor plan.', 'error')
  }
}

export async function changePdfPage(page: number) {
  const data = usePlan.getState().data
  const layout = data.layouts.find((l) => l.id === useUi.getState().layoutId) ?? data.layouts[0]
  const bg = layout.background
  if (!bg?.sourceAssetId) return
  const src = useAssets.getState().assets[bg.sourceAssetId]
  if (!src) return
  const { blob } = await renderPdfPage(src.blob, page)
  const { w, h } = await imageSize(blob)
  const assetId = useAssets.getState().add({ name: `${bg.sourceName}-p${page}.png`, type: 'image/png', blob })
  // Keep the real-world size of the page the same: scale mmPerPx by pixel ratio.
  mutateLayout((l) => {
    if (!l.background) return
    l.background.mmPerPx = (l.background.mmPerPx * l.background.pxWidth) / w
    l.background.assetId = assetId
    l.background.pxWidth = w
    l.background.pxHeight = h
  })
}
