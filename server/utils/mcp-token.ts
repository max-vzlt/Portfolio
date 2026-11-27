import { promises as fs, existsSync } from 'node:fs'
import { join } from 'node:path'
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'

/**
 * Secret of the Claude connector (MCP). It comes from NUXT_MCP_TOKEN when set,
 * otherwise from data/.mcp-token, created from the back-office (Réglages).
 * No token = connector disabled.
 */
const file = () => join(dataDir(), '.mcp-token')

export const mcpTokenFromEnv = () => {
  const t = String(useRuntimeConfig().mcpToken || '').trim()
  return t.length >= 24 ? t : ''
}

export async function mcpToken(): Promise<string> {
  const env = mcpTokenFromEnv()
  if (env) return env
  if (!existsSync(file())) return ''
  return (await fs.readFile(file(), 'utf8')).trim()
}

export async function rotateMcpToken(): Promise<string> {
  const token = randomBytes(24).toString('base64url')
  await fs.mkdir(dataDir(), { recursive: true })
  await fs.writeFile(file(), token, { mode: 0o600 })
  return token
}

export async function disableMcpToken() {
  await fs.rm(file(), { force: true })
}

export function tokenMatches(given: string, expected: string): boolean {
  if (!given || !expected) return false
  const a = createHash('sha256').update(given).digest()
  const b = createHash('sha256').update(expected).digest()
  return timingSafeEqual(a, b)
}
