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

  test('insérer un bloc avec « + » et depuis la dernière case', async ({ page }) => {
    await login(page)
    await openUnity(page)
    const before = await blockIds(page)
    const card = page.locator(`.bk[data-id="${before[3]}"]`)
    await card.scrollIntoViewIfNeeded()
    await card.hover()
    await card.locator('.bk-insert').click()
    await page.locator('.bc-menu-item', { hasText: 'Citation' }).click()
    const after = await blockIds(page)
    expect(after).toHaveLength(before.length + 1)
    await expect(page.locator(`.bk[data-id="${after[3]}"]`)).toHaveClass(/bk-quote/)
    expect(after[4]).toBe(before[3])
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
