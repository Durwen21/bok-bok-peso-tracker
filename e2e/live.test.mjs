// Live-app checks. Signs in with EMAIL / PASSWORD from .env.local and verifies the running app
// against the real data behind it. READ-ONLY by default; the one write test is opt-in.
//
//   npm run test:live                       # read-only
//   E2E_ALLOW_WRITES=1 npm run test:live    # also exercises quick-add on a throwaway ₱1.23 expense
//
// Credentials are never printed, logged or placed in a test name.
import { after, afterEach, before, describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from 'playwright-core'
import { findChromium, loadConfig } from './support/env.mjs'


// On a phone the Add button opens a small menu (Expense, Income, Transfer); on desktop it opens the form.
async function openAdd(p, mode = 'Expense') {
  await p.getByRole('button', { name: 'Add transaction' }).click()
  if ((p.viewportSize()?.width ?? 1280) < 1024) await p.getByRole('menuitem', { name: new RegExp(mode) }).click()
}

const cfg = loadConfig()
const ARTIFACTS = join(process.cwd(), 'e2e', 'artifacts')
const ROUTES = [
  { path: '/', name: 'Home' },
  { path: '/activity', name: 'Activity' },
  { path: '/accounts', name: 'Accounts' },
  { path: '/settings', name: 'Settings' },
  { path: '/settings/categories', name: 'Categories' },
]

// ---------------------------------------------------------------- helpers (same wording as src/lib/money.ts)
function spoken(c) {
  const a = Math.abs(c), p = Math.floor(a / 100), cents = a % 100
  const peso = new Intl.NumberFormat('en-PH').format(p)
  const w = p === 1 ? 'peso' : 'pesos'
  return cents === 0 ? `${peso} ${w}` : `${peso} ${w} and ${cents} ${cents === 1 ? 'centavo' : 'centavos'}`
}
const spokenSigned = (c) => `${c < 0 ? 'Minus ' : ''}${spoken(c)}`
const pad = (n) => String(n).padStart(2, '0')
const sum = (rows, f) => rows.reduce((s, r) => s + f(r), 0)

async function api(path, { token, method = 'GET', body } = {}) {
  const res = await fetch(`${cfg.supabaseUrl}${path}`, {
    method,
    headers: { apikey: cfg.supabaseKey, Authorization: `Bearer ${token ?? cfg.supabaseKey}`, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  })
  return res
}

async function signInApi() {
  const res = await api('/auth/v1/token?grant_type=password', { method: 'POST', body: { email: cfg.email, password: cfg.password } })
  // Deliberately not including the response body: it can echo the email address.
  assert.equal(res.status, 200, `API sign-in with the configured credentials failed (HTTP ${res.status})`)
  return (await res.json()).access_token
}

async function fetchAll(table, select, token, filter = '', orderBy = 'id') {
  const out = []
  for (let offset = 0; ; offset += 1000) {
    const res = await api(`/rest/v1/${table}?select=${select}${filter}&order=${orderBy}&limit=1000&offset=${offset}`, { token })
    assert.equal(res.status, 200, `reading ${table} failed (HTTP ${res.status})`)
    const rows = await res.json()
    out.push(...rows)
    if (rows.length < 1000) return out
  }
}

async function snapshot(token) {
  const live = '&deleted_at=is.null'
  const [accounts, transactions, transfers, categories, balances] = await Promise.all([
    fetchAll('accounts', 'id,name,type,opening_balance_centavos,archived_at,institution', token, live),
    fetchAll('transactions', 'id,account_id,category_id,kind,amount_centavos,occurred_on,transfer_id,note', token, live),
    fetchAll('transfers', 'id,from_account_id,to_account_id,amount_centavos', token, live),
    fetchAll('categories', 'id,kind,slug', token, live),
    fetchAll('account_balances', 'account_id,balance_centavos', token, '', 'account_id'),
  ])
  return { accounts, transactions, transfers, categories, balances }
}

// ---------------------------------------------------------------- browser lifecycle
let browser, ctx, page, token, snap
const consoleErrors = []

async function newPage(viewport) {
  const c = await browser.newContext({ viewport, hasTouch: viewport.width < 600 })
  const p = await c.newPage()
  p.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(`${new URL(p.url()).pathname}: ${m.text().slice(0, 200)}`) })
  p.on('pageerror', (e) => consoleErrors.push(`pageerror: ${String(e).slice(0, 200)}`))
  return { c, p }
}

