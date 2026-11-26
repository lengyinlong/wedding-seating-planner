import { expect, test } from '@playwright/test'
import JSZip from 'jszip'
import { readFileSync } from 'node:fs'

const SHOTS = process.env.SHOTS_DIR

test('programme, drawer, and offline day-of sheets', async ({ page, context }) => {
  page.on('dialog', (d) => d.accept())
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto('/')
  await page.getByRole('dialog', { name: 'Welcome to Seat Planner' }).getByRole('button', { name: 'Close' }).click()

  // A seated guest + a banquet so the receptionist sheet has something to find.
  await page.getByRole('button', { name: 'Generate a layout…' }).click()
  await page.getByRole('dialog').getByLabel('Guests').fill('40')
  await page.getByRole('dialog').getByLabel('Guests').blur()
  await page.getByRole('button', { name: 'Create layout' }).click()
  await page.getByRole('tab', { name: 'Seating' }).click()
  await page.getByPlaceholder(/Aunty May/).fill('陈美丽\nUncle Lim')
  await page.getByRole('button', { name: 'Add', exact: true }).click()
  await page.getByRole('button', { name: /Auto-seat/ }).click()
  await page.getByRole('dialog').getByLabel(/haven't replied/).check()
  await page.getByRole('dialog').getByRole('button', { name: /Seat 2 guests/ }).click()

  // Programme from template.
  await page.getByRole('tab', { name: 'Programme' }).click()
  await page.getByRole('button', { name: 'Chinese wedding dinner' }).click()
  const rows = page.locator('.item-row')
  await expect(rows.first().locator('.item-time b')).toHaveText('19:00')
  await expect(rows.nth(1).locator('.item-time b')).toHaveText('20:00')
  // Change the first duration: everything after shifts.
  await rows.first().getByLabel('Duration in minutes').fill('45')
  await expect(rows.nth(1).locator('.item-time b')).toHaveText('19:45')
  // Pin the yam seng toast and add a person to it.
  const toast = rows.nth(7) // "Yam seng toast" in the Chinese dinner template
  await expect(toast.locator('.item-title')).toHaveValue(/Yam seng/)
  await toast.locator('input[aria-label="Add person responsible"]').fill('Best man')
  await toast.locator('input[aria-label="Add person responsible"]').press('Enter')
  await expect(page.getByText('Best man').first()).toBeVisible()
  // Date = today so now/next is live.
  const today = new Date()
  const iso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`
  await page.getByLabel('Date').fill(iso)
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/p3-1-programme.png` })

  // Drawer from another mode.
  await page.getByRole('tab', { name: 'Design' }).click()
  await page.getByRole('button', { name: 'Order of service' }).click()
  await expect(page.getByRole('complementary', { name: 'Order of service' }).getByText('Yam seng toast')).toBeVisible()
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/p3-2-drawer.png` })
  await page.getByRole('complementary', { name: 'Order of service' }).getByRole('button', { name: 'Close' }).click()

  // Day-of: guest finder + sheets.
  await page.getByRole('tab', { name: 'Day-of' }).click()
  await page.getByLabel('Guest name').fill('陈')
  await expect(page.locator('ul.finder li').first()).toContainText('Reception: Table')
  const dl = page.waitForEvent('download')
  await page.getByRole('button', { name: /Download \d+ sheets/ }).click()
  const file = await dl
  expect(file.suggestedFilename()).toMatch(/\.zip$/)
  await expect(page.getByRole('tab', { name: 'Day-of' })).toHaveAttribute('aria-selected', 'true')
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/p3-3-dayof.png` })

  const zip = await JSZip.loadAsync(readFileSync(await file.path()))
  const names = Object.keys(zip.files)
  expect(names.some((n) => n.includes('Best-man'))).toBe(true)
  expect(names.some((n) => n.includes('reception-desk'))).toBe(true)

  // Open the receptionist sheet completely offline and search.
  const reception = await zip.file(names.find((n) => n.includes('reception-desk'))!)!.async('string')
  const sheet = await context.newPage()
  await context.setOffline(true)
  await sheet.setContent(reception)
  await sheet.getByLabel('Guest name').fill('uncle')
  await expect(sheet.locator('.g')).toHaveCount(1)
  await expect(sheet.locator('.g .s')).toContainText('Reception: Table')
  await sheet.getByRole('button', { name: 'Floor plan' }).click()
  await expect(sheet.locator('.map img')).toBeVisible()
  if (SHOTS) await sheet.screenshot({ path: `${SHOTS}/p3-4-reception-sheet.png` })

  // Best man's sheet stars his item and shows the live strip (date is today).
  const bm = await zip.file(names.find((n) => n.includes('Best-man'))!)!.async('string')
  await sheet.setContent(bm)
  await expect(sheet.locator('.item.mine')).toHaveCount(1)
  await expect(sheet.locator('.item.mine')).toContainText('Yam seng')
  await expect(sheet.locator('.yours')).toContainText('Your parts (1)')
  if (SHOTS) await sheet.screenshot({ path: `${SHOTS}/p3-5-bestman-sheet.png` })
  await context.setOffline(false)

  expect(errors).toEqual([])
})
