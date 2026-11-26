import { describe, expect, it } from 'vitest'
import { readBundle, writeBundle } from './bundle'
import { newGuest, newWedding } from '../model/factory'

describe('.seatplan bundle', () => {
  it('round-trips plan data and floor plan assets losslessly', async () => {
    const w = newWedding('Mei & Daniel')
    w.guests.push(newGuest('陈大文', { dietary: 'Vegetarian' }))
    w.layouts[0].background = {
      assetId: 'img1',
      sourceName: 'hall.png',
      pxWidth: 100,
      pxHeight: 50,
      mmPerPx: 200,
      calibrated: true,
      x: 0,
      y: 0,
      rotation: 0,
      opacity: 0.8,
      locked: true,
    }
    const bytes = new Uint8Array([137, 80, 78, 71, 1, 2, 3])
    const assets = { img1: { name: 'hall.png', type: 'image/png', blob: new Blob([bytes], { type: 'image/png' }) }, unused: { name: 'x', type: 'image/png', blob: new Blob([]) } }
    const blob = await writeBundle(w, assets)
    const back = await readBundle(blob)
    expect(back.data).toEqual(w)
    expect(Object.keys(back.assets)).toEqual(['img1'])
    expect(new Uint8Array(await back.assets.img1.blob.arrayBuffer())).toEqual(bytes)
  })
  it('rejects files that are not plans', async () => {
    await expect(readBundle(new Blob(['hello']))).rejects.toThrow(/not a seating plan/)
  })
})
