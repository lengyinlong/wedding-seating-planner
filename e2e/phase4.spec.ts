import { expect, test, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'

const SHOTS = process.env.SHOTS_DIR

/** A minimal DXF: a 20 m × 15 m room drawn in metres ($INSUNITS = 6) plus one pillar. */
const DXF = [
  '0', 'SECTION', '2', 'HEADER', '9', '$INSUNITS', '70', '6', '0', 'ENDSEC',
  '0', 'SECTION', '2', 'ENTITIES',
  '0', 'LWPOLYLINE', '8', '0', '90', '4', '70', '1',
  '10', '0', '20', '0', '10', '20', '20', '0', '10', '20', '20', '15', '10', '0', '20', '15',
  '0', 'CIRCLE', '8', '0', '10', '10', '20', '7.5', '40', '0.4',
  '0', 'ENDSEC', '0', 'EOF',
].join('\n')

async function view(page: Page) {
  return page.evaluate(() => (window as unknown as { __seatView: { getState(): { x: number; y: number; scale: number } } }).__seatView.getState())
}

test('wizard, sample wedding, DXF, straightened photo, embedded PNG, venue template', async ({ page }) => {
  await page.addInitScript(() => {
    delete (window as unknown as Record<string, unknown>).showSaveFilePicker
  })
  page.on('dialog', (d) => d.accept())
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto('/')

  // --- First-run wizard: new plan with a known room size.
  const wiz = page.getByRole('dialog', { name: 'Welcome to Seat Planner' })
  await expect(wiz).toBeVisible()
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/p4-1-welcome.png` })
  await wiz.getByRole('button', { name: /Start a new plan/ }).click()
  const start = page.getByRole('dialog', { name: 'Start your plan' })
  await start.getByLabel('Your names').fill('Mei & Daniel')
  await start.getByRole('button', { name: 'Next' }).click()
  await start.getByRole('button', { name: 'Next' }).click() // default: I know the room size (20 × 15 m)
  await start.getByRole('radio', { name: /Western rounds/ }).click()
  await start.getByLabel('About how many guests?').fill('120')
  await start.getByLabel('About how many guests?').blur()
  await start.getByLabel(/Also plan a ceremony/).check()
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/p4-2-wizard-style.png` })
  await start.getByRole('button', { name: 'Create my plan' }).click()
  await expect(page.getByLabel('Wedding name')).toHaveValue('Mei & Daniel')
  await expect(page.getByRole('tab', { name: /Ceremony/ })).toBeVisible()
  await page.getByRole('tab', { name: /Reception/ }).click()
  await expect(page.getByText(/Tables\s*\d+/).first()).toBeVisible()
  await page.getByRole('tab', { name: 'Programme' }).click()
  await expect(page.getByRole('button', { name: /Reception/ })).toBeVisible()
  await page.getByRole('tab', { name: 'Design' }).click()

  // --- DXF: loads to scale with no calibration needed.
  let chooser = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: 'Upload floor plan' }).click()
  await (await chooser).setFiles({ name: 'hall.dxf', mimeType: 'application/dxf', buffer: Buffer.from(DXF) })
  await expect(page.getByText(/CAD drawing loaded to scale \(units: metres\)/)).toBeVisible()
  await expect(page.getByText('Scale not set yet')).toHaveCount(0)
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/p4-3-dxf.png` })

  // --- Photo at an angle: draw a skewed rectangle and straighten it.
  const skewed = await page.evaluate(() => {
    const c = document.createElement('canvas')
    c.width = 1200
    c.height = 800
    const g = c.getContext('2d')!
    g.fillStyle = '#fff'
    g.fillRect(0, 0, 1200, 800)
    g.strokeStyle = '#222'
    g.lineWidth = 10
    g.beginPath()
    g.moveTo(200, 150)
    g.lineTo(1000, 100)
    g.lineTo(1100, 700)
    g.lineTo(100, 650)
    g.closePath()
    g.stroke()
    return c.toDataURL('image/png').split(',')[1]
  })
  chooser = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: 'Replace' }).click()
  await (await chooser).setFiles({ name: 'photo.png', mimeType: 'image/png', buffer: Buffer.from(skewed, 'base64') })
  await page.keyboard.press('Escape') // skip the 2-point calibration; straighten instead
  await page.getByRole('button', { name: /Straighten it/ }).click()
  const box = (await page.locator('.canvas-wrap canvas').last().boundingBox())!
  const v = await view(page)
  const mmPerPx = 20000 / 1200 // initial placement: image spans the 20 m room width
  const at = (px: number, py: number) => [box.x + v.x + px * mmPerPx * v.scale, box.y + v.y + py * mmPerPx * v.scale] as const
  for (const [px, py] of [
    [200, 150],
    [1000, 100],
    [1100, 700],
    [100, 650],
  ])
    await page.mouse.click(...at(px, py))
  const dlg = page.getByRole('dialog', { name: 'How big is the room?' })
  await dlg.getByLabel('Width (top edge)').fill('24m')
  await dlg.getByLabel('Length (side edge)').fill('16m')
  await dlg.getByLabel('Length (side edge)').blur()
  await dlg.getByRole('button', { name: 'Straighten' }).click()
  await expect(page.getByText(/Photo straightened and set to scale/)).toBeVisible()
  await expect(page.getByText('384 m²')).toBeVisible() // room is now exactly 24 × 16 m
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/p4-4-straightened.png` })

  // --- PNG with embedded plan data → re-open it.
  await page.getByRole('button', { name: 'Export / Print' }).click()
  await page.getByLabel('Include editable plan data').check()
  let dl = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Layout only' }).click()
  const pngPath = await (await dl).path()
  // Venue template from the same dialog.
  await page.getByRole('button', { name: /as a venue template/ }).click()
  await page.getByRole('dialog', { name: 'Save as a venue template' }).getByLabel('Venue name').fill('Grand Ballroom')
  dl = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Save template' }).click()
  const venue = await dl
  expect(venue.suggestedFilename()).toBe('Grand-Ballroom.seatvenue')
  const venuePath = await venue.path()

  // Wipe, then re-open the picture as a plan.
  await page.evaluate(() => indexedDB.deleteDatabase('seat-planner'))
  await page.reload()
  await page.getByRole('dialog', { name: 'Welcome to Seat Planner' }).getByRole('button', { name: 'Close' }).click()
  chooser = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: 'Open…', exact: true }).click()
  await (await chooser).setFiles({ name: 'plan.png', mimeType: 'image/png', buffer: readFileSync(pngPath) })
  await expect(page.getByLabel('Wedding name')).toHaveValue('Mei & Daniel')

  // Venue template → add as a layout.
  chooser = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: 'Open…', exact: true }).click()
  await (await chooser).setFiles({ name: 'Grand-Ballroom.seatvenue', mimeType: 'application/zip', buffer: readFileSync(venuePath) })
  await page.getByRole('button', { name: /Add it to my current plan/ }).click()
  await expect(page.getByRole('tab', { name: /Grand Ballroom/ })).toBeVisible()

  // --- Sample wedding from the wizard (via New).
  await page.getByRole('button', { name: 'New', exact: true }).click()
  await page.getByRole('button', { name: /Explore a sample wedding/ }).click()
  await expect(page.getByLabel('Wedding name')).toHaveValue('Sample: Mei & Daniel')
  await page.getByRole('tab', { name: 'Seating' }).click()
  await page.getByRole('tab', { name: /Reception/ }).click()
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/p4-5-sample.png` })

  expect(errors).toEqual([])
})

test('works offline after the first visit (PWA)', async ({ page, context, baseURL }) => {
  test.skip(!process.env.PREVIEW, 'Needs the production build (npm run build && npx vite preview)')
  await page.goto(baseURL!)
  await page.evaluate(() => navigator.serviceWorker.ready)
  await page.reload()
  await context.setOffline(true)
  await page.reload()
  // The whole app (and the saved plan) loads with no network at all.
  await expect(page.getByRole('tab', { name: 'Design' })).toBeVisible()
  await expect(page.getByLabel('Wedding name')).toHaveValue('Our Wedding')
  await context.setOffline(false)
})