async function signInUi(p) {
  await p.goto(cfg.baseUrl)
  await p.waitForURL('**/login')
  await p.getByLabel('Email').fill(cfg.email)
  await p.getByLabel('Password').fill(cfg.password)
  await p.getByRole('button', { name: 'Sign in' }).click()
  await p.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 20000 })
}

before(async () => {
  browser = await chromium.launch({ executablePath: findChromium(), headless: true })
  token = await signInApi()
  snap = await snapshot(token)
})

after(async () => {
  await browser?.close()
})

afterEach(async (t) => {
  // Failure evidence. The password field is masked; the email may be visible in a login screenshot,
  // so the folder is git-ignored.
  if (t && t.passed === false && page) {
    mkdirSync(ARTIFACTS, { recursive: true })
    await page.screenshot({ path: join(ARTIFACTS, `${t.name.replace(/[^\w]+/g, '-').slice(0, 60)}.png`) }).catch(() => {})
  }
})

// ================================================================ data integrity (API only, read-only)
describe('data integrity', () => {
  test('every account balance equals opening balance + income − expense + transfers in − transfers out', () => {
    const balanceOf = new Map(snap.balances.map((b) => [b.account_id, b.balance_centavos]))
    for (const a of snap.accounts) {
      const txs = snap.transactions.filter((t) => t.account_id === a.id)
      const expected =
        a.opening_balance_centavos +
        sum(txs, (t) => (t.kind === 'income' ? t.amount_centavos : -t.amount_centavos)) +
        sum(snap.transfers.filter((x) => x.to_account_id === a.id), (x) => x.amount_centavos) -
        sum(snap.transfers.filter((x) => x.from_account_id === a.id), (x) => x.amount_centavos)
      assert.equal(balanceOf.get(a.id), expected, `balance for account "${a.name}" does not match its rows`)
    }
  })

  test('default categories were seeded for this user, including Fees & Charges', () => {
    const slugs = new Set(snap.categories.map((c) => c.slug).filter(Boolean))
    assert.ok(snap.categories.length >= 13, `expected the 13 default categories, found ${snap.categories.length}. If this user was created before the schema was applied, run: select public.seed_default_categories('<user id>');`)
    assert.ok(slugs.has('fees'), 'the Fees & Charges category (slug "fees") is missing, so transfer fees would fail')
    assert.ok(snap.categories.some((c) => c.kind === 'income') && snap.categories.some((c) => c.kind === 'expense'), 'need both income and expense categories')
  })

  test('money is stored as positive integer centavos', () => {
    for (const t of snap.transactions) {
      assert.ok(Number.isSafeInteger(t.amount_centavos) && t.amount_centavos > 0, `transaction ${t.id} has a non-integer or non-positive amount`)
    }
    for (const x of snap.transfers) {
      assert.ok(Number.isSafeInteger(x.amount_centavos) && x.amount_centavos > 0, `transfer ${x.id} has a non-integer or non-positive amount`)
    }
    for (const a of snap.accounts) assert.ok(Number.isSafeInteger(a.opening_balance_centavos), `account ${a.id} opening balance is not an integer`)
  })

  test('every transaction uses a category of its own kind', () => {
    const kind = new Map(snap.categories.map((c) => [c.id, c.kind]))
    for (const t of snap.transactions) assert.equal(kind.get(t.category_id), t.kind, `transaction ${t.id}: category kind mismatch`)
  })

  test('every transfer fee is an expense on the source account in Fees & Charges', () => {
    const transfers = new Map(snap.transfers.map((x) => [x.id, x]))
    const slug = new Map(snap.categories.map((c) => [c.id, c.slug]))
    for (const t of snap.transactions.filter((t) => t.transfer_id)) {
      const tr = transfers.get(t.transfer_id)
      assert.ok(tr, `fee ${t.id} points at a missing or deleted transfer`)
      assert.equal(t.kind, 'expense', `fee ${t.id} is not an expense`)
      assert.equal(t.account_id, tr.from_account_id, `fee ${t.id} is not on the transfer's source account`)
      assert.equal(slug.get(t.category_id), 'fees', `fee ${t.id} is not in Fees & Charges`)
    }
  })

  test('accounts.institution exists (migration applied) and holds only null, "none" or a logo id', () => {
    // snapshot() selects the column: if the migration were missing, the read would have failed with HTTP 400.
    for (const a of snap.accounts) {
      assert.ok(a.institution === null || /^[a-z0-9]{2,30}$/.test(a.institution), `account "${a.name}" has a malformed institution "${a.institution}"`)
    }
  })

  test('no transaction or transfer references an account outside this user', () => {
    const ids = new Set(snap.accounts.map((a) => a.id))
    for (const t of snap.transactions) assert.ok(ids.has(t.account_id), `transaction ${t.id} references an unknown account`)
    for (const x of snap.transfers) {
      assert.ok(ids.has(x.from_account_id) && ids.has(x.to_account_id), `transfer ${x.id} references an unknown account`)
    }
  })
})

