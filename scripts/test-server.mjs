// Starts the built site on a fresh copy of the demo content (seed/) for the tests.
// Used by playwright.config.ts — run `npm run build` first.
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawn } from 'node:child_process'

const dataDir = mkdtempSync(join(tmpdir(), 'portfolio-test-'))
const child = spawn(process.execPath, ['.output/server/index.mjs'], {
  stdio: 'inherit',
  env: {
    ...process.env,
    PORT: process.env.TEST_PORT || '3100',
    HOST: '127.0.0.1',
    NUXT_DATA_DIR: dataDir,
    NUXT_ADMIN_PASSWORD: 'test-pass',
    NUXT_SESSION_SECRET: 'test-session-secret-0123456789abcdef0123456789',
    NUXT_PUBLIC_SITE_URL: '',
    // keep the machine quiet during the tests: no video compression
    NUXT_VIDEO_OPTIMIZE: 'false',
  },
})
const stop = () => child.kill('SIGTERM')
process.on('SIGTERM', stop)
process.on('SIGINT', stop)
child.on('exit', (code) => process.exit(code ?? 0))
