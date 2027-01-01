// Browser check of the Settings "App" section against a PRODUCTION build served by `vite preview`
// (the dev server has no service worker). Supabase is fully mocked: nothing real is read or deleted.
//
//   npx vite preview --port 4173 --strictPort &
//   CHROMIUM_PATH=... node e2e/pwa.mjs
import { chromium } from 'playwright-core'
import { execSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'

const APP = process.env.E2E_URL ?? 'http://127.0.0.1:4173'
const API = 'http://127.0.0.1:54421'
const CHROME = process.env.CHROMIUM_PATH
const SHOTS = process.env.SHOTS_DIR ?? 'e2e/shots'
if (!CHROME) throw new Error('Set CHROMIUM_PATH')
mkdirSync(SHOTS, { recursive: true })

let failures = 0
const check = (ok, msg) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${msg}`); if (!ok) failures++ }

const session = {
  access_token: 'x.y.z', refresh_token: 'r', token_type: 'bearer', expires_in: 99999,
  expires_at: Math.floor(Date.now() / 1000) + 99999,
  user: { id: '00000000-0000-0000-0000-000000000001', aud: 'authenticated', role: 'authenticated', email: 'me@test.local',
    user_metadata: { onboarded: true, display_name: 'Me' }, app_metadata: {}, created_at: new Date().toISOString() },
}

const browser = await chromium.launch({ executablePath: CHROME, headless: true })

async function run(label, viewport, mobile) {
  console.log(`\n== ${label} ${viewport.width}px ==`)
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 2, hasTouch: mobile, isMobile: mobile, serviceWorkers: 'allow' })
  await ctx.addInitScript((s) => {
    if (!localStorage.getItem('__seeded')) {
      localStorage.setItem('sb-127-auth-token', JSON.stringify(s))
      localStorage.setItem('ft.accountsView', 'list')
      localStorage.setItem('__seeded', '1')
    }
  }, session)
  let cleared = 0
  await ctx.route(`${API}/**`, (route) => {
    const u = route.request().url()
    const m = route.request().method()
    if (u.includes('/rpc/clear_all_data')) { cleared++; return route.fulfill({ status: 204, body: '' }) }
    if (u.includes('/auth/v1/logout')) return route.fulfill({ status: 204, body: '' })
    if (m === 'GET' || u.includes('/rpc/')) return route.fulfill({ status: 200, contentType: 'application/json', body: '[]' })
    return route.fulfill({ status: 201, contentType: 'application/json', body: '[]' })
  })
  const page = await ctx.newPage()
  const errors = []
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text()) })
  page.on('pageerror', (e) => errors.push(String(e)))

  await page.goto(`${APP}/settings`)
  await page.getByRole('heading', { name: 'App', exact: true }).waitFor()
  await page.evaluate(() => navigator.serviceWorker.ready)
  await page.waitForTimeout(500)
  check(await page.getByText(/^Version \d/).isVisible(), 'App section shows the version')
  check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'no horizontal scroll on Settings')
  await page.screenshot({ path: `${SHOTS}/pwa-${viewport.width}-settings.png`, fullPage: true })

  // No browser install offer yet (headless): the unavailable hint shows.
  check(await page.getByText(/has not offered installation/).isVisible(), 'install: shows the fallback hint with no browser prompt')

  // Fake the browser's install prompt.
  await page.evaluate(() => {
    const e = new Event('beforeinstallprompt', { cancelable: true })
    window.__prompted = 0
    e.prompt = async () => { window.__prompted++ }
    e.userChoice = Promise.resolve({ outcome: 'accepted' })
    window.dispatchEvent(e)
  })
  const installBtn = page.getByRole('button', { name: 'Install', exact: true })
  await installBtn.first().waitFor()
  check(true, 'install: Settings offers Install once the browser allows it')
  await installBtn.first().click()
  check((await page.evaluate(() => window.__prompted)) === 1, 'install: click triggers the browser prompt')
  check(await page.getByText(/has not offered installation/).isVisible(), 'install: prompt is single-use, hint returns')

  // Banner on Home (phones only).
  await page.evaluate(() => {
    const e = new Event('beforeinstallprompt', { cancelable: true })
    e.prompt = async () => {}
    e.userChoice = Promise.resolve({ outcome: 'dismissed' })
    window.dispatchEvent(e)
  })
  await page.goto(`${APP}/`)
  await page.evaluate(() => navigator.serviceWorker.ready)
  await page.evaluate(() => {
    const e = new Event('beforeinstallprompt', { cancelable: true })
    e.prompt = async () => {}
    e.userChoice = Promise.resolve({ outcome: 'dismissed' })
    window.dispatchEvent(e)
  })
  await page.waitForTimeout(300)
  const banner = page.getByText(/Install Bok-Bok Peso Tracker on your phone/)
  if (mobile) {
    check(await banner.isVisible(), 'install banner shows on the phone')
    await page.screenshot({ path: `${SHOTS}/pwa-${viewport.width}-install-banner.png` })
    check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'no horizontal scroll with the banner')
    await page.getByRole('button', { name: 'Dismiss' }).click()
    check(!(await banner.isVisible()), 'install banner dismisses')
    await page.reload()
    await page.evaluate(() => window.dispatchEvent(Object.assign(new Event('beforeinstallprompt', { cancelable: true }), { prompt: async () => {}, userChoice: Promise.resolve({ outcome: 'dismissed' }) })))
    await page.waitForTimeout(300)
    check(!(await banner.isVisible()), 'install banner stays dismissed after reload')
  } else {
    check(!(await banner.isVisible()), 'install banner is hidden on desktop (Settings still offers it)')
  }

  // Check for updates, nothing new.
  await page.goto(`${APP}/settings`)
  await page.evaluate(() => navigator.serviceWorker.ready)
  await page.getByRole('button', { name: 'Check for updates' }).click()
  await page.getByText('You have the latest version.').waitFor({ timeout: 8000 })
  check(true, 'update check: reports latest when nothing changed')

  // Ship a new build, then check again.
  execSync('npx vite build', { stdio: 'ignore' })
  await page.getByRole('button', { name: 'Check for updates' }).click()
  await page.getByText('A new version is ready. Updating reloads the app.').waitFor({ timeout: 15000 })
  check(true, 'update check: finds the new build and says so in Settings')
  const bar = page.getByText('A new version is ready.', { exact: true })
  check(await bar.isVisible(), 'update banner appears')
  check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'no horizontal scroll with the update banner')
  await page.screenshot({ path: `${SHOTS}/pwa-${viewport.width}-update.png` })
  await Promise.all([
    page.waitForNavigation({ waitUntil: 'load', timeout: 15000 }).catch(() => {}),
    page.getByRole('button', { name: 'Update', exact: true }).click(),
  ])
  await page.waitForTimeout(1500)
  await page.getByRole('heading', { name: 'App', exact: true }).waitFor()
  check(!(await page.getByText('A new version is ready.', { exact: true }).isVisible()), 'update applied: banner gone after reload')

  // Clear all data.
  await page.getByRole('button', { name: 'Clear all data' }).click()
  const confirm = page.getByRole('button', { name: 'Delete everything' })
  await confirm.waitFor()
  check(await confirm.isDisabled(), 'clear: confirm disabled until DELETE is typed')
  await page.getByLabel('Type DELETE to confirm').fill('delete')
  check(await confirm.isDisabled(), 'clear: lowercase "delete" does not unlock it')
  await page.screenshot({ path: `${SHOTS}/pwa-${viewport.width}-clear.png` })
  await page.getByLabel('Type DELETE to confirm').fill('DELETE')
  check(!(await confirm.isDisabled()), 'clear: DELETE unlocks it')
  // Watch the wipe itself: the login page then installs a fresh, empty service worker, so counting afterwards is a race.
  const wiped = { caches: 0, workers: 0 }
  await page.exposeFunction('reportWipe', (what) => { wiped[what]++ })
  const before = await page.evaluate(async () => {
    const del = CacheStorage.prototype.delete, un = ServiceWorkerRegistration.prototype.unregister
    CacheStorage.prototype.delete = async function (k) { const ok = await del.call(this, k); if (ok) await window.reportWipe('caches'); return ok }
    ServiceWorkerRegistration.prototype.unregister = async function () { const ok = await un.call(this); if (ok) await window.reportWipe('workers'); return ok }
    return { caches: (await caches.keys()).length, workers: (await navigator.serviceWorker.getRegistrations()).length }
  })
  await confirm.click()
  await page.waitForURL('**/login', { timeout: 10000 })
  check(cleared === 1, 'clear: the server wipe was called exactly once')
  const left = await page.evaluate(async () => ({
    ls: Object.keys(localStorage).filter((k) => k.startsWith('ft.') || k.startsWith('sb-')),
  }))
  check(left.ls.length === 0, `clear: device preferences and session removed (${left.ls.join(',') || 'none left'})`)
  for (let i = 0; i < 50 && (wiped.caches < before.caches || wiped.workers < before.workers); i++) await page.waitForTimeout(100)
  check(before.workers === 1 && wiped.workers === 1 && wiped.caches === before.caches, `clear: service worker and all ${before.caches} caches removed`)
  check(errors.length === 0, `no console errors${errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''}`)
  await ctx.close()
}

try {
  await run('phone', { width: 375, height: 812 }, true)
  await run('desktop', { width: 1280, height: 800 }, false)
} finally {
  await browser.close()
}
console.log(failures ? `\n${failures} FAILED` : '\nall passed')
process.exit(failures ? 1 : 0)