// ================================================================ access control (API only, read-only)
describe('access control', () => {
  test('anonymous callers cannot read any table or view', async () => {
    for (const t of ['accounts', 'categories', 'transactions', 'transfers', 'account_balances']) {
      const res = await fetch(`${cfg.supabaseUrl}/rest/v1/${t}?select=*&limit=1`, { headers: { apikey: cfg.supabaseKey } })
      const body = await res.json().catch(() => null)
      const denied = res.status >= 400 || (Array.isArray(body) && body.length === 0)
      assert.ok(denied, `anonymous read of ${t} returned data (HTTP ${res.status})`)
    }
  })

  test('a wrong password is refused', async () => {
    const res = await api('/auth/v1/token?grant_type=password', { method: 'POST', body: { email: cfg.email, password: `${cfg.password}-wrong` } })
    assert.equal(res.status, 400)
  })

  test('public signup is disabled', async () => {
    const res = await api('/auth/v1/settings')
    assert.equal((await res.json()).disable_signup, true, 'signups are open on this project')
  })
})

// ================================================================ the app itself
describe('app (phone, 375px)', () => {
  before(async () => {
    const made = await newPage({ width: 375, height: 812 })
    ctx = made.c
    page = made.p
  })
  after(async () => { await ctx?.close() })

  test('signs in with the configured credentials', { timeout: 60000 }, async () => {
    await signInUi(page)
    assert.ok(!page.url().includes('/login'))
    assert.equal(await page.getByText('isn’t connected to Supabase').count(), 0, 'the not-configured banner is showing')
  })

  for (const r of ROUTES) {
    test(`${r.name} renders without errors or horizontal scroll`, { timeout: 60000 }, async () => {
      consoleErrors.length = 0
      await page.goto(cfg.baseUrl + r.path)
      await page.locator('main h1, main h2').first().waitFor({ timeout: 20000 })
      await page.waitForLoadState('networkidle')
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)
      assert.equal(overflow, false, `${r.name} scrolls horizontally at 375px`)
      assert.deepEqual(consoleErrors, [])
    })
  }

  test('Home total balance equals the sum of active accounts', { timeout: 60000 }, async (t) => {
    const active = snap.accounts.filter((a) => !a.archived_at)
    if (active.length === 0) return t.skip('no accounts yet')
    const balanceOf = new Map(snap.balances.map((b) => [b.account_id, b.balance_centavos]))
    const expected = sum(active, (a) => balanceOf.get(a.id) ?? 0)
    await page.goto(cfg.baseUrl + '/')
    const el = page.locator('section[aria-labelledby="total-h"] .sr-only').first()
    await el.waitFor({ timeout: 20000 })
    assert.equal((await el.textContent()).trim(), spokenSigned(expected))
  })

  test('a user with no accounts is invited to add one', { timeout: 60000 }, async (t) => {
    if (snap.accounts.length > 0) return t.skip('this user already has accounts')
    await page.goto(cfg.baseUrl + '/')
    await page.getByText('Add your first account to start tracking.').waitFor({ timeout: 20000 })
  })

  test('Home spent and earned this month match the raw rows (transfers excluded, fees included)', { timeout: 60000 }, async (t) => {
    if (snap.accounts.length === 0) return t.skip('no accounts yet (Home shows the first-run screen instead)')
    const now = new Date()
    const from = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-01`
    const to = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate())}`
    const inMonth = snap.transactions.filter((t) => t.occurred_on >= from && t.occurred_on <= to)
    const spent = sum(inMonth.filter((t) => t.kind === 'expense'), (t) => t.amount_centavos)
    const earned = sum(inMonth.filter((t) => t.kind === 'income'), (t) => t.amount_centavos)
    await page.goto(cfg.baseUrl + '/')
    const labels = page.locator('section[aria-labelledby="period-h"] .sr-only')
    // The section heading is also .sr-only and renders before the amounts load; wait for the amounts themselves.
    await labels.filter({ hasText: /^Income, / }).first().waitFor({ timeout: 20000 })
    const texts = (await labels.allTextContents()).map((s) => s.trim())
    assert.ok(texts.includes(`Expense, ${spoken(spent)}`), `spent: expected "Expense, ${spoken(spent)}", saw ${JSON.stringify(texts)}`)
    assert.ok(texts.includes(`Income, ${spoken(earned)}`), `earned: expected "Income, ${spoken(earned)}", saw ${JSON.stringify(texts)}`)
  })

  test('each account row on the Accounts screen shows its derived balance', { timeout: 60000 }, async (t) => {
    const active = snap.accounts.filter((a) => !a.archived_at)
    if (active.length === 0) return t.skip('no accounts yet')
    const balanceOf = new Map(snap.balances.map((b) => [b.account_id, b.balance_centavos]))
    await page.goto(cfg.baseUrl + '/accounts')
    await page.locator('main a').first().waitFor({ timeout: 20000 })
    for (const a of active) {
      const row = page.locator('main a').filter({ has: page.getByText(a.name, { exact: true }) }).first()
      const text = (await row.locator('.sr-only').first().textContent()).trim()
      assert.equal(text, spokenSigned(balanceOf.get(a.id)), `row for "${a.name}"`)
    }
  })

  test('quick-add opens with the keypad and a Save button', { timeout: 60000 }, async (t) => {
    if (snap.accounts.filter((a) => !a.archived_at).length === 0) return t.skip('no accounts yet')
    await page.goto(cfg.baseUrl + '/')
    await openAdd(page)
    const d = page.getByRole('dialog')
    await d.getByRole('group', { name: 'Amount keypad' }).waitFor()
    await d.getByRole('button', { name: /^Save expense/ }).waitFor()
    // empty amount is rejected, nothing is written
    await d.getByRole('button', { name: /^Save expense/ }).click()
    await d.getByText('Enter an amount greater than ₱0.00').waitFor()
    await d.getByRole('button', { name: 'Close' }).click()
  })

  // The account picker replaced a native <select>. Nothing here is saved: every dialog is closed unsaved.
  test('account picker lists every active account with its balance and can switch account', { timeout: 60000 }, async (t) => {
    const active = snap.accounts.filter((a) => !a.archived_at)
    if (active.length === 0) return t.skip('no accounts yet')
    const balanceOf = new Map(snap.balances.map((b) => [b.account_id, b.balance_centavos]))
    await page.goto(cfg.baseUrl + '/')
    await openAdd(page)
    const d = page.getByRole('dialog')
    const trigger = d.getByRole('button', { name: /^Account\b/ })
    await trigger.click()
    const list = d.getByRole('listbox')
    await list.waitFor()
    assert.equal(await list.getByRole('option').count(), active.length, 'one option per active account')
    for (const a of active) {
      const opt = list.getByRole('option').filter({ hasText: a.name }).first()
      assert.match(await opt.locator('.sr-only').first().textContent(), new RegExp(`^${spokenSigned(balanceOf.get(a.id)).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`), `balance shown for "${a.name}"`)
    }
    // Escape closes only the list; the sheet stays open
    await page.keyboard.press('Escape')
    await list.waitFor({ state: 'detached' })
    assert.equal(await d.count(), 1, 'Escape must not close the whole sheet')
    // choosing another account updates the trigger
    if (active.length > 1) {
      const currentName = (await trigger.locator('span.truncate').textContent()).trim()
      const other = active.find((a) => a.name !== currentName)
      await trigger.click()
      await d.getByRole('listbox').getByRole('option').filter({ hasText: other.name }).first().click()
      assert.ok((await trigger.textContent()).includes(other.name), 'trigger shows the chosen account')
    }
    await d.getByRole('button', { name: 'Close' }).click()
  })

  // Opens the "Add account" form and closes it unsaved: nothing is written.
  test('account form has a logo picker: Automatic by default, a tile can be selected', { timeout: 60000 }, async () => {
    await page.goto(cfg.baseUrl + '/accounts')
    await page.getByRole('button', { name: /Add account/ }).first().click()
    const d = page.getByRole('dialog')
    const logo = d.getByRole('group', { name: 'Logo' })
    await logo.waitFor()
    assert.equal(await logo.getByRole('button', { name: 'Automatic' }).getAttribute('aria-pressed'), 'true')
    assert.equal(await logo.getByRole('button', { name: 'No logo' }).getAttribute('aria-pressed'), 'false')
    await logo.getByRole('button', { name: 'Wise' }).click()
    assert.equal(await logo.getByRole('button', { name: 'Wise' }).getAttribute('aria-pressed'), 'true')
    assert.equal(await logo.getByRole('button', { name: 'Automatic' }).getAttribute('aria-pressed'), 'false')
    await d.getByRole('button', { name: 'Close' }).click()
  })

  test('transfer form blocks choosing the same account for From and To', { timeout: 60000 }, async (t) => {
    if (snap.accounts.filter((a) => !a.archived_at).length < 2) return t.skip('needs two accounts')
    await page.goto(cfg.baseUrl + '/')
    await openAdd(page)
    const d = page.getByRole('dialog')
    await d.getByRole('radio', { name: 'Transfer' }).click()
    // The default From/To come from recent activity, which loads after the sheet opens: let it settle first.
    await page.waitForLoadState('networkidle')
    const from = d.getByRole('button', { name: /^From\b/ })
    const to = d.getByRole('button', { name: /^To\b/ })
    const toName = (await to.locator('span.truncate').textContent()).trim()
    await from.click()
    const blocked = d.getByRole('listbox').getByRole('option', { name: new RegExp(`^${toName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`) }).first()
    assert.equal(await blocked.getAttribute('aria-disabled'), 'true', `"${toName}" is the To account, so it must be disabled in From`)
    await d.getByRole('button', { name: 'Close' }).click()
  })
})

