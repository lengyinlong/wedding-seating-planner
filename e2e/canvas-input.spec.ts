import { expect, test, type Page } from '@playwright/test'

const view = (page: Page) => page.evaluate(() => {
  const v = (window as unknown as { __seatView: { getState: () => { x: number; y: number; scale: number } } }).__seatView.getState()
  return { x: v.x, y: v.y, scale: v.scale }
})

/** Screen centre of the first table on the canvas. */
const firstTable = (page: Page) =>
  page.evaluate(() => {
    const K = (window as unknown as { Konva: { stages: { find: (f: (n: { id: () => string; name: () => string; getType: () => string }) => boolean) => { getClientRect: () => { x: number; y: number; width: number; height: number } }[]; container: () => HTMLElement }[] } }).Konva
    const st = K.stages[0]
    const g = st.find((n) => n.getType() === 'Group' && !!n.id() && n.name() !== 'fixture')[0]
    const r = g.getClientRect()
    const c = st.container().getBoundingClientRect()
    return { x: c.left + r.x + r.width / 2, y: c.top + r.y + r.height / 2 }
  })

test('scroll pans, ctrl+scroll zooms, right-click menu works', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto('/')
  await page.getByRole('dialog', { name: 'Welcome to Seat Planner' }).getByRole('button', { name: 'Close' }).click()
  await page.getByRole('button', { name: 'Generate a layout…' }).click()
  const gen = page.getByRole('dialog', { name: /Generate a layout/ })
  await gen.getByRole('radio', { name: /Chinese banquet/ }).click()
  await gen.getByLabel('Guests').fill('50')
  await gen.getByLabel('Guests').blur()
  await gen.getByRole('button', { name: 'Create layout' }).click()

  const canvas = page.locator('.canvas-wrap')
  const box = (await canvas.boundingBox())!
  await page.mouse.move(box.x + 40, box.y + box.height - 60)
  await page.waitForTimeout(300)

  // Plain scroll pans vertically, scale unchanged.
  let before = await view(page)
  await page.mouse.wheel(0, 100)
  await expect.poll(async () => (await view(page)).y).toBeCloseTo(before.y - 100, 0)
  expect((await view(page)).scale).toBe(before.scale)

  // Shift + scroll pans horizontally.
  before = await view(page)
  await page.keyboard.down('Shift')
  await page.mouse.wheel(0, 100)
  await page.keyboard.up('Shift')
  await expect.poll(async () => (await view(page)).x).toBeCloseTo(before.x - 100, 0)

  // Ctrl + scroll zooms.
  before = await view(page)
  await page.keyboard.down('Control')
  await page.mouse.wheel(0, -100)
  await page.keyboard.up('Control')
  await expect.poll(async () => (await view(page)).scale).toBeGreaterThan(before.scale)

  // Right-click empty floor: canvas menu.
  await page.getByRole('button', { name: 'Fit' }).click()
  await page.mouse.click(box.x + 15, box.y + box.height - 50, { button: 'right' })
  const menu = page.locator('.ctx-menu').first()
  await expect(menu.getByRole('menuitem', { name: /Select all/ })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(menu).toBeHidden()

  // Right-click a table: selects it, then Duplicate via the menu.
  const countTables = () => page.evaluate(() => (window as unknown as { Konva: { stages: { find: (f: (n: { id: () => string; name: () => string; getType: () => string }) => boolean) => unknown[] }[] } }).Konva.stages[0].find((n) => n.getType() === 'Group' && !!n.id() && n.name() !== 'fixture').length)
  const n0 = await countTables()
  const t = await firstTable(page)
  await page.mouse.click(t.x, t.y, { button: 'right' })
  await expect(menu.getByRole('menuitem', { name: 'Copy' })).toBeVisible()
  await menu.getByRole('menuitem', { name: 'Duplicate' }).click()
  await expect.poll(countTables).toBe(n0 + 1)

  // Copy, then paste at a spot on the floor.
  await page.keyboard.press('Control+c')
  await page.mouse.click(box.x + 15, box.y + box.height - 50, { button: 'right' })
  await menu.getByRole('menuitem', { name: 'Paste here' }).click()
  await expect.poll(countTables).toBe(n0 + 2)

  // Select all, then the Align submenu is offered.
  await page.keyboard.press('Control+a')
  await page.mouse.click(t.x, t.y, { button: 'right' })
  await menu.getByRole('menuitem', { name: 'Align' }).hover()
  await expect(page.getByRole('menuitem', { name: 'Space evenly across' })).toBeVisible()
  expect(errors).toEqual([])
})
