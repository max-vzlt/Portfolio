import { promises as fs } from 'node:fs'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import sharp from 'sharp'
import opentype from 'opentype.js'
import type { Database, Lang, Media } from '#shared/types'

/*
 * Share cards (Open Graph / LinkedIn / Discord…), 1200 × 630:
 * blue background, the title in Oswald (drawn as vector paths, so no font has
 * to be installed on the server) and the cover turned into round pixels.
 * Cached in data/cache/og/ until the content changes.
 */

export const OG_W = 1200
export const OG_H = 630
const VERSION = 'og-3'
const BLUE = '#0037FF'
const PAPER = '#F4F3FF'

let fonts: Promise<{ light: opentype.Font; regular: opentype.Font }> | null = null
function loadFonts() {
  fonts ||= (async () => {
    const store = useStorage('assets:server')
    const read = async (name: string) => {
      const raw = (await store.getItemRaw(`og:${name}`)) as Buffer | Uint8Array | null
      if (!raw) throw new Error(`font ${name} missing`)
      const buf = Buffer.from(raw)
      return opentype.parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength))
    }
    const [light, regular] = await Promise.all([read('oswald-300.woff'), read('oswald-400.woff')])
    return { light, regular }
  })()
  return fonts
}

/* ---------------------------------------------------------------- text */
function advance(font: opentype.Font, text: string, size: number, spacing = 0) {
  const scale = size / font.unitsPerEm
  const glyphs = font.stringToGlyphs(text)
  let w = 0
  glyphs.forEach((g, i) => {
    w += (g.advanceWidth || 0) * scale + spacing
    const next = glyphs[i + 1]
    if (next) w += font.getKerningValue(g, next) * scale
  })
  return w - (glyphs.length ? spacing : 0)
}
function textPath(font: opentype.Font, text: string, x: number, y: number, size: number, spacing = 0) {
  const scale = size / font.unitsPerEm
  const glyphs = font.stringToGlyphs(text)
  let d = ''
  let cx = x
  glyphs.forEach((g, i) => {
    d += g.getPath(cx, y, size).toPathData(1)
    cx += (g.advanceWidth || 0) * scale + spacing
    const next = glyphs[i + 1]
    if (next) cx += font.getKerningValue(g, next) * scale
  })
  return d
}
/** Greedy word wrap; long words are kept whole. */
function wrap(font: opentype.Font, text: string, size: number, max: number) {
  const words = text.trim().split(/\s+/).filter(Boolean)
  const lines: string[] = []
  let line = ''
  for (const w of words) {
    const tryLine = line ? `${line} ${w}` : w
    if (!line || advance(font, tryLine, size) <= max) line = tryLine
    else {
      lines.push(line)
      line = w
    }
  }
  if (line) lines.push(line)
  return lines
}
/** Largest size (step 4) at which the title fits in `maxLines` lines. */
function fitTitle(font: opentype.Font, text: string, max: number, maxLines: number, from = 96, to = 52) {
  for (let size = from; size >= to; size -= 4) {
    const lines = wrap(font, text, size, max)
    if (lines.length <= maxLines && lines.every((l) => advance(font, l, size) <= max)) return { size, lines }
  }
  const lines = wrap(font, text, to, max)
  if (lines.length > maxLines) {
    lines.length = maxLines
    lines[maxLines - 1] = `${lines[maxLines - 1]!.replace(/\s+\S*$/, '')}…`
  }
  return { size: to, lines }
}

/* ------------------------------------------------------------ halftone */
async function halftone(file: string | null, x0: number, x1: number) {
  const step = 12
  const rowH = step * 0.866
  const cols = Math.ceil((x1 - x0) / step) + 1
  const rows = Math.ceil(OG_H / rowH) + 1
  let lum: (i: number, j: number) => number
  if (file) {
    // transparent areas become blue (no dots)
    const { data } = await sharp(file).flatten({ background: '#000000' }).resize(cols, rows, { fit: 'cover', position: 'attention' }).greyscale().raw().toBuffer({ resolveWithObject: true })
    const sample = Array.from(data).sort((a, b) => a - b)
    const lo = sample[Math.floor(sample.length * 0.02)] ?? 0
    const hi = sample[Math.floor(sample.length * 0.98)] ?? 255
    const range = Math.max(30, hi - lo)
    lum = (i, j) => Math.min(1, Math.max(0, ((data[j * cols + i] ?? 0) - lo) / range))
  } else {
    // no picture: a lit sphere of dots, like the generic globe of the hero
    const aspect = (x1 - x0) / OG_H
    lum = (i, j) => {
      const u = ((i + 0.5) / cols - 0.5) * 2 * aspect
      const v = ((j + 0.5) / rows - 0.5) * 2
      const d = Math.hypot(u, v)
      const R = 0.66
      if (d < R) {
        const nx = u / R
        const ny = v / R
        const nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny))
        const light = Math.max(0, -0.5 * nx - 0.55 * ny + 0.67 * nz)
        return Math.min(1, 0.08 + light * 0.9 + Math.pow(1 - nz, 6) * 0.6)
      }
      return Math.max(0, 0.42 - (d - R) * 1.6)
    }
  }
  const maxR = step * 0.56
  let out = ''
  for (let j = 0; j < rows; j++) {
    const y = j * rowH + rowH / 2
    const off = j % 2 ? step / 2 : 0
    for (let i = 0; i < cols; i++) {
      const x = x0 + i * step + off
      // fades in from the left edge of the picture area
      const fade = Math.min(1, Math.max(0, (x - x0) / 150))
      const r = Math.pow(lum(i, j), 1.1) * maxR * (0.25 + 0.75 * fade)
      if (r < 0.6) continue
      out += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r.toFixed(2)}"/>`
    }
  }
  return `<g fill="${PAPER}">${out}</g>`
}

