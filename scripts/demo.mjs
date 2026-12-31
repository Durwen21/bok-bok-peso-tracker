// Fills the LOCAL database with a made-up person's money, so there is something to look at.
//
//   npm run demo
//
// Talks only to 127.0.0.1. Running it again replaces the demo user's data.
import { execSync } from 'node:child_process'
import { writeFileSync, existsSync } from 'node:fs'

const LOGIN = { email: 'ana@demo.local', password: 'demo-password' }

const status = {}
for (const line of execSync('npx supabase status -o env', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).split(/\r?\n/)) {
  const m = line.match(/^(\w+)="(.*)"$/)
  if (m) status[m[1]] = m[2]
}
const { API_URL: api, ANON_KEY: anon, SERVICE_ROLE_KEY: service } = status
if (!api || !anon || !service) throw new Error('The local database is not running. Start it with: npm run db:start')
if (!/^http:\/\/(127\.0\.0\.1|localhost):/.test(api)) throw new Error(`Refusing to write demo data to ${api}`)

async function call(path, key, { method = 'POST', body, token = key } = {}) {
  const r = await fetch(api + path, {
    method, body: body && JSON.stringify(body),
    headers: { apikey: key, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Prefer: 'return=representation' },
  })
  const text = await r.text()
  if (!r.ok) throw new Error(`${method} ${path}: ${r.status} ${text}`)
  return text ? JSON.parse(text) : null
}

const { users } = await call('/auth/v1/admin/users?per_page=1000', service, { method: 'GET' })
const old = users.find((u) => u.email === LOGIN.email)
if (old) await call(`/auth/v1/admin/users/${old.id}`, service, { method: 'DELETE' })
await call('/auth/v1/admin/users', service, { body: { ...LOGIN, email_confirm: true, user_metadata: { display_name: 'Ana', onboarded: true } } })

// From here on, act as Ana, so the same access rules apply as in the app.
const { access_token: token } = await call('/auth/v1/token?grant_type=password', anon, { body: LOGIN })
const add = (table, body) => call(`/rest/v1/${table}`, anon, { body, token })
const categories = await call('/rest/v1/categories?select=id,name,kind', anon, { method: 'GET', token })
const cat = (name) => {
  const c = categories.find((x) => x.name === name)
  if (!c) throw new Error(`No category called ${name}`)
  return c
}

// DEMO_TODAY=2026-11-20 pins the story to a date, for repeatable screenshots.
const today = process.env.DEMO_TODAY ? new Date(`${process.env.DEMO_TODAY}T12:00:00`) : new Date()
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const daysAgo = (n) => { const d = new Date(today); d.setDate(d.getDate() - n); return d }
const pesos = (n) => Math.round(n * 100)

const [cash, gcash, bank, card] = await add('accounts', [
  { name: 'Cash', type: 'cash', opening_balance_centavos: pesos(2500) },
  { name: 'GCash', type: 'ewallet', opening_balance_centavos: pesos(3200) },
  { name: 'BPI Savings', type: 'bank', opening_balance_centavos: pesos(12000) },
  { name: 'Credit card', type: 'credit_card', opening_balance_centavos: pesos(-1800) },
])

const lunches = [95, 120, 85, 145, 110, 260, 180]
const rides = [26, 26, 39, 26, 52, 0, 0]
const rows = []
const withdrawals = []
const spend = (when, account, name, amount, note) =>
  rows.push({ account_id: account.id, category_id: cat(name).id, kind: cat(name).kind, amount_centavos: pesos(amount), occurred_on: iso(when), note: note ?? null })

for (let n = 60; n >= 0; n--) {
  const d = daysAgo(n)
  spend(d, n % 3 ? cash : gcash, 'Food', lunches[n % 7], n % 7 === 5 ? 'Dinner out' : null)
  if (rides[n % 7]) spend(d, cash, 'Transport', rides[n % 7])
  if (n % 7 === 6) spend(d, gcash, 'Groceries', 940 + (n % 4) * 65)
  if (d.getDate() === 5) spend(d, bank, 'Bills', 1780, 'Electricity')
  if (d.getDate() === 15 || d.getDate() === 30) spend(d, bank, 'Salary', 14500)
  if (d.getDate() === 1 || d.getDate() === 16) withdrawals.push(iso(d))
  if (d.getDate() === 12) spend(d, gcash, 'Freelance', 4200, 'Logo design')
  if (d.getDate() === 9) spend(d, card, 'Shopping', 1299, 'Rubber shoes')
}

const period = iso(new Date(today.getFullYear(), today.getMonth(), 1))
await add('budget_periods', { period, expected_income_centavos: pesos(33200) })
async function budget(category_id, amount, fields) {
  const [b] = await add('budgets', { category_id, period, ...fields })
  await add('budget_amounts', { budget_id: b.id, effective_on: period, amount_centavos: pesos(amount) })
}
await budget(cat('Food').id, 180, { cadence: 'daily' })
await budget(cat('Transport').id, 200, { cadence: 'weekly' })
await budget(cat('Groceries').id, 4500, { cadence: 'monthly', rollover: true })
const extra = await add('categories', [
  { name: 'Netflix', kind: 'expense', icon: 'svc:netflix', position: 90 },
  { name: 'Spotify', kind: 'expense', icon: 'svc:spotify', position: 91 },
  { name: 'Charity', kind: 'expense', icon: 'hand-heart', position: 92 },
])
await budget(extra[0].id, 249, { cadence: 'monthly', type: 'subscription', sub_group: 'subscription', due_day: 8 })
await budget(extra[1].id, 169, { cadence: 'monthly', type: 'subscription', sub_group: 'subscription', due_day: 22 })
await budget(extra[2].id, 100, { cadence: 'weekly', type: 'subscription', sub_group: 'giving', due_day: 5 })
const eighth = new Date(today.getFullYear(), today.getMonth(), 8)
if (eighth <= today) rows.push({ account_id: card.id, category_id: extra[0].id, kind: 'expense', amount_centavos: pesos(249), occurred_on: iso(eighth), note: null })

await add('transactions', rows)
await add('transfers', [
  { from_account_id: bank.id, to_account_id: gcash.id, amount_centavos: pesos(3000), occurred_on: iso(daysAgo(14)), note: 'Top up' },
  ...withdrawals.map((on) => ({ from_account_id: bank.id, to_account_id: cash.id, amount_centavos: pesos(3500), occurred_on: on, note: 'ATM' })),
])

// The app needs the local address and the public key. Never overwrite settings someone already has.
if (!existsSync('.env.local')) writeFileSync('.env.local', `VITE_SUPABASE_URL=${api}\nVITE_SUPABASE_PUBLISHABLE_KEY=${anon}\n`)

console.log(`Added ${rows.length} made-up transactions.\nRun "npm run dev", open http://127.0.0.1:5173 and sign in:\n  ${LOGIN.email}\n  ${LOGIN.password}`)
