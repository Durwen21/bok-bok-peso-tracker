// Runs every browser check against the LOCAL database: npm run e2e
// Needs `npm run db:start` first, and Chromium once: npx playwright-core install chromium
import { execSync, spawn } from 'node:child_process'
import { chromium } from 'playwright-core'

const keys = Object.fromEntries(
  execSync('npx supabase status -o env', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
    .split(/\r?\n/).map((l) => l.match(/^(\w+)="(.*)"$/)).filter(Boolean).map((m) => [m[1], m[2]]),
)
const { API_URL: api, ANON_KEY, SERVICE_ROLE_KEY } = keys
if (!api) throw new Error('The local database is not running. Start it with: npm run db:start')
if (!/^http:\/\/(127\.0\.0\.1|localhost):/.test(api)) throw new Error(`Refusing to test against ${api}`)

const env = {
  ...process.env, ANON_KEY, SERVICE_ROLE_KEY, E2E_API: api,
  VITE_SUPABASE_URL: api, VITE_SUPABASE_PUBLISHABLE_KEY: ANON_KEY,
  CHROMIUM_PATH: process.env.CHROMIUM_PATH ?? chromium.executablePath(),
}
const node = (args, extra) => spawn(process.execPath, args, { env: { ...env, ...extra }, stdio: 'inherit' })
const done = (p) => new Promise((r) => p.on('exit', (code) => r(code ?? 1)))
async function ready(url) {
  for (let i = 0; i < 60; i++) {
    if (await fetch(url).then((r) => r.ok, () => false)) return
    await new Promise((r) => setTimeout(r, 500))
  }
  throw new Error(`${url} did not start`)
}

// v0_1 signs in as two fixed test users and expects them to be new.
const headers = { apikey: SERVICE_ROLE_KEY, Authorization: `Bearer ${SERVICE_ROLE_KEY}` }
const { users } = await (await fetch(`${api}/auth/v1/admin/users?per_page=1000`, { headers })).json()
for (const u of users.filter((x) => ['owner@local.test', 'other@local.test'].includes(x.email))) {
  await fetch(`${api}/auth/v1/admin/users/${u.id}`, { method: 'DELETE', headers })
}

const vite = 'node_modules/vite/bin/vite.js'
if (await done(node([vite, 'build', '--logLevel', 'warn']))) process.exit(1)
// The built app, not the dev server: it is what people get, and it has the service worker.
const server = node([vite, 'preview', '--host', '127.0.0.1', '--port', '4183', '--strictPort'])
let failed = 0
try {
  const url = 'http://127.0.0.1:4183'
  await ready(url)
  // v0_1 times the quick-add form, so it runs alone.
  failed += await done(node(['e2e/v0_1.mjs'], { E2E_URL: url }))
  const rest = await Promise.all(['e2e/v0_2.mjs', 'e2e/pwa.mjs'].map((f) => done(node([f], { E2E_URL: url }))))
  failed += rest.reduce((a, b) => a + b, 0)
} finally {
  server.kill()
}
console.log(failed ? '\nSome browser checks FAILED' : '\nAll browser checks passed')
process.exit(failed ? 1 : 0)
