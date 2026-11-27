// Share card of a page: /og/home.png or /og/<trace>.png  (?lang=en for English)
export default defineEventHandler(async (event) => {
  const m = /^([a-z0-9-]+)\.png$/.exec(getRouterParam(event, 'file') || '')
  if (!m) throw createError({ statusCode: 404 })
  const lang = getQuery(event).lang === 'en' ? 'en' : 'fr'
  const card = ogCardFor(await getDB(), m[1]!, lang, new URL(siteOrigin(event)).host)
  if (!card) throw createError({ statusCode: 404, statusMessage: 'Page introuvable' })
  const png = await ogImage(card)
  setHeader(event, 'content-type', 'image/png')
  setHeader(event, 'cache-control', 'public, max-age=86400, stale-while-revalidate=604800')
  return png
})
