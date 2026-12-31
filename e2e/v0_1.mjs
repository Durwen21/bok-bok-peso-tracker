// End-to-end check of the v0.1 exit criteria against a LOCAL Supabase stack.
//
//   npm run e2e
//
// Never run this against a real project: it creates users and writes data.
import { chromium } from 'playwright-core'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'

const URL_APP = process.env.E2E_URL ?? 'http://127.0.0.1:5173'
const API = process.env.E2E_API ?? 'http://127.0.0.1:54421'
const SERVICE = process.env.SERVICE_ROLE_KEY
const ANON = process.env.ANON_KEY
const CHROME = process.env.CHROMIUM_PATH
const SHOTS = process.env.SHOTS_DIR ?? 'e2e/shots'
if (!SERVICE || !ANON || !CHROME) throw new Error('Set SERVICE_ROLE_KEY, ANON_KEY and CHROMIUM_PATH')
mkdirSync(SHOTS, { recursive: true })

const OWNER = { email: 'owner@local.test', password: 'local-dev-password-1' }
const OTHER = { email: 'other@local.test', password: 'other-dev-password-1' }


// On a phone the Add button opens a small menu (Expense, Income, Transfer); on desktop it opens the form.
async function openAdd(p, mode = 'Expense') {
  await p.getByRole('button', { name: 'Add transaction' }).click()
  if ((p.viewportSize()?.width ?? 1280) < 1024) await p.getByRole('menuitem', { name: new RegExp(mode) }).click()
}

let failures = 0
const check = (ok, msg) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${msg}`); if (!ok) failures++ }

// same wording as src/lib/money.ts spokenMoney()
function spoken(c) {
  const a = Math.abs(c), p = Math.floor(a / 100), cents = a % 100
  const peso = new Intl.NumberFormat('en-PH').format(p)
  const w = p === 1 ? 'peso' : 'pesos'
  return cents === 0 ? `${peso} ${w}` : `${peso} ${w} and ${cents} ${cents === 1 ? 'centavo' : 'centavos'}`
}

async function createUser(u) {
  const r = await fetch(`${API}/auth/v1/admin/users`, {
    method: 'POST',
    headers: { apikey: SERVICE, Authorization: `Bearer ${SERVICE}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...u, email_confirm: true, user_metadata: { onboarded: true } }),
  })
  if (!r.ok) throw new Error(`createUser ${u.email}: ${r.status} ${await r.text()}`)
}

await createUser(OWNER)
await createUser(OTHER)

const browser = await chromium.launch({ executablePath: CHROME, headless: true })
const ctx = await browser.newContext({ viewport: { width: 375, height: 812 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true })
const page = await ctx.newPage()
const consoleErrors = []
page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()) })
page.on('pageerror', (e) => consoleErrors.push(String(e)))

const shot = (name) => page.screenshot({ path: join(SHOTS, `${name}.png`) })
const dialog = () => page.getByRole('dialog')
const rowSpoken = async (name) =>
  (await page.locator('main a', { hasText: name }).first().locator('.sr-only').first().textContent())?.trim()

// ------------------------------------------------------------------ auth
await page.goto(URL_APP)
await page.waitForURL('**/login')
await page.getByLabel('Email').fill(OWNER.email)
await page.getByLabel('Password').fill('wrong-password-here')
await page.getByRole('button', { name: 'Sign in' }).click()
await page.getByText('Email or password is incorrect.').waitFor()
check(true, 'wrong password shows a clear error')
await page.getByLabel('Password').fill(OWNER.password)
await page.getByRole('button', { name: 'Sign in' }).click()
await page.waitForURL((u) => !u.pathname.startsWith('/login'))
 await page.getByText('Add your first account to start tracking.').waitFor()
check(!page.url().includes('/login'), 'valid sign-in lands in the app')
consoleErrors.length = 0 // the deliberate wrong-password request above logs one expected 400

// ------------------------------------------------------------------ empty state + accounts
check(await page.getByText('Add your first account to start tracking.').isVisible(), 'first run shows the empty state')
await shot('01-home-empty-375')
await page.getByRole('link', { name: 'Add account' }).click()

async function addAccount(name, type, opening, owed = false) {
  await page.getByRole('button', { name: 'Add account' }).first().click()
  const d = dialog()
  await d.getByLabel('Name').fill(name)
  await d.getByLabel('Type').selectOption({ label: type })
  if (opening) await d.getByLabel('Opening balance (₱)').fill(opening)
  if (owed) await d.getByLabel(/I owe this amount/).check()
  await d.getByRole('button', { name: 'Add account' }).click()
  await page.getByText('Account added').last().waitFor()
  await dialog().waitFor({ state: 'detached' })
}
await addAccount('Cash', 'Cash', '5000')
await addAccount('GCash', 'E-wallet', '')
await addAccount('Visa', 'Credit card', '')
check((await rowSpoken('Cash')) === spoken(500000), 'Cash opening balance shows as ₱5,000.00')
await shot('02-accounts-375')

