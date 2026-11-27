import { lookup } from 'node:dns/promises'
import { isIP } from 'node:net'
import { basename } from 'node:path'
import type { Block, BlockType, Database, I18nText, Lang, Media, Project } from '#shared/types'

/**
 * What the Claude connector (MCP) can do with the traces: build a full page from a
 * simple description (texts, images by URL, optional sizes) with an automatic layout.
 */

/* ------------------------------------------------------------ inputs */

type TextIn = string | Partial<I18nText> | null | undefined

export interface BlockIn {
  type: BlockType
  text?: TextIn
  level?: 2 | 3
  variant?: 'body' | 'lead'
  media_id?: string
  image_url?: string
  video_url?: string
  caption?: TextIn
  alt?: TextIn
  url?: string
  col?: number
  row?: number
  effect?: 'none' | 'duotone' | 'dots'
  fit?: 'cover' | 'contain'
  autoplay?: boolean
  visible?: boolean
}

export interface TraceIn {
  title?: TextIn
  summary?: TextIn
  slug?: string
  year?: string
  tools?: string[]
  categories?: string[]
  link?: { url?: string; label?: TextIn }
  cover_media_id?: string
  cover_image_url?: string
  cover_effect?: 'none' | 'duotone' | 'dots'
  card?: { col?: number; row?: number }
  blocks?: BlockIn[]
  append_blocks?: BlockIn[]
  visible?: boolean
  featured?: boolean
  translate?: boolean
}

const toI18n = (v: TextIn): I18nText =>
  typeof v === 'string' ? { fr: v, en: '' } : { fr: String(v?.fr ?? ''), en: String(v?.en ?? '') }

/* ------------------------------------------------- remote media (SSRF-safe) */

const MAX_REMOTE = 60 * 1024 * 1024

function privateAddress(ip: string): boolean {
  const v = ip.toLowerCase().replace(/^::ffff:/, '')
  if (isIP(v) === 4) {
    const [a, b] = v.split('.').map(Number) as [number, number]
    return a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31)
      || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224
  }
  return v === '::' || v === '::1' || v.startsWith('fc') || v.startsWith('fd') || v.startsWith('fe80')
}

