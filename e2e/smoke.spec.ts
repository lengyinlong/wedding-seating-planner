import { expect, test } from '@playwright/test'

const SHOTS = process.env.SHOTS_DIR

test('design → seat → save round trip', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))

  await page.goto('/')
  await page.getByRole('dialog', { name: 'Welcome to Seat Planner' }).getByRole('button', { name: 'Close' }).click()
  await expect(page.getByRole('tab', { name: 'Design' })).toBeVisible()

  // Place three 1.8 m round tables.
  const canvas = page.locator('.canvas-wrap canvas').last()
  const box = (await canvas.boundingBox())!
  await page.getByRole('button', { name: /1\.8 m Round/ }).click()
  await page.keyboard.down('Shift')
  for (const [fx, fy] of [
    [0.3, 0.35],
    [0.5, 0.35],
    [0.7, 0.35],
  ])
    await page.mouse.click(box.x + box.width * fx, box.y + box.height * fy)
  await page.keyboard.up('Shift')
  await page.keyboard.press('Escape')

  // Add a stage and a screen.
  await page.getByRole('button', { name: 'Screen', exact: false }).first().click()
  await page.mouse.click(box.x + box.width * 0.5, box.y + box.height * 0.12)

  if (SHOTS) await page.screenshot({ path: `${SHOTS}/1-design.png` })

  // Seating: add guests and tap-to-seat.
  await page.getByRole('tab', { name: 'Seating' }).click()
  await page.getByPlaceholder(/Aunty May/).fill('Aunty May\nJohn Tan +1\n陈大文')
  await page.getByRole('button', { name: 'Add', exact: true }).click()
  await expect(page.locator('.guest')).toHaveCount(4)

  await page.locator('.guest', { hasText: 'Aunty May' }).click()
  await page.mouse.click(box.x + box.width * 0.3, box.y + box.height * 0.35)
  await page.locator('.guest', { hasText: '陈大文' }).click()
  await page.mouse.click(box.x + box.width * 0.5, box.y + box.height * 0.35)
  await expect(page.locator('.guest')).toHaveCount(2) // "To seat" list shrinks

  if (SHOTS) await page.screenshot({ path: `${SHOTS}/2-seating.png` })

  // Filter: only bride side -> no matches dims everyone, list empties.
  await page.getByRole('button', { name: /Filter/ }).click()
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/3-filters.png` })

  // Undo / redo work.
  await page.keyboard.press('Control+z')
  await expect(page.locator('.guest')).toHaveCount(3)
  await page.keyboard.press('Control+Shift+z')
  await expect(page.locator('.guest')).toHaveCount(2)

  // Reload: autosave restores the plan.
  await page.waitForTimeout(800)
  await page.reload()
  await page.getByRole('tab', { name: 'Seating' }).click()
  await page.getByRole('tab', { name: /All/ }).click()
  await expect(page.locator('.guest')).toHaveCount(4)

  // Export dialog opens.
  await page.getByRole('button', { name: 'Export / Print' }).click()
  await expect(page.getByRole('dialog', { name: 'Export & print' })).toBeVisible()
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/4-export.png` })

  expect(errors).toEqual([])
})
