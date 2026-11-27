import { test, expect, type Page } from '@playwright/test'

async function login(page: Page) {
  await page.goto('/admin/login')
  await page.fill('input[type=password]', 'test-pass')
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(/\/admin\/?$/)
}
async function openUnity(page: Page) {
  await page.goto('/admin/projects/p_unity')
  await expect(page.locator('.bc-grid > .bk').first()).toBeVisible()
}
const blockIds = (page: Page) => page.$$eval('.bc-grid > .bk', (l) => l.map((e) => (e as HTMLElement).dataset.id!))

test.describe('back-office', () => {
  test('mot de passe faux refusé', async ({ page }) => {
    await page.goto('/admin/login')
    await page.fill('input[type=password]', 'mauvais')
    await page.keyboard.press('Enter')
    await expect(page).toHaveURL(/login/)
  })

  test('les blocs de la trace Unity (avec vidéos) ne se chevauchent pas', async ({ page }) => {
    await login(page)
    await openUnity(page)
    await expect(page.locator('.bc-grid > .bk')).toHaveCount(23)
    const boxes = await page.$$eval('.bc-grid > .bk', (l) => l.map((e) => {
      const r = e.getBoundingClientRect()
      return { id: (e as HTMLElement).dataset.id, x: r.left, y: r.top + scrollY, w: r.width, h: r.height }
    }))
    const overlaps: string[] = []
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i]!
        const b = boxes[j]!
        if (a.x < b.x + b.w - 1 && b.x < a.x + a.w - 1 && a.y < b.y + b.h - 1 && b.y < a.y + a.h - 1) overlaps.push(`${a.id} × ${b.id}`)
      }
    }
    expect(overlaps).toEqual([])
  })

  test('insérer un bloc avec « + » (après un bloc) et depuis la dernière case', async ({ page }) => {
    await login(page)
    await openUnity(page)
    const before = await blockIds(page)
    // "+" in the bar of a block: inserts right after it
    const card = page.locator(`.bk[data-id="${before[3]}"]`)
    await card.scrollIntoViewIfNeeded()
    await card.locator('.bk-add .a-btn').click()
    await card.locator('.bk-add-menu button', { hasText: 'Citation' }).click()
    const after = await blockIds(page)
    expect(after).toHaveLength(before.length + 1)
    expect(after[3]).toBe(before[3])
    await expect(page.locator(`.bk[data-id="${after[4]}"]`)).toHaveClass(/bk-quote/)
    await page.locator('.bc-end-btn', { hasText: 'Titre' }).click()
    const end = await blockIds(page)
    await expect(page.locator(`.bk[data-id="${end.at(-1)}"]`)).toHaveClass(/bk-heading/)
    // the add bar stays on screen while scrolling
    await page.mouse.wheel(0, 2000)
    await page.waitForTimeout(400)
    const top = await page.locator('.bc-tools').evaluate((e) => e.getBoundingClientRect().top)
    expect(top).toBeGreaterThanOrEqual(0)
    expect(top).toBeLessThan(160)
  })

  test('un brouillon non enregistré est proposé au retour', async ({ page }) => {
    page.on('dialog', (d) => d.accept())
    await login(page)
    await openUnity(page)
    await page.locator('.bc-end-btn', { hasText: 'Séparateur' }).click()
    await page.waitForTimeout(1200) // autosave
    await page.evaluate(() => (window.onbeforeunload = null))
    await page.goto('about:blank')
    await openUnity(page)
    await expect(page.locator('.ed-restore')).toBeVisible()
    await page.locator('.ed-restore .is-primary').click()
    await expect(page.locator('.bc-grid > .bk')).toHaveCount(24)
    await expect(page.locator('.ed-top-title')).toContainText('non enregistrées')
  })

  test('Ctrl+Z annule, Ctrl+Maj+Z rétablit', async ({ page }) => {
    await login(page)
    await openUnity(page)
    const n = (await blockIds(page)).length
    await page.locator('.bc-end-btn', { hasText: 'Citation' }).click()
    await expect(page.locator('.bc-grid > .bk')).toHaveCount(n + 1)
    await page.locator('.ed-top-title').click() // focus outside the fields
    await page.waitForTimeout(700)
    await page.keyboard.press('Control+z')
    await expect(page.locator('.bc-grid > .bk')).toHaveCount(n)
    await page.keyboard.press('Control+Shift+z')
    await expect(page.locator('.bc-grid > .bk')).toHaveCount(n + 1)
  })

  test("l'aperçu suit les modifications sans recharger", async ({ page, context }) => {
    await login(page)
    await openUnity(page)
    const preview = await context.newPage()
    await preview.goto('/work/prototype-unity?preview')
    await expect(preview.locator('h1')).toContainText('Prototype Unity')
    await page.locator('.ed-canvas input').first().fill('Prototype Unity en direct')
    await expect(preview.locator('h1')).toContainText('en direct')
    await preview.close()
  })

  test('une modification enregistrée apparaît sur le site', async ({ page }) => {
    await login(page)
    await openUnity(page)
    const title = page.locator('.ed-canvas input').first()
    await title.fill('Prototype Unity testé')
    await page.keyboard.press('Control+s')
    await expect(page.locator('.ed-top-title')).toContainText(/Enregistré|À jour/)
    await page.goto('/work/prototype-unity')
    await expect(page.locator('h1')).toContainText('testé')
  })
})
