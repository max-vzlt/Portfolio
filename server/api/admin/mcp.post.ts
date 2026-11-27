// Turns the Claude connector on, or gives it a new secret (the old address stops working).
export default defineEventHandler(async (event) => {
  if (mcpTokenFromEnv()) throw createError({ statusCode: 409, statusMessage: 'Le jeton est fixé par NUXT_MCP_TOKEN dans le fichier .env' })
  const token = await rotateMcpToken()
  return { enabled: true, fromEnv: false, url: `${siteOrigin(event)}/mcp/${token}` }
})
