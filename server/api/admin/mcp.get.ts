// State of the Claude connector, with its address (secret included) for the back-office.
export default defineEventHandler(async (event) => {
  const token = await mcpToken()
  return {
    enabled: !!token,
    fromEnv: !!mcpTokenFromEnv(),
    url: token ? `${siteOrigin(event)}/mcp/${token}` : '',
  }
})
