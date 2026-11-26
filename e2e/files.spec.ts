import { expect, test } from '@playwright/test'
import { readFileSync } from 'node:fs'

const SHOTS = process.env.SHOTS_DIR

/** A tiny generated floor plan: 1000×600 px white PNG with a dark border, made in the browser. */
async function makePng(page: import('@playwright/test').Page): Promise<Buffer> {
  const b64 = await page.evaluate(() => {
    const c = document.createElement('canvas')
    c.width = 1000
    c.height = 600
    const g = c.getContext('2d')!
    g.fillStyle = '#fff'
    g.fillRect(0, 0, 1000, 600)
    g.strokeStyle = '#333'
    g.lineWidth = 8
    g.strokeRect(50, 50, 900, 500)
    g.fillStyle = '#888'
    g.fillRect(450, 50, 100, 60) // "stage"
    return c.toDataURL('image/png').split(',')[1]
  })
  return Buffer.from(b64, 'base64')
}

test('floor plan upload, calibration, fixture, import, save & reopen', async ({ page }) => {
  // Force the download fallback (no File System Access API) so we can capture the file.
  await page.addInitScript(() => {
    delete (window as unknown as Record<string, unknown>).showSaveFilePicker
  })
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto('/')
  await page.getByRole('dialog', { name: 'Welcome to Seat Planner' }).getByRole('button', { name: 'Close' }).click()

  // Upload floor plan.
  const png = await makePng(page)
  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: 'Upload floor plan' }).click()
  await (await chooser).setFiles({ name: 'hall.png', mimeType: 'image/png', buffer: png })
  await expect(page.getByText('Set scale: click the FIRST point')).toBeVisible()

  // Calibrate: click the two ends of the top wall (px 50 → 950 in the image), say it's 18 m.
  const canvas = page.locator('.canvas-wrap canvas').last()
  const box = (await canvas.boundingBox())!
  // The image is fitted in view; find its screen rect via the stage transform.
  const tf = await page.evaluate(() => {
    const v = (window as unknown as { __seatView: { getState(): { x: number; y: number; scale: number } } }).__seatView.getState()
    return { x: v.x, y: v.y, s: v.scale }
  })
  const mmPerPx = 20000 / 1000
  const sx = (px: number) => box.x + tf.x + px * mmPerPx * tf.s
  const sy = (py: number) => box.y + tf.y + py * mmPerPx * tf.s
  await page.mouse.click(sx(50), sy(300))
  await page.mouse.click(sx(950), sy(300))
  const dlg = page.getByRole('dialog', { name: /How far apart/ })
  await expect(dlg).toBeVisible()
  await dlg.getByLabel('Real distance').fill('18m')
  await expect(dlg.getByText(/about 20 m wide/)).toBeVisible()
  await dlg.getByRole('button', { name: 'Set scale' }).click()
  await expect(page.getByText('Scale not set yet')).toHaveCount(0)

  // Place a reception desk.
  await page.getByRole('button', { name: 'Reception desk' }).click()
  await page.mouse.click(box.x + box.width * 0.5, box.y + box.height * 0.7)
  await expect(page.getByRole('textbox', { name: 'Label' })).toHaveValue('Reception desk')

  // Place a table so the "Table" column can seat someone.
  await page.getByRole('button', { name: /1\.8 m Round/ }).click()
  await page.mouse.click(box.x + box.width * 0.35, box.y + box.height * 0.5)
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/5-floorplan.png` })

  // Import guests by pasting spreadsheet rows.
  await page.getByRole('tab', { name: 'Seating' }).click()
  await page.getByRole('button', { name: 'Paste / import list' }).click()
  await page.locator('textarea.paste').fill('Name\tSide\tDietary\tRSVP\tTable\nAunty May\tBride\tVegetarian\tYes\t1\nUncle Lim\tGroom\t\tNo\t\nAh Beng\tGroom\tHalal\tYes\t\n')
  await page.getByRole('button', { name: 'Continue' }).click()
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/6-import.png` })
  await page.getByRole('button', { name: /Add 3 guests/ }).click()
  await page.getByRole('tab', { name: /All/ }).click()
  await expect(page.locator('.guest')).toHaveCount(3)
  await expect(page.locator('.guest', { hasText: 'Aunty May' }).locator('.g-table')).toHaveText('1')

  // Save the plan file (download fallback) and reopen it in a fresh browser storage.
  const dl = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download' }).click()
  const file = await dl
  expect(file.suggestedFilename()).toMatch(/\.seatplan$/)
  const path = await file.path()
  const bytes = readFileSync(path)

  await page.evaluate(() => indexedDB.deleteDatabase('seat-planner'))
  await page.reload()
  await page.getByRole('dialog', { name: 'Welcome to Seat Planner' }).getByRole('button', { name: 'Close' }).click()
  await page.getByRole('tab', { name: 'Seating' }).click()
  await page.getByRole('tab', { name: /All/ }).click()
  await expect(page.locator('.guest')).toHaveCount(0)

  const chooser2 = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: 'Open…', exact: true }).click()
  await (await chooser2).setFiles({ name: file.suggestedFilename(), mimeType: 'application/zip', buffer: bytes })
  await page.getByRole('tab', { name: 'Seating' }).click()
  await page.getByRole('tab', { name: /All/ }).click()
  await expect(page.locator('.guest')).toHaveCount(3)
  await page.getByRole('tab', { name: 'Design' }).click()
  await expect(page.getByText('hall.png')).toBeVisible()
  await expect(page.getByText('Scale not set yet')).toHaveCount(0)
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/7-reopened.png` })

  // Spreadsheet export downloads.
  await page.getByRole('button', { name: 'Export / Print' }).click()
  const x = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download .xlsx' }).click()
  expect((await x).suggestedFilename()).toMatch(/\.xlsx$/)
  const p = page.waitForEvent('download')
  await page.getByRole('button', { name: 'With names' }).click()
  expect((await p).suggestedFilename()).toMatch(/\.png$/)

  expect(errors).toEqual([])
})
