import { expect, test } from '@playwright/test'

const SHOTS = process.env.SHOTS_DIR

test('display settings, panels, full screen, shortcuts, guest grid and template', async ({ page }) => {
  test.setTimeout(60_000)
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto('/')
  await page.getByRole('dialog', { name: 'Welcome to Seat Planner' }).getByRole('button', { name: 'Close' }).click()
  const html = page.locator('html')

  // Display & accessibility.
  await page.getByRole('button', { name: 'Display and accessibility' }).click()
  const dlg = page.getByRole('dialog', { name: 'Display & accessibility' })
  await dlg.getByRole('radio', { name: /Dark/ }).click()
  await expect(html).toHaveAttribute('data-theme', 'dark')
  await dlg.getByRole('radio', { name: /Larger/ }).click()
  await expect(html).toHaveCSS('font-size', '19.5px')
  await dlg.getByText('Atkinson Hyperlegible', { exact: true }).click()
  await expect.poll(() => page.evaluate(() => getComputedStyle(document.body).fontFamily)).toContain('Atkinson')
  await dlg.getByLabel('Colourblind-friendly mode').check()
  await expect(html).toHaveAttribute('data-cb', 'on')
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/a11y-1-display-dark.png` })
  await dlg.getByRole('button', { name: 'Done' }).click()

  // Settings persist across reloads.
  await page.reload()
  const welcome = page.getByRole('dialog', { name: 'Welcome to Seat Planner' })
  await welcome.getByRole('button', { name: 'Close' }).click({ timeout: 5000 }).catch(() => {})
  await expect(html).toHaveAttribute('data-theme', 'dark')
  await expect(html).toHaveAttribute('data-cb', 'on')

  // Nothing on screen renders below 13px at standard size.
  await page.getByRole('button', { name: 'Display and accessibility' }).click()
  await page.getByRole('radio', { name: /Standard/ }).first().click()
  await page.keyboard.press('Escape')
  const tiny = await page.evaluate(() =>
    [...document.querySelectorAll('body *')]
      .filter((el) => el.childNodes.length && [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim()) && (el as HTMLElement).offsetParent)
      .map((el) => ({ t: el.textContent!.trim().slice(0, 30), s: parseFloat(getComputedStyle(el).fontSize) }))
      .filter((x) => x.s < 13),
  )
  expect(tiny).toEqual([])

  // Panels: hide with the button and shortcut, show again.
  const left = page.getByRole('complementary', { name: 'Design tools' })
  await expect(left).toBeVisible()
  await page.getByRole('button', { name: 'Left panel' }).click()
  await expect(left).toBeHidden()
  await page.keyboard.press('Control+[')
  await expect(left).toBeVisible()
  await page.keyboard.press('Control+.')
  await expect(left).toBeHidden()
  await expect(page.getByRole('complementary', { name: 'Details' })).toBeHidden()
  await page.keyboard.press('Control+.')
  await expect(left).toBeVisible()

  // Resize with the keyboard, clamped to the max width.
  const sep = page.getByRole('separator', { name: 'Resize design tools' })
  await sep.focus()
  for (let i = 0; i < 20; i++) await page.keyboard.press('Shift+ArrowRight')
  await expect(sep).toHaveAttribute('aria-valuenow', '480')
  await sep.dblclick({ position: { x: 5, y: 30 } })
  await expect(sep).toHaveAttribute('aria-valuenow', '290')

  // Full screen (immersive): top bar hidden, Esc leaves.
  await page.locator('.canvas-wrap').click({ position: { x: 5, y: 5 } })
  await page.keyboard.press('f')
  await expect(page.locator('.topbar')).toBeHidden()
  await expect(page.getByRole('button', { name: /Exit full screen/ })).toBeVisible()
  await page.getByRole('button', { name: /Exit full screen/ }).click()
  await expect(page.locator('.topbar')).toBeVisible()

  // Shortcut list for this OS; "?" opens it.
  await page.keyboard.press('Shift+?')
  const help = page.getByRole('dialog', { name: 'Help & shortcuts' })
  await expect(help.getByText('Ctrl+Shift+Z')).toBeVisible()
  await expect(help.getByText(/Showing Windows/)).toBeVisible()
  await help.getByRole('button', { name: 'Close' }).click()

  // Mode switching shortcut.
  await page.keyboard.press('Alt+2')
  await expect(page.getByRole('tab', { name: 'Seating' })).toHaveAttribute('aria-selected', 'true')

  // Guest grid: type, paste a block, add.
  await page.getByRole('button', { name: /Type in a table/ }).click()
  const grid = page.getByRole('dialog', { name: 'Type in your guests' })
  await grid.getByLabel('Row 1 Full name').fill('Aunty May')
  await grid.getByLabel('Row 1 Side').selectOption('Bride')
  await grid.getByLabel('Row 1 Group').fill('Family')
  await grid.getByLabel('Row 2 Full name').focus()
  await page.evaluate(() => {
    const dt = new DataTransfer()
    dt.setData('text/plain', 'John Tan\tTan family\tGroom\tFriends\tYes\nMary Tan\tTan family\tGroom\tFriends\tYes\n')
    document.activeElement!.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }))
  })
  await expect(grid.getByLabel('Row 3 Full name')).toHaveValue('Mary Tan')
  await expect(grid.getByLabel('Row 3 Side')).toHaveValue('Groom')
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/a11y-2-grid.png` })
  await grid.getByRole('button', { name: 'Add 3 guests' }).click()
  await expect(page.getByRole('heading', { name: /Guests \(3\)/ }).or(page.getByText('Guests (3)'))).toBeVisible()

  // Colourblind letters in the guest list.
  await expect(page.locator('.guest .g-dot.lettered', { hasText: 'B' }).first()).toBeVisible()

  // Template: download the Excel template, upload it back, every column recognised.
  await page.getByRole('button', { name: 'Paste / import list' }).click()
  const imp = page.getByRole('dialog', { name: /guests from a list/ })
  const [dl] = await Promise.all([page.waitForEvent('download'), imp.getByRole('button', { name: /Excel template/ }).click()])
  expect(dl.suggestedFilename()).toBe('guest-list-template.xlsx')
  const path = test.info().outputPath('guest-list-template.xlsx')
  await dl.saveAs(path)
  const chooser = page.waitForEvent('filechooser')
  await imp.getByRole('button', { name: /Upload CSV/ }).click()
  await (await chooser).setFiles(path)
  const selects = imp.locator('table.mapping select')
  await expect(selects).toHaveCount(13)
  const vals = await selects.evaluateAll((els) => (els as HTMLSelectElement[]).map((s) => s.value))
  expect(vals).toEqual(['name', 'household', 'side', 'group', 'rsvp', 'dietary', 'allergies', 'plusOnes', 'child', 'wheelchair', 'phone', 'table', 'notes'])
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/a11y-3-template.png` })
  expect(errors).toEqual([])
})
