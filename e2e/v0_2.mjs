// End-to-end check of the v0.2 Budget exit criteria against a LOCAL Supabase stack.
//
//   npm run e2e
//
// Creates a brand-new user each run (so the first-run state is real) and writes data. Never run it against a real project.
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

const USER = { email: `budget-${Date.now()}@local.test`, password: 'local-dev-password-1' }
let failures = 0
const check = (ok, msg) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${msg}`); if (!ok) failures++ }

const now = new Date()
const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate()
const spoken = (c) => {
  const a = Math.abs(c), p = Math.floor(a / 100), cents = a % 100
  const w = new Intl.NumberFormat('en-PH').format(p) + (p === 1 ? ' peso' : ' pesos')
  return cents === 0 ? w : w + ' and ' + cents + (cents === 1 ? ' centavo' : ' centavos')
}
const money = (page, c) => page.getByText(spoken(c), { exact: true }).first()
const peso = (c) => new Intl.NumberFormat('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(c / 100)

async function admin(path, init = {}) {
  const r = await fetch(`${API}${path}`, { ...init, headers: { apikey: SERVICE, Authorization: `Bearer ${SERVICE}`, 'Content-Type': 'application/json', ...init.headers } })
  if (!r.ok) throw new Error(`${path}: ${r.status} ${await r.text()}`)
  return r.status === 204 ? null : r.json()
}
const created = await admin('/auth/v1/admin/users', { method: 'POST', body: JSON.stringify({ ...USER, email_confirm: true, user_metadata: { onboarded: true } }) })

// rows as the service role sees them, to prove what was stored
const rows = (table, q = '') => admin(`/rest/v1/${table}?user_id=eq.${created.id}&${q}`)

const browser = await chromium.launch({ executablePath: CHROME, headless: true })
const ctx = await browser.newContext({ viewport: { width: 375, height: 812 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true })
const page = await ctx.newPage()
const consoleErrors = []
page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()) })
page.on('pageerror', (e) => consoleErrors.push(String(e)))
const shot = (n) => page.screenshot({ path: join(SHOTS, `v02-${n}.png`) })
const dialog = () => page.getByRole('dialog')
const noHScroll = async () => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)

async function openAdd(mode = 'Expense') {
  await page.getByRole('button', { name: 'Add transaction' }).click()
  if ((page.viewportSize()?.width ?? 1280) < 1024) await page.getByRole('menuitem', { name: new RegExp(mode) }).click()
}
async function keypad(amount) {
  for (const ch of amount) await dialog().getByRole('button', { name: ch === '.' ? 'Decimal point' : ch, exact: true }).click()
}
async function logExpense(category, amount) {
  await openAdd('Expense')
  await keypad(amount)
  const tile = dialog().getByRole('button', { name: new RegExp('^' + category) })
  // a brand-new Category has no history, so it sits behind "All"
  if (!(await tile.isVisible())) await dialog().getByRole('button', { name: 'All', exact: true }).click()
  await tile.click()
  await dialog().getByRole('button', { name: 'Save expense' }).click()
  await page.getByText('Expense saved').last().waitFor()
  await dialog().waitFor({ state: 'detached' })
  // The message must never get in the way of adding the next one.
  if ((page.viewportSize()?.width ?? 1280) < 1024) {
    await page.getByRole('button', { name: 'Add transaction' }).click()
    await page.getByRole('menuitem', { name: /Expense/ }).click({ trial: true, timeout: 1500 })
    await page.keyboard.press('Escape')
  }
}

// ------------------------------------------------------------------ sign in, one account
await page.goto(URL_APP)
await page.getByLabel('Email').fill(USER.email)
await page.getByLabel('Password').fill(USER.password)
await page.getByRole('button', { name: 'Sign in' }).click()
await page.getByText('Add your first account to start tracking.').waitFor()
await page.getByRole('link', { name: 'Add account' }).click()
await page.getByRole('button', { name: 'Add account' }).first().click()
await dialog().getByLabel('Name').fill('Cash')
await dialog().getByLabel('Type').selectOption({ label: 'Cash' })
await dialog().getByLabel('Opening balance (₱)').fill('50000')
await dialog().getByRole('button', { name: 'Add account' }).click()
await page.getByText('Account added').last().waitFor()
await dialog().waitFor({ state: 'detached' })
consoleErrors.length = 0

// ------------------------------------------------------------------ Budget screen, first run
const thursdays = (() => { let n = 0; for (let d = 1; d <= daysInMonth; d++) if (new Date(now.getFullYear(), now.getMonth(), d).getDay() === 4) n++; return n })()
await page.getByRole('link', { name: 'Budget' }).click()
await page.getByRole('heading', { name: 'Budget', level: 1 }).waitFor()
await page.getByText(/^Plan /).first().waitFor()
check(await page.getByText('Not set').first().isVisible(), 'first run: expected income reads "Not set"')
check(await page.getByRole('button', { name: /^Food/ }).first().isVisible(), 'first run: Food (daily) is a suggested Spending limit')
check(await page.getByRole('button', { name: /^Transport/ }).first().isVisible(), 'first run: Transport (daily) is a suggested Spending limit')
check(await page.getByRole('button', { name: 'Add giving' }).isVisible(), 'first run: "Add giving" is offered')
check((await rows('budgets')).length === 0, 'first run: no budget rows exist, nothing is enforced')
check((await rows('categories', 'name=eq.Charity')).length === 0, 'giving Categories are NOT created until the suggestion is tapped')
check(await noHScroll(), 'budget screen has no horizontal scroll at 375px')
const bar = await page.locator('nav[aria-label="Primary"]').last().evaluate((nav) => {
  const links = [...nav.querySelectorAll('a, button')].map((el) => el.getBoundingClientRect())
  return { count: links.length, minLeft: Math.min(...links.map((r) => r.left)), maxRight: Math.max(...links.map((r) => r.right)), minW: Math.min(...links.map((r) => r.width)) }
})
check(bar.count === 6 && bar.minLeft >= 0 && bar.maxRight <= 375 && bar.minW >= 50, `phone bar fits six items at 375px (min width ${Math.round(bar.minW)}px)`)
check(await page.getByRole('link', { name: 'Subs' }).isVisible(), 'phone bar labels Subscriptions as "Subs"')
await shot('01-budget-first-run-375')

// the form: a Type choice, and no "Other…"
await page.getByRole('button', { name: 'Add budget' }).first().click()
check(await dialog().getByRole('radio', { name: 'Spending limit' }).isVisible() && await dialog().getByRole('radio', { name: 'Subscription' }).isVisible(), 'the form has Type: Spending limit | Subscription')
const options = await dialog().getByLabel('Category').locator('option').allTextContents()
check(!options.some((o) => /Other…/.test(o)), 'the "Other… (type a name)" choice is gone from the Budget form')
await page.keyboard.press('Escape')
await dialog().waitFor({ state: 'detached' })

// ------------------------------------------------------------------ expected income + a daily Spending limit from the suggestion
await page.getByRole('button', { name: 'Edit expected income' }).click()
await dialog().getByLabel('Expected income (₱)').fill('20000')
await dialog().getByRole('button', { name: 'Save' }).click()
await page.getByText('Expected income saved').last().waitFor()
await dialog().waitFor({ state: 'detached' })

await page.getByRole('button', { name: /^Food/ }).first().click()
await dialog().getByLabel('Amount a day (₱)').fill('300')
await dialog().getByRole('button', { name: 'Add budget' }).click()
await page.getByText('Budget added').last().waitFor()
await dialog().waitFor({ state: 'detached' })
check(await page.getByRole('heading', { name: 'Today' }).isVisible(), 'a Today section appears for the daily Spending limit')
const food = await rows('budgets', 'select=cadence,type,budget_amounts(amount_centavos)')
check(food.length === 1 && food[0].type === 'spending' && food[0].budget_amounts[0].amount_centavos === 30000, 'stored as a Spending limit of 30000 centavos')

// ------------------------------------------------------------------ Add giving -> weekly Subscriptions in the Giving group
await page.getByRole('button', { name: 'Add giving' }).click()
await page.getByText('Giving added. Set an amount for each.').last().waitFor()
const names = ['Charity', 'Community fund', 'Family support', 'School fund']
for (const n of names) {
  check(await page.getByRole('button', { name: new RegExp('^' + n.replace(/[()]/g, '\\$&') + ', edit subscription') }).isVisible(), `${n} is a Subscription row`)
}
check(await page.getByRole('meter', { name: /Charity|Family support|School fund|Community/ }).count() === 0, 'Subscriptions have no bar and no "left"')
const tcats = await rows('categories', 'name=in.("Charity","Community fund","Family support","School fund")&select=name,kind,icon')
check(tcats.length === 4 && tcats.every((c) => c.kind === 'expense'), 'exactly four expense Categories were created')
const tb = await rows('budgets', 'type=eq.subscription&select=cadence,sub_group,budget_amounts(id)')
check(tb.length === 4 && tb.every((b) => b.cadence === 'weekly' && b.sub_group === 'giving' && b.budget_amounts.length === 0), 'four weekly Giving Subscriptions with no amount')
check(await page.getByRole('button', { name: 'Add giving' }).count() === 0, 'the suggestion disappears once all four exist')
await shot('02-budget-giving-375')

// Charity: 200 every Thursday -> counts the real Thursdays
await page.getByRole('button', { name: /^Charity, edit subscription/ }).click()
await dialog().getByLabel('Amount a week (₱)').fill('200')
await dialog().getByLabel('Due day (optional)').selectOption({ label: 'Every Thursday' })
await dialog().getByRole('button', { name: 'Save changes' }).click()
await page.getByText('Subscription saved').last().waitFor()
await dialog().waitFor({ state: 'detached' })
await page.getByText('Show the working').click()
check(await page.getByText(`₱200.00 × ${thursdays} Thursdays`, { exact: false }).first().isVisible(), `working counts the real due dates: ₱200.00 × ${thursdays} Thursdays`)
check(await money(page, 20000 * thursdays).isVisible(), `Charity counts as ₱${peso(20000 * thursdays)} (not days ÷ 7)`)
const charityCommitted = 20000 * thursdays

// ------------------------------------------------------------------ a Subscription from the form: Claude, with its logo
async function addSub(name, amount, dueLabel) {
  await page.getByRole('button', { name: 'Add budget' }).first().click()
  await dialog().getByRole('radio', { name: 'Subscription' }).click()
  await dialog().getByLabel('Name').fill(name)
  await dialog().getByLabel('Amount a month (₱)').fill(amount)
  if (dueLabel) await dialog().getByLabel('Due day (optional)').selectOption({ label: dueLabel })
}
await addSub('Claude', '1100', '5th of the month')
check(await dialog().getByText('Matched from the name').isVisible() && await dialog().getByText('Claude', { exact: true }).first().isVisible(), 'the logo follows the name: typing "Claude" matches the Claude logo')
await dialog().getByRole('button', { name: 'Add subscription' }).click()
await page.getByText('Subscription added').last().waitFor()
await dialog().waitFor({ state: 'detached' })
const claudeCat = await rows('categories', 'name=eq.Claude&select=id,kind,icon')
check(claudeCat.length === 1 && claudeCat[0].kind === 'expense' && claudeCat[0].icon === 'svc:claude', 'typing "Claude" created one expense Category with the Claude logo')
const claudeBudget = await rows('budgets', `category_id=eq.${claudeCat[0].id}&select=cadence,type,sub_group,due_day,budget_amounts(amount_centavos)`)
check(claudeBudget.length === 1 && claudeBudget[0].type === 'subscription' && claudeBudget[0].sub_group === 'subscription' && claudeBudget[0].cadence === 'monthly' && claudeBudget[0].due_day === 5 && claudeBudget[0].budget_amounts[0].amount_centavos === 110000, 'stored as a monthly Subscription due on the 5th at 110000 centavos')
check(await page.locator('img[src="/images/services/claude.svg"]').first().isVisible(), 'the Claude brand logo is shown')

await addSub('Codex', '1000')
await dialog().getByRole('button', { name: 'Add subscription' }).click()
await page.getByText('Subscription added').last().waitFor()
await dialog().waitFor({ state: 'detached' })
check(await page.locator('img[src="/images/services/codex.svg"]').first().isVisible(), 'the Codex logo is shown')

// the same name again is refused
await addSub('claude', '500')
await dialog().getByRole('button', { name: 'Add subscription' }).click()
await dialog().getByText(/already has a budget this month/).waitFor()
check((await rows('categories', 'name=ilike.claude')).length === 1, 'a duplicate name (any case) is refused, no second Category')
await page.keyboard.press('Escape')
await dialog().waitFor({ state: 'detached' })

// ------------------------------------------------------------------ the plan card: Subscriptions off first, still to pay
const committed = 110000 + 100000 + charityCommitted
check(await money(page, committed).isVisible(), `Subscriptions reads ₱${peso(committed)} (Claude + Codex + Charity)`)
check(await page.getByText(`Still to go ₱${peso(committed)}`).first().isVisible(), 'the plan card says what is still to go')
const spendingPlan = 30000 * daysInMonth
check(await money(page, 2_000_000 - committed - spendingPlan).isVisible(), `Unallocated = income − Subscriptions − Spending limits = ₱${peso(2_000_000 - committed - spendingPlan)}`)
check(await page.getByRole('button', { name: /Mark .* paid/ }).count() === 0, 'the Budget page has no Mark paid (it is for input only)')
await shot('03-budget-subscriptions-375')

// ------------------------------------------------------------------ Spending limit notices still work
await logExpense('Food', '250')
await page.getByText('₱50.00 left of today’s Food').waitFor()
check(true, 'a Spending limit still says "left" at 83%')
await logExpense('Food', '60')
await page.getByText('₱10.00 over today’s Food').waitFor()
check(true, 'and "over" past 100%')

// ------------------------------------------------------------------ the Subscriptions page
await page.getByRole('link', { name: 'Subs' }).click()
await page.getByRole('heading', { name: 'Subscriptions', level: 1 }).waitFor()
check(await page.getByRole('heading', { name: 'Subscriptions', level: 2 }).isVisible() && await page.getByRole('heading', { name: 'Giving' }).isVisible(), 'two lists: Subscriptions and Giving')
check(await page.getByText(/^(Unpaid|Not done|Past due|Due in|Due today)/).count() === 3, 'Claude, Codex and Charity start unpaid (Unpaid, or Past due / Due soon when they have a due day)')
check(await page.getByText('No amount yet').count() >= 3, 'giving with no amount yet read "No amount yet"')
check(await page.getByRole('button', { name: 'Add subscription' }).first().isVisible(), 'an Add subscription button is on the page')
check(await noHScroll(), 'subscriptions page has no horizontal scroll at 375px')
await shot('04-subscriptions-375')

// Mark paid: Claude, full amount
await page.getByRole('button', { name: 'Mark Claude paid' }).click()
check((await dialog().getByLabel('Amount (₱)').inputValue()) === '1100', 'Mark paid prefills the amount to pay')
await dialog().getByRole('button', { name: 'Mark paid' }).click()
await page.getByText('Claude marked paid').last().waitFor({ timeout: 8000 }).catch(async (e) => { console.log('DIALOG:', (await dialog().innerText().catch(() => 'none')).split('\n').join(' | ')); await shot('debug-markpaid'); throw e })
await dialog().waitFor({ state: 'detached' })
const claudeTx = await rows('transactions', `category_id=eq.${claudeCat[0].id}&select=kind,amount_centavos`)
check(claudeTx.length === 1 && claudeTx[0].kind === 'expense' && claudeTx[0].amount_centavos === 110000, 'Mark paid logged one ordinary expense of 110000 centavos')
await page.getByRole('button', { name: 'Mark Claude paid' }).waitFor({ state: 'detached' })
check(await page.getByText('Paid', { exact: true }).first().isVisible(), 'Claude flips to Paid and loses its button')

// a part payment: Codex 400 of 1000
await page.getByRole('button', { name: 'Mark Codex paid' }).click()
await dialog().getByLabel('Amount (₱)').fill('400')
await dialog().getByRole('button', { name: 'Mark paid' }).click()
await page.getByText('Codex marked paid').last().waitFor()
await dialog().waitFor({ state: 'detached' })
await page.getByText('Partly paid · ₱600.00 to go').first().waitFor()
check(true, 'a part payment reads "Partly paid · ₱600.00 to go"')
check((await page.getByRole('button', { name: 'Mark Codex paid' }).count()) === 1, 'Codex still offers Mark paid')

// ...and a payment logged in quick-add (not Mark paid) finishes it
await logExpense('Codex', '600')
await page.getByRole('link', { name: 'Subs' }).click()
await page.getByRole('heading', { name: 'Subscriptions', level: 1 }).waitFor()
await page.getByRole('button', { name: 'Mark Codex paid' }).waitFor({ state: 'detached' })
check(true, 'a quick-add expense on the Category counts: Codex is Paid')

// weekly Giving: the month tally, then this week's payment
check(await page.getByText(`Done 0 of ${thursdays} this month`).first().isVisible(), `the weekly Giving shows a tally: Done 0 of ${thursdays} this month`)
check(await page.locator('section', { has: page.getByRole('heading', { name: 'Giving' }) }).getByText(/paid/i).count() === 0, 'the Giving list never says "paid" (it says Done)')
await page.getByRole('button', { name: 'Mark Charity done' }).click()
check((await dialog().getByRole('button', { name: 'Mark done' }).count()) === 1 && (await dialog().getByRole('button', { name: 'Mark paid' }).count()) === 0, 'the Giving sheet says "Mark done", not "Mark paid"')
check((await dialog().getByLabel('Amount (₱)').inputValue()) === '200', 'a weekly payment prefills one week (₱200)')
await dialog().getByRole('button', { name: 'Mark done' }).click()
await page.getByText('Charity marked done').last().waitFor()
await dialog().waitFor({ state: 'detached' })
await page.getByText(`Done 1 of ${thursdays} this month`).first().waitFor()
check(true, 'marking this week paid moves the tally to 1')
await shot('05-subscriptions-paid-375')

// ------------------------------------------------------------------ Add subscription goes to the Budget form
await page.getByRole('button', { name: 'Add subscription' }).first().click()
await page.waitForURL('**/budget**')
await dialog().waitFor()
check((await dialog().getByRole('radiogroup', { name: 'Type' }).getByRole('radio', { name: 'Subscription' }).getAttribute('aria-checked')) === 'true', '"Add subscription" opens the Budget form with Type: Subscription')
check(!page.url().includes('add='), 'the ?add= flag is cleared from the URL')
await page.keyboard.press('Escape')
await dialog().waitFor({ state: 'detached' })

// ------------------------------------------------------------------ Home: Due soon (a Subscription due today, unpaid)
await addSub('Netflix', '549')
await dialog().getByLabel('Due day (optional)').selectOption({ value: String(now.getDate()) })
await dialog().getByRole('button', { name: 'Add subscription' }).click()
await page.getByText('Subscription added').last().waitFor()
await dialog().waitFor({ state: 'detached' })
await page.getByRole('link', { name: 'Home' }).click()
await page.getByRole('heading', { name: 'Budgets' }).waitFor()
await page.getByRole('heading', { name: 'Due soon' }).waitFor()
check(await page.getByText('Due today').first().isVisible(), 'Home lists the unpaid Netflix as "Due today"')
check(await page.locator('section', { hasText: 'Due soon' }).getByText('Claude').count() === 0, 'a paid Subscription does not appear in Due soon')
check(await page.getByRole('img', { name: /sad|alarm/i }).count() === 0, 'no mascot reacts')
await page.waitForTimeout(900) // let the entry animation finish
await page.getByRole('heading', { name: 'Due soon' }).scrollIntoViewIfNeeded()
await shot('06-home-due-soon-375')

// ------------------------------------------------------------------ delete categories (moves transactions first)
await page.goto(`${URL_APP}/settings/categories`)
await page.getByRole('heading', { name: 'Categories' }).waitFor()
await page.getByRole('button', { name: 'Add category' }).first().click()
await dialog().getByLabel('Name').fill('Othr')
await dialog().getByRole('button', { name: 'Add category' }).click()
await page.getByText('Category added').last().waitFor()
await dialog().waitFor({ state: 'detached' })
await page.getByRole('link', { name: 'Home' }).click()
await logExpense('Othr', '100')
await page.goto(`${URL_APP}/settings/categories`)
await page.getByRole('button', { name: 'Fees & Charges' }).click()
check(await dialog().getByRole('button', { name: 'Delete category' }).count() === 0, 'Fees & Charges has no Delete (the app uses it)')
await page.keyboard.press('Escape')
await dialog().waitFor({ state: 'detached' })
await page.getByRole('button', { name: 'Othr' }).click()
await dialog().getByRole('button', { name: 'Delete category' }).click()
await dialog().getByText(/1 transaction is on it/).waitFor()
await dialog().getByRole('button', { name: 'Move and delete' }).click()
await dialog().getByText('Choose a category to move these transactions to.').waitFor()
check(true, 'delete asks where to move the transaction before it will go')
await dialog().getByLabel('Move it to').selectOption({ label: 'Food' })
await dialog().getByRole('button', { name: 'Move and delete' }).click()
await page.getByText(/Category deleted\. 1 transaction moved\./).last().waitFor()
await dialog().waitFor({ state: 'detached' })
const othr = await rows('categories', 'name=eq.Othr&select=deleted_at')
check(othr.length === 1 && othr[0].deleted_at !== null, 'Othr is soft-deleted')
check(await page.getByRole('button', { name: 'Othr' }).count() === 0, 'Othr is gone from the list')
const food100 = await rows('transactions', 'amount_centavos=eq.10000&select=category_id')
const foodCat = await rows('categories', 'name=eq.Food&select=id')
check(food100.length === 1 && food100[0].category_id === foodCat[0].id, 'its transaction moved to Food, none lost')

// the default "Other" (nothing logged on it) deletes after one confirm
await page.getByRole('button', { name: 'Other', exact: true }).first().click()
await dialog().getByRole('button', { name: 'Delete category' }).click()
await dialog().getByText('Nothing has been logged on it.').waitFor()
await dialog().getByRole('button', { name: 'Delete category' }).click()
await page.getByText('Category deleted').last().waitFor()
await dialog().waitFor({ state: 'detached' })
check((await rows('categories', 'name=eq.Other&deleted_at=is.null')).length === 0, 'the default "Other" category is deleted')

// ------------------------------------------------------------------ desktop
await page.setViewportSize({ width: 1280, height: 900 })
for (const [path, heading] of [['/budget', 'Budget'], ['/subscriptions', 'Subscriptions']]) {
  await page.goto(`${URL_APP}${path}`)
  await page.getByRole('heading', { name: heading, level: 1 }).waitFor()
  check(await noHScroll(), `${path} has no horizontal scroll at 1280px`)
  await page.waitForTimeout(900) // let the entry animation finish
  await shot(`07${path.replace('/', '-')}-desktop-1280`)
}
check(await page.locator('aside').getByRole('link', { name: 'Subscriptions' }).isVisible(), 'desktop sidebar has the full "Subscriptions" label')

console.log(`\nconsole errors: ${consoleErrors.length}`)
consoleErrors.forEach((e) => console.log('  ' + e))
check(consoleErrors.length === 0, 'no console errors')

await browser.close()
console.log(failures === 0 ? '\nALL PASSED' : `\n${failures} FAILED`)
process.exit(failures === 0 ? 0 : 1)
