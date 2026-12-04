// Builds the CV (cv/cv.html) into PDF with Chromium: real, embedded and searchable text (ATS).
//   npm run cv                         → cv/dist/CV-Maxime-Verzeletti-web.pdf (no phone number)
//   CV_PHONE="06 12 34 56 78" npm run cv → also cv/dist/CV-Maxime-Verzeletti.pdf (with the number)
// The phone number never goes into git. Needs the Playwright browser: npx playwright install chromium
import { mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { chromium } from '@playwright/test'
import QRCode from 'qrcode'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const SRC = join(ROOT, 'cv', 'cv.html')
const OUT = join(ROOT, 'cv', 'dist')
const A4_HEIGHT_PX = (297 / 25.4) * 96
mkdirSync(OUT, { recursive: true })

const phone = (process.env.CV_PHONE || '').trim()
const versions = [{ file: 'CV-Maxime-Verzeletti-web.pdf', phone: '' }]
if (phone) versions.unshift({ file: 'CV-Maxime-Verzeletti.pdf', phone })

/** QR code in the portfolio's round pixels: dots for the data, rounded squares for the corner marks. */
function qrSvg(text, color = '#0037ff') {
  const q = QRCode.create(text, { errorCorrectionLevel: 'M' })
  const n = q.modules.size
  const on = (x, y) => q.modules.data[y * n + x]
  const finder = (x, y) => (x < 7 && y < 7) || (x >= n - 7 && y < 7) || (x < 7 && y >= n - 7)
  let dots = ''
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (on(x, y) && !finder(x, y)) dots += `<circle cx="${x + 0.5}" cy="${y + 0.5}" r="0.47"/>`
  const eye = (x, y) => `<rect x="${x + 0.5}" y="${y + 0.5}" width="6" height="6" rx="1.7" fill="none" stroke="${color}" stroke-width="1"/><rect x="${x + 2}" y="${y + 2}" width="3" height="3" rx="0.9"/>`
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-1 -1 ${n + 2} ${n + 2}" aria-hidden="true"><g fill="${color}">${dots}${eye(0, 0)}${eye(n - 7, 0)}${eye(0, n - 7)}</g></svg>`
}

const browser = await chromium.launch()
try {
  for (const v of versions) {
    const page = await browser.newPage()
    await page.goto(pathToFileURL(SRC).href, { waitUntil: 'load' })
    await page.evaluate(async ({ num, qr }) => {
      await document.fonts.ready
      for (const el of document.querySelectorAll('[data-qr]')) el.innerHTML = qr[el.getAttribute('data-qr')] || ''
      for (const el of document.querySelectorAll('[data-phone]')) {
        if (!num) { el.remove(); continue }
        const a = el.querySelector('[data-phone-link]')
        a.textContent = num
        a.href = `tel:${num.replace(/[^\d+]/g, '').replace(/^0/, '+33')}`
      }
    }, { num: v.phone, qr: { 'https://mverzeletti.com': qrSvg('https://mverzeletti.com') } })
    const height = await page.evaluate(() => document.body.scrollHeight)
    if (height > A4_HEIGHT_PX + 1) console.warn(`⚠ ${v.file} : le contenu dépasse une page (${Math.round(height)} px pour ${Math.round(A4_HEIGHT_PX)})`)
    await page.pdf({ path: join(OUT, v.file), format: 'A4', printBackground: true, preferCSSPageSize: true, tagged: true })
    console.log(`✓ cv/dist/${v.file}`)
    await page.close()
  }
} finally {
  await browser.close()
}