describe('app (desktop, 1280px)', () => {
  before(async () => {
    const made = await newPage({ width: 1280, height: 800 })
    ctx = made.c
    page = made.p
    await signInUi(page)
  })
  after(async () => { await ctx?.close() })

  for (const r of ROUTES) {
    test(`${r.name} renders without errors or horizontal scroll`, { timeout: 60000 }, async () => {
      consoleErrors.length = 0
      await page.goto(cfg.baseUrl + r.path)
      await page.locator('main h1, main h2').first().waitFor({ timeout: 20000 })
      await page.waitForLoadState('networkidle')
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)
      assert.equal(overflow, false, `${r.name} scrolls horizontally at 1280px`)
      assert.deepEqual(consoleErrors, [])
    })
  }

  test('sign out ends the session and protects the app', { timeout: 60000 }, async () => {
    await page.goto(cfg.baseUrl + '/settings')
    await page.getByRole('button', { name: 'Sign out' }).click()
    await page.waitForURL('**/login')
    await page.goto(cfg.baseUrl + '/accounts')
    await page.waitForURL('**/login')
  })
})

// ================================================================ opt-in: writes a throwaway expense, then removes it
describe('quick-add write path', { skip: cfg.allowWrites ? false : 'set E2E_ALLOW_WRITES=1 to enable (writes a ₱1.23 expense, then deletes it)' }, () => {
  const TAG = `[e2e] smoke ${Date.now()}`

  before(async () => {
    const made = await newPage({ width: 375, height: 812 })
    ctx = made.c
    page = made.p
    await signInUi(page)
  })
  after(async () => { await ctx?.close() })

  test('saving an expense changes the total by exactly ₱1.23, and deleting it restores it', { timeout: 120000 }, async () => {
    const total = async () => sum((await fetchAll('account_balances', 'account_id,balance_centavos', token, '', 'account_id')), (b) => b.balance_centavos)
    const before = await total()

    await page.goto(cfg.baseUrl + '/')
    await openAdd(page)
    const d = page.getByRole('dialog')
    for (const ch of '1.23') await d.getByRole('button', { name: ch === '.' ? 'Decimal point' : ch, exact: true }).click()
    await d.locator('button[aria-pressed]').first().click() // first category tile
    await d.getByRole('button', { name: 'Note' }).click()
    await d.getByLabel('Note').fill(TAG)
    await d.getByRole('button', { name: 'Save expense' }).click()
    await page.getByText('Expense saved').last().waitFor()

    assert.equal(await total(), before - 123, 'the total did not drop by exactly 123 centavos')

    await page.goto(cfg.baseUrl + '/activity')
    await page.locator('main li button', { hasText: TAG }).first().click()
    await page.getByRole('button', { name: 'Delete transaction' }).click()
    await page.getByRole('button', { name: 'Delete', exact: true }).click()
    await page.getByText('Transaction deleted').last().waitFor()

    assert.equal(await total(), before, 'the total was not restored after deleting the test expense')
    const left = await fetchAll('transactions', 'id', token, `&note=eq.${encodeURIComponent(TAG)}&deleted_at=is.null`)
    assert.equal(left.length, 0, 'the test expense is still visible')
  })
})
