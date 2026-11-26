import { apply, homography, orderCorners } from '../model/homography'
import type { Pt } from '../model/geometry'
import { mutateLayout, toast, useAssets, usePlan, useUi } from '../store/store'
import { fitTo } from '../canvas/view'
import { rectOutline } from '../model/factory'

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((res, rej) => {
    const i = new Image()
    i.onload = () => res(i)
    i.onerror = () => rej(new Error('Could not read the floor plan image.'))
    i.src = url
  })
}

/**
 * Straighten a photo of a floor plan: `cornersPx` are the room's four corners in image pixels,
 * `widthMm`/`lengthMm` the real size of the room. Produces a top-down image at a known scale
 * with a small margin around the room.
 */
export async function warpToRect(img: HTMLImageElement, cornersPx: Pt[], widthMm: number, lengthMm: number, maxPx = 3000) {
  const margin = 0.08
  const totalW = widthMm * (1 + 2 * margin)
  const totalH = lengthMm * (1 + 2 * margin)
  const mmPerPx = Math.max(totalW, totalH) / maxPx
  const W = Math.round(totalW / mmPerPx)
  const Hh = Math.round(totalH / mmPerPx)
  const mx = (widthMm * margin) / mmPerPx
  const my = (lengthMm * margin) / mmPerPx
  const rw = widthMm / mmPerPx
  const rh = lengthMm / mmPerPx
  const dst = [
    { x: mx, y: my },
    { x: mx + rw, y: my },
    { x: mx + rw, y: my + rh },
    { x: mx, y: my + rh },
  ]
  // Map output pixels back into the source photo.
  const h = homography(dst, orderCorners(cornersPx))

  const src = document.createElement('canvas')
  src.width = img.naturalWidth
  src.height = img.naturalHeight
  const sctx = src.getContext('2d')!
  sctx.drawImage(img, 0, 0)
  const sdata = sctx.getImageData(0, 0, src.width, src.height).data
  const out = document.createElement('canvas')
  out.width = W
  out.height = Hh
  const octx = out.getContext('2d')!
  const odata = octx.createImageData(W, Hh)
  const sw = src.width
  const sh = src.height
  for (let y = 0; y < Hh; y++) {
    for (let x = 0; x < W; x++) {
      const p = apply(h, { x: x + 0.5, y: y + 0.5 })
      const o = (y * W + x) * 4
      const fx = p.x - 0.5
      const fy = p.y - 0.5
      const x0 = Math.floor(fx)
      const y0 = Math.floor(fy)
      if (x0 < 0 || y0 < 0 || x0 + 1 >= sw || y0 + 1 >= sh) {
        odata.data[o] = odata.data[o + 1] = odata.data[o + 2] = 255
        odata.data[o + 3] = 255
        continue
      }
      const ax = fx - x0
      const ay = fy - y0
      const i00 = (y0 * sw + x0) * 4
      const i10 = i00 + 4
      const i01 = i00 + sw * 4
      const i11 = i01 + 4
      for (let c = 0; c < 4; c++) {
        const top = sdata[i00 + c] * (1 - ax) + sdata[i10 + c] * ax
        const bot = sdata[i01 + c] * (1 - ax) + sdata[i11 + c] * ax
        odata.data[o + c] = top * (1 - ay) + bot * ay
      }
    }
  }
  octx.putImageData(odata, 0, 0)
  const blob = await new Promise<Blob>((res, rej) => out.toBlob((b) => (b ? res(b) : rej(new Error('Could not save the straightened image'))), 'image/jpeg', 0.9))
  return { blob, pxWidth: W, pxHeight: Hh, mmPerPx, roomOrigin: { x: mx * mmPerPx, y: my * mmPerPx } }
}

/** Apply perspective correction to the active layout's floor plan. Corner points are in room (mm) space. */
export async function straightenFloorPlan(cornersWorld: Pt[], widthMm: number, lengthMm: number) {
  const data = usePlan.getState().data
  const layout = data.layouts.find((l) => l.id === useUi.getState().layoutId) ?? data.layouts[0]
  const bg = layout.background
  if (!bg) return
  const url = useAssets.getState().urls[bg.assetId]
  if (!url) return
  useUi.getState().set({ busy: 'Straightening the photo…' })
  try {
    await new Promise((r) => setTimeout(r, 30))
    const img = await loadImage(url)
    // world (mm) -> image px (background is not rotated by this app)
    const px = cornersWorld.map((p) => ({ x: (p.x - bg.x) / bg.mmPerPx, y: (p.y - bg.y) / bg.mmPerPx }))
    const r = await warpToRect(img, px, widthMm, lengthMm)
    const assetId = useAssets.getState().add({ name: bg.sourceName.replace(/\.\w+$/, '') + '-straightened.jpg', type: 'image/jpeg', blob: r.blob })
    mutateLayout((l) => {
      l.background = { ...bg, assetId, pxWidth: r.pxWidth, pxHeight: r.pxHeight, mmPerPx: r.mmPerPx, calibrated: true, x: -r.roomOrigin.x, y: -r.roomOrigin.y, rotation: 0 }
      l.room.outline = rectOutline(widthMm, lengthMm)
    })
    requestAnimationFrame(() => fitTo({ minX: -r.roomOrigin.x, minY: -r.roomOrigin.y, maxX: widthMm + r.roomOrigin.x, maxY: lengthMm + r.roomOrigin.y }))
    toast('Photo straightened and set to scale. The room outline now matches its corners.')
  } catch (e) {
    toast((e as Error).message, 'error')
  } finally {
    useUi.getState().set({ busy: null })
  }
}
