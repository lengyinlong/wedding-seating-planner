import { expect, test } from '@playwright/test'

const SHOTS = process.env.SHOTS_DIR

const GUESTS = [
  'Name\tSide\tGroup\tHousehold\tRSVP\tDietary',
  ...Array.from({ length: 24 }, (_, i) => `Bride Fam ${i + 1}\tBride\tFamily\t${i < 4 ? 'Lim household' : ''}\tYes\t${i % 5 === 0 ? 'Vegetarian' : ''}`),
  ...Array.from({ length: 20 }, (_, i) => `Groom Work ${i + 1}\tGroom\tColleagues\t\tYes\t`),
  'Pending Pal\tGroom\tFriends\t\t\t',
].join('\n')

test('generate layouts, auto-seat, and smart re-import', async ({ page }) => {
  page.on('dialog', (d) => d.accept())
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto('/')
  await page.getByRole('dialog', { name: 'Welcome to Seat Planner' }).getByRole('button', { name: 'Close' }).click()

  // Chinese banquet for 300 in the default 20×15 m room → warns it doesn't all fit; use 100 instead.
  await page.getByRole('button', { name: 'Generate a layout…' }).click()
  const gen = page.getByRole('dialog', { name: /Generate a layout/ })
  await gen.getByRole('radio', { name: /Chinese banquet/ }).click()
  await gen.getByLabel('Guests').fill('300')
  await gen.getByLabel('Guests').blur()
  await expect(gen.getByText(/Only \d+ of \d+ tables fit/)).toBeVisible()
  await gen.getByLabel('Guests').fill('100')
  await gen.getByLabel('Guests').blur()
  await expect(gen.getByText(/Placed \d+ tables/)).toBeVisible()
  await gen.getByRole('button', { name: 'Create layout' }).click()
  await expect(page.getByText(/Spacing, exits and walls all look good/)).toBeVisible()
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/p2-1-banquet.png` })

  // Ceremony layout: theatre rows.
  await page.getByRole('button', { name: '+ Layout' }).click()
  await page.getByRole('dialog', { name: 'Add a layout' }).getByRole('button', { name: 'Add layout' }).click()
  const rows = page.getByRole('dialog', { name: /Add rows of chairs/ })
  await rows.getByLabel('Guests').fill('45')
  await rows.getByLabel('Guests').blur()
  await rows.getByRole('button', { name: 'Create layout' }).click()
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/p2-2-theatre.png` })

  // Guests in.
  await page.getByRole('tab', { name: 'Seating' }).click()
  await page.getByRole('button', { name: 'Paste / import list' }).click()
  await page.locator('textarea.paste').fill(GUESTS)
  await page.getByRole('button', { name: 'Continue' }).click()
  await page.getByRole('button', { name: /Add 45 guests/ }).click()

  // Auto-seat the ceremony.
  await page.getByRole('button', { name: /Auto-seat/ }).click()
  const as = page.getByRole('dialog', { name: /Auto-seat/ })
  await expect(as.getByText(/Will seat 44 guests/)).toBeVisible() // pending excluded
  await as.getByRole('button', { name: /Seat 44 guests/ }).click()
  await expect(page.getByText(/Auto-seated 44 guests/)).toBeVisible()
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/p2-3-autoseat-theatre.png` })

  // Reception: auto-seat too, with a keep-apart rule.
  await page.getByRole('tab', { name: /Reception/ }).click()
  await page.getByRole('tab', { name: /All/ }).click()
  await page.locator('.guest', { hasText: 'Groom Work 1' }).first().click()
  await page.getByPlaceholder('Type a name…').fill('Groom Work 2')
  await page.getByRole('button', { name: 'Keep apart' }).click()
  await page.keyboard.press('Escape')
  await page.locator('.canvas-wrap').click({ position: { x: 5, y: 5 } })
  await page.getByRole('button', { name: /Auto-seat/ }).click()
  await page.getByRole('dialog', { name: /Auto-seat/ }).getByRole('button', { name: /Seat 44 guests/ }).click()
  await expect(page.getByText(/Check-ups \(0\)/)).toBeVisible()
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/p2-4-autoseat-banquet.png` })

  // Undo returns to unseated.
  await page.locator('.undo-bar').getByRole('button', { name: 'Undo' }).click()
  await expect(page.getByRole('tab', { name: /To seat \(45\)/ })).toBeVisible() // includes the pending guest

  // Updated RSVP list: one renamed, one new, one RSVP change, some missing.
  const updated = ['Name\tRSVP', 'Bride Fam 1\tNo', 'Bride Fam 2\tYes', 'Groom Werk 3\tYes', 'Brand New\tYes'].join('\n')
  await page.getByRole('button', { name: 'Paste / import list' }).click()
  await page.locator('textarea.paste').fill(updated)
  await page.getByRole('button', { name: 'Continue' }).click()
  await page.getByRole('button', { name: 'Next: review changes' }).click()
  const rev = page.getByRole('dialog')
  await expect(rev.getByText(/3\s*matched/)).toBeVisible()
  await expect(rev.getByText(/matched “Groom Werk 3” by similar spelling/)).toBeVisible()
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/p2-5-merge.png` })
  await rev.getByRole('button', { name: 'Apply changes' }).click()
  await expect(page.getByText(/Guest list: added 1, updated 2/)).toBeVisible()

  expect(errors).toEqual([])
})
