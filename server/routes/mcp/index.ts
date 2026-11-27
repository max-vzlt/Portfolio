// Claude connector (MCP) — secret sent as "Authorization: Bearer <jeton>".
export default defineEventHandler((event) => handleMcp(event))
