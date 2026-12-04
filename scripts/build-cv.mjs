// Builds the CV (cv/cv.html) into PDF with Chromium: real, embedded and searchable text (ATS).
//   npm run cv                         → cv/dist/CV-Maxime-Verzeletti-web.pdf (no phone number)
//   CV_PHONE="06 12 34 56 78" npm run cv → also cv/dist/CV-Maxime-Verzeletti.pdf (with the number)
// The phone number never goes into git. Needs the Playwright browser: npx playwright install chromium
import { mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { chromium } from '@playwright/test'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const SRC = join(ROOT, 'cv', 'cv.html')
const OUT = join(ROOT, 'cv', 'dist')
const A4_HEIGHT_PX = (297 / 25.4) * 96
mkdirSync(OUT, { recursive: true })

const phone = (process.env.CV_PHONE || '').trim()
const versions = [{ file: 'CV-Maxime-Verzeletti-web.pdf', phone: '' }]
if (phone) versions.unshift({ file: 'CV-Maxime-Verzeletti.pdf', phone })

const browser = await chromium.launch()
try {
  for (const v of versions) {
    const page = await browser.newPage()
    await page.goto(pathToFileURL(SRC).href, { waitUntil: 'load' })
    await page.evaluate(async (num) => {
      await document.fonts.ready
      for (const el of document.querySelectorAll('[data-phone]')) {
        if (!num) { el.remove(); continue }
        const a = el.querySelector('[data-phone-link]')
        a.textContent = num
        a.href = `tel:${num.replace(/[^\d+]/g, '').replace(/^0/, '+33')}`
      }
    }, v.phone)
    const height = await page.evaluate(() => document.body.scrollHeight)
    if (height > A4_HEIGHT_PX + 1) console.warn(`⚠ ${v.file} : le contenu dépasse une page (${Math.round(height)} px pour ${Math.round(A4_HEIGHT_PX)})`)
    await page.pdf({ path: join(OUT, v.file), format: 'A4', printBackground: true, preferCSSPageSize: true, tagged: true })
    console.log(`✓ cv/dist/${v.file}`)
    await page.close()
  }
} finally {
  await browser.close()
}