// ------------------------------------------------------------------ quick-add (hero)
async function keypad(amount) {
  for (const ch of amount) {
    await dialog().getByRole('button', { name: ch === '.' ? 'Decimal point' : ch, exact: true }).click()
  }
}
await page.getByRole('link', { name: 'Home' }).click()
const t0 = Date.now()
await openAdd(page)
await keypad('1250.5')
await dialog().getByRole('button', { name: /^Food/ }).click()
await shot('03-quickadd-375')
await dialog().getByRole('button', { name: 'Save expense' }).click()
await page.getByText('Expense saved').last().waitFor()
const elapsed = Date.now() - t0
check(elapsed < 5000, `quick-add (open → 6 keypad taps → category → save) took ${elapsed} ms (script speed; a human needs ${6 + 1 + 1 + 1} taps)`)

await page.getByLabel('Total balance').waitFor().catch(() => {})
// Account pickers are custom listboxes (logos + balances), not native <select>s
async function pickAccount(label, name) {
  await dialog().getByRole('button', { name: new RegExp('^' + label + '\\b') }).click()
  await dialog().getByRole('option', { name: new RegExp('^' + name + '\\b') }).click()
}
// ------------------------------------------------------------------ income, transfer with fee
await openAdd(page, 'Income')
await dialog().getByRole('radio', { name: 'Income' }).click()
await keypad('8000')
await dialog().getByRole('button', { name: /^Salary/ }).click()
await pickAccount('Account', 'GCash')
await dialog().getByRole('button', { name: 'Save income' }).click()
await page.getByText('Income saved').last().waitFor()

await openAdd(page, 'Transfer')
await dialog().getByRole('radio', { name: 'Transfer' }).click()
await keypad('1000')
await pickAccount('To', 'Visa') // the form fills in both sides, and an account can't be picked on both
await pickAccount('From', 'Cash')
await pickAccount('To', 'GCash')
await dialog().getByLabel('Transfer fee (optional)').fill('10')
await dialog().getByRole('button', { name: 'Save transfer' }).click()
await page.getByText('Transfer saved').last().waitFor()

// validation: zero amount must be rejected, not saved
await openAdd(page)
await dialog().getByRole('button', { name: /^Food/ }).click()
await dialog().getByRole('button', { name: 'Save expense' }).click()
check(await dialog().getByText('Enter an amount greater than ₱0.00').isVisible(), 'empty amount is rejected with a clear message')
await dialog().getByRole('button', { name: 'Close' }).click()

// ------------------------------------------------------------------ balances = opening + transactions
await page.getByRole('link', { name: 'Accounts' }).click()
await page.locator('main a', { hasText: 'Cash' }).first().waitFor()
const cash = 500000 - 125050 - 100000 - 1000
const gcash = 800000 + 100000
check((await rowSpoken('Cash')) === spoken(cash), `Cash = 5,000 − 1,250.50 − 1,000 − 10 fee = ${spoken(cash)}`)
check((await rowSpoken('GCash')) === spoken(gcash), `GCash = 8,000 + 1,000 transfer = ${spoken(gcash)}`)
check((await rowSpoken('Visa')) === spoken(0), 'Visa untouched at ₱0')
await shot('04-accounts-after-375')

await page.getByRole('link', { name: 'Home' }).click()
await page.locator('#period-h + div, section[aria-labelledby="period-h"]').first().waitFor()
const spentSpoken = spoken(125050 + 1000)
const sr = await page.locator('section[aria-labelledby="period-h"] .sr-only').allTextContents()
check(sr.some((t) => t.includes(spentSpoken)), `This month spent = ${spentSpoken} (transfer excluded, fee included)`)
check(sr.some((t) => t.includes(spoken(800000))), `This month earned = ${spoken(800000)} (transfer excluded)`)
await shot('05-home-375')
await page.emulateMedia({ colorScheme: 'dark' })
await page.waitForTimeout(450) // let colour transitions finish before the screenshot
await shot('05-home-375-dark')
await page.emulateMedia({ colorScheme: 'light' })

// ------------------------------------------------------------------ activity: search, filter, edit, delete
await page.getByRole('link', { name: 'History' }).click()
await page.locator('main li').first().waitFor()
await shot('06-activity-375')
await page.getByLabel('Search').fill('Food')
await page.waitForTimeout(500)
check((await page.locator('main li').count()) === 1, 'search "Food" finds exactly the food expense')
await page.getByLabel('Search').fill('')
await page.waitForTimeout(500)

await page.locator('main li button', { hasText: 'Food' }).first().click()
await dialog().getByRole('button', { name: 'Delete transaction' }).click()
await page.getByRole('button', { name: 'Delete', exact: true }).click()
await page.getByText('Transaction deleted').last().waitFor()
await page.getByRole('link', { name: 'Accounts' }).click()
await page.locator('main a', { hasText: 'Cash' }).first().waitFor()
check((await rowSpoken('Cash')) === spoken(cash + 125050), 'deleting the expense restores the Cash balance')

