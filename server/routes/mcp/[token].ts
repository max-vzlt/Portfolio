// Claude connector (MCP) — secret in the address: /mcp/<jeton> (claude.ai custom connectors).
export default defineEventHandler((event) => handleMcp(event, getRouterParam(event, 'token') || ''))
