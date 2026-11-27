import type { H3Event } from 'h3'
import type { Database, Project } from '#shared/types'

/**
 * Claude connector: a small MCP server (Streamable HTTP, stateless, JSON responses)
 * so that any Claude conversation can read the portfolio and publish new traces.
 * Spec: https://modelcontextprotocol.io/specification/2025-06-18/basic/transports
 */

const VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05']

const GUIDE = `Ce connecteur gère les « traces » (projets) du portfolio de Maxime Verzeletti (étudiant BUT MMI : web, design, 3D, jeu vidéo, IA).

Une trace = une page : un titre, un résumé (affiché sur la carte de l'accueil), une couverture, des informations (année, outils, catégories, lien) et un contenu en blocs posés sur une grille de 3 colonnes.

Types de blocs : heading (titre de section, level 2 = grand, 3 = moyen), text (variant "lead" = intro en gros, "body" = normal), image, video, quote (phrase clé), link (bouton vers une URL), divider (séparateur).
Taille d'un bloc : col = largeur 1 à 3 colonnes, row = hauteur 1 à 4 lignes. Si tu ne donnes pas de taille, une mise en page automatique est appliquée : titres et séparateurs sur toute la largeur, un texte suivi d'une seule image côte à côte (2 + 1), séries d'images en mosaïque (3 → 1+1+1, 2 → 2+1, 4 → 2+1 / 1+2), image seule en pleine largeur.

Pour une mise en page intéressante :
- Ouvre par un text "lead" (2 à 3 phrases : le contexte et l'enjeu), puis alterne titres, textes courts et images ; évite les murs de texte (un bloc text = 1 à 2 paragraphes).
- Structure classique : Contexte → Problème / objectif → Démarche (étapes, choix, outils) → Résultat → Ce que j'ai appris. Ajoute une quote pour la phrase forte du projet.
- Varie les rythmes : une grande image pleine largeur (col 3, row 3), puis un texte 2 colonnes à côté d'une image verticale (col 1, row 2 ou 3), puis une mosaïque.
- Les images peuvent être passées par URL publique (image_url / video_url) : elles sont téléchargées et optimisées. Sinon, crée les blocs image vides : Maxime ajoutera les fichiers dans le back-office.
- Effets d'image : "duotone" (bleu & blanc, style du site, par défaut), "dots" (pixels ronds), "none" (couleurs d'origine, pour un rendu 3D ou une capture qu'il faut voir telle quelle).
- Texte : Markdown léger (**gras**, *italique*, [lien](https://…), ligne vide = paragraphe, « - » = liste). Écris en français à la première personne ; l'anglais est traduit automatiquement.

Les nouvelles traces sont créées masquées (brouillon) : donne le lien d'aperçu et le lien du back-office pour que Maxime relise avant de publier (visible: true seulement s'il le demande).`

const textSchema = {
  description: 'Texte en français (chaîne) ou { fr, en }',
  anyOf: [{ type: 'string' }, { type: 'object', properties: { fr: { type: 'string' }, en: { type: 'string' } } }],
}
const blockSchema = {
  type: 'object',
  required: ['type'],
  properties: {
    type: { type: 'string', enum: ['heading', 'text', 'image', 'video', 'link', 'quote', 'divider'] },
    text: { ...textSchema, description: 'heading / text / quote : le texte ; link : le texte du bouton' },
    level: { type: 'integer', enum: [2, 3], description: 'heading : 2 = grand, 3 = moyen' },
    variant: { type: 'string', enum: ['body', 'lead'], description: 'text : lead = introduction en gros' },
    image_url: { type: 'string', description: 'image : URL publique à importer' },
    video_url: { type: 'string', description: 'video : URL publique (mp4/webm) à importer' },
    media_id: { type: 'string', description: 'image / video : média déjà importé (upload_media)' },
    caption: { ...textSchema, description: 'image / video : légende' },
    alt: { ...textSchema, description: 'image : description pour l\'accessibilité' },
    url: { type: 'string', description: 'link : adresse' },
    col: { type: 'integer', minimum: 1, maximum: 3, description: 'Largeur en colonnes (auto si absent)' },
    row: { type: 'integer', minimum: 1, maximum: 4, description: 'Hauteur en lignes (auto si absent)' },
    effect: { type: 'string', enum: ['duotone', 'dots', 'none'] },
    fit: { type: 'string', enum: ['cover', 'contain'], description: 'cover = remplit le cadre, contain = image entière' },
    autoplay: { type: 'boolean', description: 'video : lecture automatique muette en boucle' },
  },
}
const traceProps = {
  title: textSchema,
  summary: { ...textSchema, description: 'Une ou deux phrases qui donnent envie de cliquer (carte de l\'accueil)' },
  year: { type: 'string' },
  tools: { type: 'array', items: { type: 'string' }, description: 'Outils / technos (Unity, Figma, Blender…)' },
  categories: { type: 'array', items: { type: 'string' }, description: 'Noms de catégories (existantes de préférence, sinon créées)' },
  link: { type: 'object', properties: { url: { type: 'string' }, label: textSchema }, description: 'Lien externe (projet en ligne, repo…)' },
  cover_image_url: { type: 'string', description: 'URL publique de l\'image de couverture (sinon : la 1re image des blocs)' },
  cover_media_id: { type: 'string' },
  cover_effect: { type: 'string', enum: ['dots', 'duotone', 'none'], description: 'Défaut : dots' },
  card: { type: 'object', properties: { col: { type: 'integer', minimum: 1, maximum: 3 }, row: { type: 'integer', minimum: 1, maximum: 2 } }, description: 'Taille de la carte sur l\'accueil' },
  blocks: { type: 'array', items: blockSchema, description: 'Contenu de la page, dans l\'ordre de lecture' },
  visible: { type: 'boolean', description: 'false (défaut) = brouillon masqué du public' },
  featured: { type: 'boolean', description: 'Mettre en avant sur l\'accueil' },
  translate: { type: 'boolean', description: 'Traduire automatiquement en anglais (défaut : true)' },
}