// ------------------------------------------------------------------ persistence: reload + second browser context
await page.reload()
await page.locator('main a', { hasText: 'GCash' }).first().waitFor()
check((await rowSpoken('GCash')) === spoken(gcash), 'same data after a full reload')
const desk = await browser.newContext({ viewport: { width: 1280, height: 800 } })
const dp = await desk.newPage()
dp.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(`[desktop] ${m.text()}`) })
await dp.goto(URL_APP)
await dp.getByLabel('Email').fill(OWNER.email)
await dp.getByLabel('Password').fill(OWNER.password)
await dp.getByRole('button', { name: 'Sign in' }).click()
await dp.getByText('Total balance').waitFor()
check(true, 'second device (desktop) signs in and sees the data')
await dp.waitForTimeout(600)
await dp.screenshot({ path: join(SHOTS, '07-home-1280.png') })
await dp.emulateMedia({ colorScheme: 'dark' })
await dp.waitForTimeout(450)
await dp.screenshot({ path: join(SHOTS, '07-home-1280-dark.png') })
await dp.emulateMedia({ colorScheme: 'light' })
await dp.getByRole('link', { name: 'History' }).click()
await dp.getByText('Category', { exact: true }).first().waitFor()
await dp.waitForTimeout(400)
await dp.screenshot({ path: join(SHOTS, '08-activity-1280.png') })
await openAdd(dp)
await dp.getByLabel('Amount').waitFor()
await dp.waitForTimeout(400)
await dp.screenshot({ path: join(SHOTS, '09-quickadd-1280.png') })
const overflow = await dp.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)
check(!overflow, 'no horizontal page scroll at 1280px')
const overflowMobile = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)
check(!overflowMobile, 'no horizontal page scroll at 375px')

// ------------------------------------------------------------------ RLS from outside the app
const tok = await (await fetch(`${API}/auth/v1/token?grant_type=password`, {
  method: 'POST', headers: { apikey: ANON, 'Content-Type': 'application/json' }, body: JSON.stringify(OTHER),
})).json()
for (const t of ['accounts', 'transactions', 'transfers', 'categories']) {
  const rows = await (await fetch(`${API}/rest/v1/${t}?select=id`, { headers: { apikey: ANON, Authorization: `Bearer ${tok.access_token}` } })).json()
  const expected = t === 'categories' ? 13 : 0 // other user only sees their own seeded categories
  check(Array.isArray(rows) && rows.length === expected, `other user sees ${expected} ${t} rows (none of the owner's)`)
}
const anonRes = await fetch(`${API}/rest/v1/accounts?select=id`, { headers: { apikey: ANON } })
check(anonRes.status === 401 || anonRes.status === 403 || (await anonRes.json().catch(() => [])).length === 0, 'anonymous request reads nothing')

// ------------------------------------------------------------------ account detail, edit, archive; categories
await page.getByRole('link', { name: 'Accounts' }).click()
await page.locator('main a', { hasText: 'Visa' }).first().click()
await page.getByRole('heading', { name: 'Visa' }).waitFor()
check(true, 'account detail opens from the statement')
await page.getByRole('button', { name: 'Edit account' }).click()
await dialog().getByRole('button', { name: 'Archive account' }).click()
await page.getByText('Account archived').last().waitFor()
await page.locator('nav[aria-label="Primary"] a', { hasText: 'Accounts' }).last().click()
await page.getByText('Archived (1)').waitFor()
check(true, 'archived account moves under Archived')

await page.getByRole('link', { name: 'Home' }).click()
await page.getByRole('link', { name: 'Settings' }).click()
await page.getByRole('link', { name: 'Categories' }).click()
await page.getByRole('button', { name: 'Add category' }).click()
await dialog().getByLabel('Name').fill('Pets')
await dialog().getByRole('button', { name: 'Add category' }).click()
await page.getByText('Category added').last().waitFor()
check(await page.getByRole('button', { name: 'Pets' }).isVisible(), 'a new category is created')
await shot('10-categories-375')

// ------------------------------------------------------------------ sign out
await page.getByRole('link', { name: 'Settings' }).first().click().catch(() => {})
await page.getByRole('link', { name: 'Home' }).click()
await page.getByRole('link', { name: 'Settings' }).click()
await page.getByRole('button', { name: 'Sign out' }).click()
await page.waitForURL('**/login')
check(true, 'sign out returns to the login screen')

check(consoleErrors.length === 0, `no console errors (${consoleErrors.length}${consoleErrors.length ? ': ' + consoleErrors.slice(0, 3).join(' | ') : ''})`)
await browser.close()
console.log(failures === 0 ? '\nALL CHECKS PASSED' : `\n${failures} CHECK(S) FAILED`)
process.exit(failures === 0 ? 0 : 1)
