// Turns the Claude connector off.
export default defineEventHandler(async () => {
  if (mcpTokenFromEnv()) throw createError({ statusCode: 409, statusMessage: 'Le jeton est fixé par NUXT_MCP_TOKEN dans le fichier .env' })
  await disableMcpToken()
  return { enabled: false, fromEnv: false, url: '' }
})
