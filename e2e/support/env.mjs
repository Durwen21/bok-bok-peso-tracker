// Test configuration for the live-app suite (e2e/live.test.mjs).
//
// Credentials come from .env.local as plain EMAIL and PASSWORD. They are deliberately NOT
// prefixed with VITE_: Vite exposes every VITE_* variable in the public JS bundle, and a
// password must never be there. They are never printed or put in a test name.
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from 'playwright-core'

const root = process.cwd()

function parseEnvFile(name) {
  const file = join(root, name)
  if (!existsSync(file)) return {}
  const out = {}
  for (const raw of readFileSync(file, 'utf8').split(/\r?\n/)) {
    const line = raw.trim()
    if (!line || line.startsWith('#')) continue
    const eq = line.indexOf('=')
    if (eq < 1) continue
    let v = line.slice(eq + 1).trim()
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1)
    out[line.slice(0, eq).trim()] = v
  }
  return out
}

/** First non-empty value wins. Empty strings count as unset, so blank placeholders are harmless. */
const first = (...vals) => vals.find((v) => typeof v === 'string' && v.trim() !== '')

export function loadConfig() {
  const local = parseEnvFile('.env.local') // credentials + overrides: the source of truth
  const live = parseEnvFile('.env.live.local') // the live Supabase project's URL and publishable key
  const env = process.env

  // Precedence: an explicit E2E_* shell override > .env.local > a generic shell variable.
  // (.env.local beats a plain EMAIL/PASSWORD in the shell, so a stray system-wide one cannot win.)
  const email = first(env.E2E_EMAIL, local.EMAIL, env.EMAIL)
  const password = first(env.E2E_PASSWORD, local.PASSWORD, env.PASSWORD)
  const baseUrl = first(env.E2E_BASE_URL, local.E2E_BASE_URL)
  const supabaseUrl = first(env.E2E_SUPABASE_URL, local.E2E_SUPABASE_URL, live.VITE_SUPABASE_URL)
  const supabaseKey = first(
    env.E2E_SUPABASE_KEY, local.E2E_SUPABASE_KEY, live.VITE_SUPABASE_PUBLISHABLE_KEY, live.VITE_SUPABASE_ANON_KEY,
  )

  const missing = []
  if (!email) missing.push('EMAIL')
  if (!password) missing.push('PASSWORD')
  if (!baseUrl) missing.push('E2E_BASE_URL')
  if (!supabaseUrl) missing.push('Supabase URL (.env.live.local VITE_SUPABASE_URL)')
  if (!supabaseKey) missing.push('Supabase publishable key (.env.live.local)')
  if (missing.length) {
    throw new Error(
      `Live tests are not configured. Missing: ${missing.join(', ')}.\n` +
        'Put EMAIL, PASSWORD and E2E_BASE_URL in .env.local (see .env.example). Values are never printed.',
    )
  }

  return {
    email,
    password,
    baseUrl: baseUrl.replace(/\/+$/, ''),
    supabaseUrl: supabaseUrl.replace(/\/+$/, ''),
    supabaseKey,
    allowWrites: first(env.E2E_ALLOW_WRITES, local.E2E_ALLOW_WRITES) === '1',
  }
}

/** Playwright's own Chromium if installed, else the newest one found in the shared browser cache. */
export function findChromium() {
  const explicit = first(process.env.CHROMIUM_PATH)
  if (explicit && existsSync(explicit)) return explicit
  try {
    const own = chromium.executablePath()
    if (own && existsSync(own)) return own
  } catch {
    /* not installed through this playwright version; fall through */
  }
  const caches = [
    process.env.PLAYWRIGHT_BROWSERS_PATH,
    process.env.LOCALAPPDATA && join(process.env.LOCALAPPDATA, 'ms-playwright'),
    process.env.HOME && join(process.env.HOME, '.cache', 'ms-playwright'),
    process.env.HOME && join(process.env.HOME, 'Library', 'Caches', 'ms-playwright'),
  ].filter(Boolean)
  for (const dir of caches) {
    if (!existsSync(dir)) continue
    const builds = readdirSync(dir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))
    for (const b of builds) {
      for (const rel of ['chrome-win64/chrome.exe', 'chrome-win/chrome.exe', 'chrome-linux/chrome', 'chrome-mac/Chromium.app/Contents/MacOS/Chromium']) {
        const p = join(dir, b, rel)
        if (existsSync(p)) return p
      }
    }
  }
  throw new Error('No Chromium found. Run `npx playwright-core install chromium` or set CHROMIUM_PATH.')
}
