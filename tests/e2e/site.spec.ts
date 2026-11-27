import { test, expect, type Page } from '@playwright/test'

/** Fails the test on any script error of the page. */
function watchErrors(page: Page) {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text())
  })
  return errors
}

test.describe('accueil', () => {
  test('affiche le nom, les sections et aucune erreur', async ({ page }) => {
    const errors = watchErrors(page)
    await page.goto('/')
    await expect(page.locator('h1')).toContainText('Maxime Verzeletti')
    for (const id of ['work', 'about', 'contact']) await expect(page.locator(`#${id}`)).toBeAttached()
    await expect(page.locator('.pcard').first()).toBeVisible()
    expect(errors).toEqual([])
  })

  test("pas de défilement horizontal sur un petit téléphone", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 760 })
    await page.goto('/')
    const { scroll, right } = await page.evaluate(() => ({
      scroll: document.documentElement.scrollWidth,
      right: Math.max(...[...document.querySelectorAll('.site-header .h-link, .h-lang, .h-cv')].map((e) => e.getBoundingClientRect().right)),
    }))
    expect(scroll).toBeLessThanOrEqual(360)
    expect(right).toBeLessThanOrEqual(360)
  })

  test('le thème choisi est retenu', async ({ page, context }) => {
    await page.goto('/')
    const before = await page.evaluate(() => getComputedStyle(document.body).backgroundColor)
    await page.locator('.h-theme').click()
    await expect.poll(() => page.evaluate(() => document.documentElement.dataset.theme)).toBe('dark')
    await page.waitForTimeout(1200) // end of the animation
    expect((await context.cookies()).find((c) => c.name === 'mv_theme')?.value).toBe('dark')
    await page.reload()
    // rendered dark by the server, before any script
    expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe('dark')
    expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).not.toBe(before)
  })
})

test.describe('langue', () => {
  const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36'
  test('un navigateur anglais est envoyé vers /en, un robot jamais', async ({ request }) => {
    const en = await request.get('/', { headers: { 'accept-language': 'en-US,en;q=0.9', accept: 'text/html', 'user-agent': UA }, maxRedirects: 0 })
    expect(en.status()).toBe(302)
    expect(en.headers().location).toMatch(/\/en$/)
    const bot = await request.get('/', { headers: { 'accept-language': 'en-US', accept: 'text/html', 'user-agent': 'Googlebot/2.1' }, maxRedirects: 0 })
    expect(bot.status()).toBe(200)
  })
})

test.describe('trace et visionneuse', () => {
  test('ouvrir, naviguer, fermer (clavier)', async ({ page }) => {
    const errors = watchErrors(page)
    await page.goto('/work/prototype-unity')
    await expect(page.locator('h1')).toContainText('Prototype Unity')
    const thumbs = page.locator('[data-lb-src]')
    expect(await thumbs.count()).toBeGreaterThan(3)
    const first = thumbs.first()
    await first.scrollIntoViewIfNeeded()
    await first.focus()
    await page.keyboard.press('Enter')
    const box = page.locator('.lightbox')
    await expect(box).toBeVisible()
    await expect(box).toHaveAttribute('aria-label', /Visionneuse/)
    await expect(page.locator('.lb-count')).toContainText('01 /')
    // focus is inside the viewer and stays there
    await page.waitForTimeout(800)
    for (let i = 0; i < 4; i++) {
      await page.keyboard.press('Tab')
      expect(await page.evaluate(() => !!document.activeElement?.closest('.lightbox'))).toBe(true)
    }
    await page.keyboard.press('ArrowRight')
    await expect(page.locator('.lb-count')).toContainText('02 /')
    await page.waitForTimeout(900)
    await page.keyboard.press('Escape')
    await expect(box).toHaveCount(0)
    // focus goes back to the thumbnail of the media that was shown
    const src = await page.evaluate(() => document.activeElement?.closest('[data-lb-src]')?.getAttribute('data-lb-src'))
    expect(src).toBe(await thumbs.nth(1).getAttribute('data-lb-src'))
    expect(errors).toEqual([])
  })

  test('glisser au doigt change d’image et ferme', async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, locale: 'fr-FR' })
    const page = await ctx.newPage()
    await page.goto('/work/prototype-unity')
    const first = page.locator('[data-lb-src]').first()
    await first.scrollIntoViewIfNeeded()
    await first.click()
    await expect(page.locator('.lb-count')).toContainText('01 /')
    await page.waitForTimeout(900)
    const swipe = (dx: number, dy: number) =>
      page.evaluate(async ([dx, dy]) => {
        const f = document.querySelector('.lb-frame')!
        const r = f.getBoundingClientRect()
        const x0 = r.left + r.width / 2
        const y0 = r.top + r.height / 2
        const ev = (type: string, x: number, y: number) => f.dispatchEvent(new PointerEvent(type, { pointerType: 'touch', pointerId: 3, isPrimary: true, clientX: x, clientY: y, bubbles: true }))
        ev('pointerdown', x0, y0)
        for (let i = 1; i <= 8; i++) {
          await new Promise((r) => setTimeout(r, 16))
          ev('pointermove', x0 + (dx * i) / 8, y0 + (dy * i) / 8)
        }
        ev('pointerup', x0 + dx, y0 + dy)
      }, [dx, dy])
    await swipe(-160, 0)
    await expect(page.locator('.lb-count')).toContainText('02 /')
    await page.waitForTimeout(900)
    await swipe(0, 200)
    await expect(page.locator('.lightbox')).toHaveCount(0)
    await ctx.close()
  })
})

test.describe('référencement', () => {
  test('robots, sitemap, llms.txt, données structurées', async ({ request, page }) => {
    const robots = await (await request.get('/robots.txt')).text()
    expect(robots).toContain('Sitemap:')
    const sitemap = await (await request.get('/sitemap.xml')).text()
    expect(sitemap).toContain('hreflang="en"')
    expect(sitemap).toContain('/work/prototype-unity')
    const llms = await (await request.get('/llms.txt')).text()
    expect(llms).toContain('Maxime Verzeletti')
    await page.goto('/')
    const types = await page.$$eval('script[type="application/ld+json"]', (l) =>
      l.flatMap((s) => {
        const d = JSON.parse(s.textContent || '{}')
        return [d, ...(d['@graph'] || [])].map((x) => x['@type']).filter(Boolean)
      }),
    )
    expect(types).toEqual(expect.arrayContaining(['Person', 'ProfilePage', 'WebSite']))
  })

  test('image de partage générée (1200 × 630)', async ({ request, page }) => {
    await page.goto('/work/prototype-unity')
    const og = await page.locator('meta[property="og:image"]').getAttribute('content')
    expect(og).toMatch(/\/og\/prototype-unity\.png/)
    const res = await request.get(new URL(og!).pathname + new URL(og!).search)
    expect(res.headers()['content-type']).toBe('image/png')
    const png = await res.body()
    // PNG header: width and height (big-endian) at bytes 16 and 20
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1200, 630])
    expect((await request.get('/og/inconnue.png')).status()).toBe(404)
  })
})