/** Best local file to turn into dots (a mid-size variant, or a video poster). */
export function pictureFile(m: Media | undefined | null): string | null {
  if (!m) return null
  const dir = join(uploadsDir(), m.id)
  if (m.kind === 'video') return m.poster ? join(dir, m.poster) : null
  if (m.kind !== 'image') return null
  const v = [...(m.variants || [])].sort((a, b) => a.width - b.width).find((x) => x.width >= 960) || m.variants?.at(-1)
  if (v) return join(dir, v.file)
  return /svg|gif/.test(m.mime) ? null : join(dir, m.file)
}

export interface OgCard {
  label: string
  title: string
  sub: string
  host: string
  picture: string | null
}

export async function renderOg(card: OgCard): Promise<Buffer> {
  const { light, regular } = await loadFonts()
  const left = 72
  const textW = 560
  const t = fitTitle(light, card.title, textW, 3)
  const lineH = t.size * 1.02
  const blockH = t.lines.length * lineH
  const titleTop = Math.max(170, OG_H / 2 - blockH / 2 + 10)
  const title = t.lines.map((l, i) => textPath(light, l, left, titleTop + i * lineH + t.size * 0.78, t.size)).join('')
  const label = textPath(regular, card.label.toUpperCase(), left, 98, 21, 2.6)
  const subLines = wrap(regular, card.sub.toUpperCase(), 24, textW).slice(0, 2)
  const sub = subLines.map((l, i) => textPath(regular, l, left, titleTop + blockH + 46 + i * 32, 24, 2.2)).join('')
  const host = textPath(regular, card.host.toUpperCase(), left + 26, OG_H - 64, 20, 2.4)
  const dots = await halftone(card.picture, 620, OG_W)
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${OG_W}" height="${OG_H}" viewBox="0 0 ${OG_W} ${OG_H}">
<rect width="100%" height="100%" fill="${BLUE}"/>
${dots}
<g fill="${PAPER}">
<path d="${label}" opacity="0.82"/>
<path d="${title}"/>
<path d="${sub}" opacity="0.82"/>
<circle cx="${left + 7}" cy="${OG_H - 71}" r="6"/>
<path d="${host}"/>
</g>
</svg>`
  return sharp(Buffer.from(svg)).png({ compressionLevel: 9, palette: true, colors: 64 }).toBuffer()
}

/** Cached PNG for a card (key = its content). */
export async function ogImage(card: OgCard): Promise<Buffer> {
  const key = createHash('sha1').update(JSON.stringify([VERSION, card])).digest('hex').slice(0, 20)
  const dir = join(dataDir(), 'cache', 'og')
  const file = join(dir, `${key}.png`)
  try {
    return await fs.readFile(file)
  } catch {}
  const png = await renderOg(card)
  await fs.mkdir(dir, { recursive: true })
  await fs.writeFile(file, png)
  return png
}

/** What the card of a page shows (home or a trace), in a language. */
export function ogCardFor(db: Database, slug: string, lang: Lang, host: string): OgCard | null {
  const s = db.settings
  const tr = (v?: { fr: string; en: string }) => (v ? (v[lang]?.trim() ? v[lang] : v.fr || v.en || '') : '')
  const media = (id?: string | null) => (id ? db.media.find((m) => m.id === id) : undefined)
  if (slug === 'home') {
    return {
      label: 'Portfolio',
      title: s.name,
      sub: tr(s.role),
      host,
      picture: pictureFile(media(s.hero.imageId)) || pictureFile(media(s.about.imageId)),
    }
  }
  const p = db.projects.find((x) => x.slug === slug && x.visible)
  if (!p) return null
  const cats = p.categoryIds.map((id) => tr(db.categories.find((c) => c.id === id)?.name)).filter(Boolean)
  return {
    label: `${s.name} — Portfolio`,
    title: tr(p.title),
    sub: [cats.join(' · '), p.year].filter(Boolean).join(' — '),
    host,
    picture: pictureFile(media(p.coverId) || media(p.blocks.find((b) => b.type === 'image' && b.mediaId)?.mediaId)),
  }
}