const TOOLS = [
  {
    name: 'portfolio_overview',
    title: 'Vue d\'ensemble du portfolio',
    description: 'Liste les traces existantes (titre, catégories, année, visibilité) et les catégories, et rappelle les règles de mise en page. À appeler avant de créer une trace.',
    inputSchema: { type: 'object', properties: {} },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: 'get_trace',
    title: 'Lire une trace',
    description: 'Renvoie le contenu complet d\'une trace (blocs, tailles, médias), pour s\'en inspirer ou la modifier.',
    inputSchema: { type: 'object', required: ['id'], properties: { id: { type: 'string', description: 'id ou slug de la trace' } } },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: 'create_trace',
    title: 'Créer une trace',
    description: 'Crée une nouvelle trace (projet) sur le portfolio avec sa mise en page en blocs. Les images passées par URL sont importées. Créée masquée par défaut : renvoie les liens d\'aperçu et d\'édition.',
    inputSchema: { type: 'object', required: ['title', 'blocks'], properties: traceProps },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
  },
  {
    name: 'update_trace',
    title: 'Modifier une trace',
    description: 'Modifie une trace existante. Seuls les champs donnés changent. "blocks" remplace tout le contenu ; "append_blocks" ajoute des blocs à la fin.',
    inputSchema: {
      type: 'object',
      required: ['id'],
      properties: { id: { type: 'string', description: 'id ou slug de la trace' }, ...traceProps, append_blocks: { type: 'array', items: blockSchema } },
    },
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true },
  },
  {
    name: 'upload_media',
    title: 'Importer un média',
    description: 'Importe une image ou une vidéo dans la médiathèque (depuis une URL publique ou des données base64) et renvoie son media_id, à utiliser dans un bloc.',
    inputSchema: {
      type: 'object',
      properties: {
        url: { type: 'string' },
        data_base64: { type: 'string', description: 'Contenu du fichier en base64 (ou data URL)' },
        filename: { type: 'string', description: 'Nom du fichier avec extension (obligatoire en base64)' },
        alt: textSchema,
      },
    },
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
  },
]

/* ------------------------------------------------------------ tool calls */

function links(origin: string, p: Project) {
  return {
    page: `${origin}/work/${p.slug}${p.visible ? '' : '?preview'}`,
    edit: `${origin}/admin/projects/${p.id}`,
  }
}

function summarize(db: Database, p: Project, origin: string) {
  return {
    id: p.id,
    slug: p.slug,
    title: p.title.fr,
    summary: p.summary.fr,
    year: p.year,
    categories: p.categoryIds.map((id) => db.categories.find((c) => c.id === id)?.name.fr).filter(Boolean),
    visible: p.visible,
    featured: p.featured,
    blocks: p.blocks.length,
    ...links(origin, p),
  }
}