async function assertPublicUrl(raw: string): Promise<URL> {
  let url: URL
  try {
    url = new URL(raw)
  } catch {
    throw new Error(`Adresse invalide : ${raw}`)
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new Error(`Seules les adresses http(s) sont acceptées : ${raw}`)
  const host = url.hostname.replace(/^\[|\]$/g, '')
  const addrs = isIP(host) ? [{ address: host }] : await lookup(host, { all: true }).catch(() => [])
  if (!addrs.length) throw new Error(`Serveur introuvable : ${url.hostname}`)
  if (addrs.some((a) => privateAddress(a.address))) throw new Error(`Adresse non autorisée (réseau privé) : ${url.hostname}`)
  return url
}

async function download(raw: string): Promise<{ data: Buffer; type: string; filename: string }> {
  let url = await assertPublicUrl(raw)
  for (let hop = 0; hop < 4; hop++) {
    const res = await fetch(url, {
      redirect: 'manual',
      signal: AbortSignal.timeout(30_000),
      headers: { 'User-Agent': 'portfolio-mcp/1.0', Accept: 'image/*,video/*;q=0.9,*/*;q=0.5' },
    })
    if (res.status >= 300 && res.status < 400 && res.headers.get('location')) {
      url = await assertPublicUrl(new URL(res.headers.get('location')!, url).toString())
      continue
    }
    if (!res.ok) throw new Error(`Téléchargement impossible (${res.status}) : ${raw}`)
    if (Number(res.headers.get('content-length') || 0) > MAX_REMOTE) throw new Error(`Fichier trop lourd (60 Mo max) : ${raw}`)
    const data = Buffer.from(await res.arrayBuffer())
    if (data.length > MAX_REMOTE) throw new Error(`Fichier trop lourd (60 Mo max) : ${raw}`)
    const type = (res.headers.get('content-type') || '').split(';')[0]!.trim()
    let filename = decodeURIComponent(basename(url.pathname)) || 'media'
    if (!/\.[a-z0-9]{2,5}$/i.test(filename)) {
      const ext = Object.entries(MIME_BY_EXT).find(([, m]) => m === type)?.[0]
      filename = `${filename}${ext || ''}`
    }
    return { data, type, filename }
  }
  throw new Error(`Trop de redirections : ${raw}`)
}

/** Imports a media from a public URL or from base64 data, returns it once saved. */
export async function importMedia(input: { url?: string; data_base64?: string; filename?: string; alt?: TextIn }): Promise<Media> {
  let file: { data: Buffer; type: string; filename: string }
  if (input.url) {
    file = await download(input.url)
  } else if (input.data_base64) {
    const m = /^data:([^;,]+);base64,/.exec(input.data_base64)
    const data = Buffer.from(input.data_base64.replace(/^data:[^,]*,/, ''), 'base64')
    if (!data.length) throw new Error('Données base64 vides')
    file = { data, type: m?.[1] || '', filename: input.filename || 'media' }
  } else {
    throw new Error('Donne "url" ou "data_base64"')
  }
  if (input.filename) file.filename = input.filename
  const media = await storeUpload(file)
  media.alt = toI18n(input.alt)
  await mutateDB((db) => {
    db.media.push(media)
  })
  return media
}

/* ------------------------------------------------------------- layout */

const isMedia = (b: Block) => b.type === 'image' || b.type === 'video'

/**
 * Gives a size to every block that has none, so the 3-column page reads well:
 * titles and separators span the page, a text sits next to a single image,
 * a series of images becomes a mosaic (3 → 1+1+1, 2 → 2+1, 1 → full width).
 */
export function autoLayout(blocks: Block[], sized: Set<string>, ratio: (b: Block) => number) {
  const free = (b: Block) => !sized.has(b.id)
  const set = (b: Block, col: number, row: number) => {
    if (!free(b)) return
    b.col = col as Block['col']
    b.row = row as Block['row']
  }
  let i = 0
  while (i < blocks.length) {
    const b = blocks[i]!
    if (isMedia(b)) {
      let j = i
      while (j < blocks.length && isMedia(blocks[j]!)) j++
      const run = blocks.slice(i, j)
      let k = 0
      while (run.length - k >= 3 && run.length - k !== 4) {
        run.slice(k, k + 3).forEach((x) => set(x, 1, ratio(x) < 0.9 ? 3 : 2))
        k += 3
      }
      if (run.length - k === 4) {
        // 2+1 then 1+2: a staggered mosaic
        set(run[k]!, 2, 2); set(run[k + 1]!, 1, 2); set(run[k + 2]!, 1, 2); set(run[k + 3]!, 2, 2)
        k += 4
      }
      if (run.length - k === 2) {
        const [a, c] = [run[k]!, run[k + 1]!]
        const wideFirst = ratio(a) >= ratio(c)
        set(a, wideFirst ? 2 : 1, 2); set(c, wideFirst ? 1 : 2, 2)
        k += 2
      }
      if (run.length - k === 1) {
        const x = run[k]!
        set(x, 3, ratio(x) < 0.9 ? 4 : 3)
      }
      i = j
      continue
    }
    const next = blocks[i + 1]
    const afterNext = blocks[i + 2]
    switch (b.type) {
      case 'heading':
      case 'divider':
        set(b, 3, 1)
        break
      case 'quote':
        set(b, 3, 1)
        break
      case 'link':
        set(b, 1, 1)
        break
      case 'text': {
        // text + one image → side by side
        if (next && isMedia(next) && free(next) && !(afterNext && isMedia(afterNext))) {
          set(b, 2, 1)
          set(next, 1, ratio(next) < 0.9 ? 3 : 2)
          i += 2
          continue
        }
        set(b, b.variant === 'lead' ? 3 : 2, 1)
        break
      }
    }
    i++
  }
}

/* ------------------------------------------------------------ building */

async function resolveBlocks(list: BlockIn[], db: Database): Promise<{ blocks: Block[]; sized: Set<string> }> {
  const blocks: Block[] = []
  const sized = new Set<string>()
  for (const raw of list.slice(0, 200)) {
    let mediaId = raw.media_id
    let type = raw.type
    const remote = raw.image_url || raw.video_url
    if (remote && !mediaId) {
      const m = await importMedia({ url: remote, alt: raw.alt ?? raw.caption })
      mediaId = m.id
      db.media.push(m)
      if (type !== 'image' && type !== 'video') type = m.kind === 'video' ? 'video' : 'image'
      if (m.kind === 'video') type = 'video'
    }
    const block = sanitizeBlock(db, {
      type,
      text: toI18n(raw.text),
      level: raw.level,
      variant: raw.variant,
      mediaId,
      effect: raw.effect,
      fit: raw.fit,
      caption: toI18n(raw.caption),
      autoplay: raw.autoplay ?? (type === 'video'),
      url: raw.url,
      col: raw.col,
      row: raw.row,
      visible: raw.visible,
    })
    if (raw.col || raw.row) sized.add(block.id)
    blocks.push(block)
  }
  return { blocks, sized }
}

function findCategoryIds(db: Database, names: string[]): { ids: string[]; created: string[] } {
  const ids: string[] = []
  const created: string[] = []
  for (const raw of names.slice(0, 10)) {
    const name = String(raw || '').trim()
    if (!name) continue
    const key = slugify(name)
    let c = db.categories.find((x) => x.id === name || x.slug === key || slugify(x.name.fr) === key || slugify(x.name.en) === key)
    if (!c) {
      c = sanitizeCategory(db, { name: { fr: name, en: '' } })
      db.categories.push(c)
      created.push(name)
    }
    if (!ids.includes(c.id)) ids.push(c.id)
  }
  return { ids, created }
}

/** Fills the English side of every text that only exists in French. */
async function translateProject(p: Project): Promise<number> {
  const fields: I18nText[] = [p.title, p.summary, p.link.label]
  for (const b of p.blocks) {
    if (b.text) fields.push(b.text)
    if (b.caption) fields.push(b.caption)
  }
  const todo = fields.filter((f) => f.fr.trim() && !f.en.trim())
  if (!todo.length) return 0
  const out = await translateTexts(todo.map((f) => f.fr), 'fr' as Lang, 'en' as Lang)
  todo.forEach((f, i) => (f.en = out[i] || ''))
  return todo.length
}

export interface TraceResult {
  project: Project
  createdCategories: string[]
  translated: number | string
}

/** Creates (no `id`) or updates a trace from a TraceIn. Images given by URL are downloaded first. */
export async function saveTrace(input: TraceIn, id?: string): Promise<TraceResult> {
  // 1) download the media outside of the DB lock (can be slow)
  const db0 = structuredClone(await getDB())
  const existing = id ? db0.projects.find((p) => p.id === id || p.slug === id) : undefined
  if (id && !existing) throw new Error(`Trace introuvable : ${id}`)
  const main = input.blocks ? await resolveBlocks(input.blocks, db0) : null
  const extra = input.append_blocks ? await resolveBlocks(input.append_blocks, db0) : null
  let coverId = input.cover_media_id
  if (input.cover_image_url && !coverId) {
    const m = await importMedia({ url: input.cover_image_url, alt: input.title })
    coverId = m.id
  }

  // 2) build the project
  let createdCategories: string[] = []
  const draft = await mutateDB((db) => {
    const current = existing ? db.projects.find((p) => p.id === existing.id)! : blankProject(db, input.title ? toI18n(input.title) : undefined)
    const blocks = main ? main.blocks : [...current.blocks]
    const sized = new Set([...(main?.sized || []), ...(extra?.sized || []), ...(main ? [] : current.blocks.map((b) => b.id))])
    if (extra) blocks.push(...extra.blocks)
    const ratio = (b: Block) => {
      const m = b.mediaId ? db.media.find((x) => x.id === b.mediaId) : null
      return m?.width && m?.height ? m.width / m.height : b.type === 'video' ? 16 / 9 : 4 / 3
    }
    autoLayout(blocks, sized, ratio)

    const cats = input.categories ? findCategoryIds(db, input.categories) : null
    createdCategories = cats?.created || []
    const raw: Record<string, unknown> = { blocks }
    if (input.title !== undefined) raw.title = toI18n(input.title)
    if (input.summary !== undefined) raw.summary = toI18n(input.summary)
    if (input.slug) raw.slug = input.slug
    if (input.year !== undefined) raw.year = String(input.year)
    if (input.tools) raw.tools = input.tools
    if (cats) raw.categoryIds = cats.ids
    if (input.link) raw.link = { url: input.link.url ?? current.link.url, label: input.link.label !== undefined ? toI18n(input.link.label) : current.link.label }
    if (input.cover_effect) raw.coverEffect = input.cover_effect
    if (input.card) raw.card = { col: input.card.col ?? current.card.col, row: input.card.row ?? current.card.row }
    if (input.visible !== undefined) raw.visible = input.visible
    if (input.featured !== undefined) raw.featured = input.featured
    if (coverId) raw.coverId = coverId
    else if (!current.coverId) {
      const first = blocks.find((b) => b.type === 'image' && b.mediaId)
      if (first) raw.coverId = first.mediaId
    }
    const next = sanitizeProject(db, raw, current)
    // a cover too wide on the home grid looks odd: default card size follows the cover
    if (!existing && !input.card) {
      const cover = next.coverId ? db.media.find((m) => m.id === next.coverId) : null
      if (cover?.width && cover.height && cover.width / cover.height > 1.6) next.card = { col: 2, row: 1 }
    }
    return next
  })

  // 3) translation (network) outside of the lock, then save
  let translated: number | string = 0
  if (input.translate !== false) {
    try {
      translated = await translateProject(draft)
    } catch (err: any) {
      translated = `traduction automatique impossible (${err?.message || 'erreur'}) : l'anglais reste à faire dans le back-office`
    }
  }
  const project = await mutateDB((db) => {
    const i = db.projects.findIndex((p) => p.id === draft.id)
    if (i >= 0) db.projects[i] = draft
    else db.projects.push(draft)
    normalizeRanks(db)
    return draft
  })
  if (project.visible) void notifyContentChange([project.slug])
  return { project, createdCategories, translated }
}