async function callTool(name: string, args: any, origin: string): Promise<unknown> {
  switch (name) {
    case 'portfolio_overview': {
      const db = await getDB()
      return {
        guide: GUIDE,
        categories: db.categories.map((c) => ({ id: c.id, name: c.name.fr })),
        traces: publicOrder(db.projects).concat(db.projects.filter((p) => !p.visible)).map((p) => summarize(db, p, origin)),
      }
    }
    case 'get_trace': {
      const db = await getDB()
      const p = db.projects.find((x) => x.id === args?.id || x.slug === args?.id)
      if (!p) throw new Error(`Trace introuvable : ${args?.id}`)
      const media = mediaMapFor(db, [p.coverId, ...p.blocks.map((b) => b.mediaId)])
      return { ...p, media: Object.fromEntries(Object.entries(media).map(([id, m]) => [id, { kind: m.kind, url: `${origin}${m.url}`, width: m.width, height: m.height }])), ...links(origin, p) }
    }
    case 'create_trace':
    case 'update_trace': {
      const update = name === 'update_trace'
      if (!update && !args?.title) throw new Error('Le titre est obligatoire')
      const { project, createdCategories, translated } = await saveTrace(args || {}, update ? String(args?.id || '') : undefined)
      const db = await getDB()
      return {
        ok: true,
        message: update ? 'Trace modifiée' : project.visible ? 'Trace créée et publiée' : 'Trace créée en brouillon (masquée du public)',
        trace: summarize(db, project, origin),
        layout: project.blocks.map((b) => `${b.type} ${b.col}×${b.row}${b.mediaId ? '' : b.type === 'image' || b.type === 'video' ? ' (sans média)' : ''}`),
        createdCategories,
        translated,
      }
    }
    case 'upload_media': {
      const m = await importMedia(args || {})
      const pub = toPublicMedia(m)
      return { media_id: m.id, kind: m.kind, width: m.width, height: m.height, url: `${origin}${pub.url}` }
    }
  }
  throw Object.assign(new Error(`Outil inconnu : ${name}`), { rpc: -32602 })
}

/* ------------------------------------------------------------- JSON-RPC */

interface RpcRequest { jsonrpc: '2.0'; id?: string | number | null; method: string; params?: any }

async function handleRpc(msg: RpcRequest, origin: string) {
  const reply = (result: unknown) => ({ jsonrpc: '2.0', id: msg.id, result })
  const fail = (code: number, message: string) => ({ jsonrpc: '2.0', id: msg.id ?? null, error: { code, message } })
  if (!msg || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') return fail(-32600, 'Requête invalide')
  const isNotification = msg.id === undefined

  switch (msg.method) {
    case 'initialize': {
      const wanted = msg.params?.protocolVersion
      return reply({
        protocolVersion: VERSIONS.includes(wanted) ? wanted : '2025-06-18',
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: 'portfolio-traces', title: 'Portfolio — traces', version: '1.0.0' },
        instructions: GUIDE,
      })
    }
    case 'ping':
      return reply({})
    case 'tools/list':
      return reply({ tools: TOOLS })
    case 'tools/call': {
      const name = msg.params?.name
      try {
        const out = await callTool(name, msg.params?.arguments, origin)
        return reply({ content: [{ type: 'text', text: JSON.stringify(out, null, 2) }], structuredContent: out })
      } catch (err: any) {
        if (err?.rpc) return fail(err.rpc, err.message)
        const text = err?.statusMessage || err?.message || 'Erreur inattendue'
        return reply({ content: [{ type: 'text', text }], isError: true })
      }
    }
    case 'resources/list':
      return reply({ resources: [] })
    case 'prompts/list':
      return reply({ prompts: [] })
  }
  if (isNotification) return null
  return fail(-32601, `Méthode inconnue : ${msg.method}`)
}

/** HTTP entry point, `token` = the secret part of /mcp/<token> (else the Bearer header is used). */
export async function handleMcp(event: H3Event, token?: string) {
  setResponseHeader(event, 'Cache-Control', 'no-store')
  const expected = await mcpToken()
  if (!expected) throw createError({ statusCode: 404, statusMessage: 'Connecteur Claude désactivé (Réglages du back-office)' })
  const bearer = (getRequestHeader(event, 'authorization') || '').replace(/^Bearer\s+/i, '').trim()
  if (!tokenMatches(token ?? bearer, expected)) {
    throw createError({ statusCode: token === undefined ? 401 : 404, statusMessage: token === undefined ? 'Jeton invalide' : 'Introuvable' })
  }

  // Browsers must not drive the connector from another site (DNS rebinding / CSRF).
  const reqOrigin = getRequestHeader(event, 'origin')
  if (reqOrigin) {
    const host = getRequestURL(event, { xForwardedHost: true }).host
    let same = false
    try {
      same = new URL(reqOrigin).host === host
    } catch {
      /* invalid origin */
    }
    if (!same) throw createError({ statusCode: 403, statusMessage: 'Origine refusée' })
  }

  if (event.method !== 'POST') {
    setResponseHeader(event, 'Allow', 'POST')
    throw createError({ statusCode: 405, statusMessage: 'Utilise POST (MCP Streamable HTTP)' })
  }

  const body = await readBody<RpcRequest | RpcRequest[]>(event).catch(() => undefined)
  if (!body) {
    setResponseStatus(event, 400)
    return { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'JSON invalide' } }
  }
  const origin = siteOrigin(event)
  if (Array.isArray(body)) {
    const out = (await Promise.all(body.map((m) => handleRpc(m, origin)))).filter(Boolean)
    if (!out.length) return sendNoContent(event, 202)
    return out
  }
  const out = await handleRpc(body, origin)
  if (!out) return sendNoContent(event, 202)
  return out
}
