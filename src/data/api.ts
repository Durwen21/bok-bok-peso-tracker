import { supabase } from '@/lib/supabase'
import { copyForNextPeriod, latestAmount, type Budget, type BudgetType, type Cadence, type PastMonth, type SubGroup } from '@/lib/budget'
import { GIVING } from '@/lib/suggestions'
import { addDays, addMonths } from '@/lib/dates'
import type { TxRow } from '@/lib/spending'
import type {
  Account,
  AccountType,
  AccountWithBalance,
  ActivityItem,
  Category,
  CategoryKind,
  Transaction,
  TransactionKind,
  Transfer,
} from './types'

// All amounts are integer centavos. Ids are generated on the client (ADR-0002).
// Deletes are soft (deleted_at); every read excludes soft-deleted rows.

function unwrap<T>(res: { data: T | null; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message)
  return res.data as T
}

/* ------------------------------------------------------------ accounts */
const ACCOUNT_COLS_BASE = 'id,name,type,opening_balance_centavos,archived_at'

export async function fetchAccounts(): Promise<AccountWithBalance[]> {
  const list = (cols: string) => supabase.from('accounts').select(cols).is('deleted_at', null).order('created_at')
  let [accounts, balances] = await Promise.all([
    list(`${ACCOUNT_COLS_BASE},institution`),
    supabase.from('account_balances').select('account_id,balance_centavos'),
  ])
  // The `institution` column ships in its own migration. If this build is live before the
  // database has it, read without it rather than breaking every screen (logos fall back to automatic).
  if (accounts.error && /institution/i.test(accounts.error.message)) accounts = await list(ACCOUNT_COLS_BASE)
  const byId = new Map(unwrap(balances).map((b) => [b.account_id as string, b.balance_centavos as number]))
  return (unwrap(accounts) as unknown as Partial<Account>[]).map((a) => ({
    ...(a as Account),
    institution: a.institution ?? null,
    balance_centavos: byId.get(a.id!) ?? a.opening_balance_centavos!,
  }))
}

export async function createAccount(input: {
  name: string
  type: AccountType
  opening_balance_centavos: number
  institution?: string | null
}): Promise<void> {
  unwrap(await supabase.from('accounts').insert({ id: crypto.randomUUID(), ...input }))
}

export async function updateAccount(
  id: string,
  patch: Partial<{
    name: string
    type: AccountType
    opening_balance_centavos: number
    archived_at: string | null
    institution: string | null
  }>,
): Promise<void> {
  unwrap(await supabase.from('accounts').update(patch).eq('id', id))
}

/* ---------------------------------------------------------- categories */
export async function fetchCategories(): Promise<Category[]> {
  return unwrap(
    await supabase
      .from('categories')
      .select('id,name,kind,icon,slug,position,archived_at')
      .is('deleted_at', null)
      .order('position')
      .order('name'),
  ) as Category[]
}

export async function createCategory(input: { name: string; kind: CategoryKind; icon: string; position: number }): Promise<string> {
  const id = crypto.randomUUID()
  unwrap(await supabase.from('categories').insert({ id, ...input }))
  return id
}

export async function updateCategory(
  id: string,
  patch: Partial<{ name: string; icon: string; archived_at: string | null }>,
) {
  unwrap(await supabase.from('categories').update(patch).eq('id', id))
}

/* ------------------------------------------------------------ activity */
const TX_COLS = 'id,account_id,category_id,kind,amount_centavos,occurred_on,note,transfer_id,created_at'
const TRANSFER_COLS = 'id,from_account_id,to_account_id,amount_centavos,occurred_on,note,created_at'

export interface ActivityFilters {
  from?: string
  to?: string
  categoryId?: string
  accountId?: string
  search?: string
  limit?: number
}

/** Strip characters that have meaning inside a PostgREST filter expression. */
function safeTerm(s: string): string {
  return s.replace(/[,()*%\\]/g, ' ').trim()
}

export async function fetchActivity(
  filters: ActivityFilters,
  categories: Category[],
): Promise<ActivityItem[]> {
  const limit = filters.limit ?? 100
  const term = filters.search ? safeTerm(filters.search) : ''

  let tx = supabase.from('transactions').select(TX_COLS).is('deleted_at', null)
  if (filters.from) tx = tx.gte('occurred_on', filters.from)
  if (filters.to) tx = tx.lte('occurred_on', filters.to)
  if (filters.categoryId) tx = tx.eq('category_id', filters.categoryId)
  if (filters.accountId) tx = tx.eq('account_id', filters.accountId)
  if (term) {
    const ids = categories.filter((c) => c.name.toLowerCase().includes(term.toLowerCase())).map((c) => c.id)
    tx = tx.or(ids.length ? `note.ilike.*${term}*,category_id.in.(${ids.join(',')})` : `note.ilike.*${term}*`)
  }
  tx = tx.order('occurred_on', { ascending: false }).order('created_at', { ascending: false }).limit(limit)

  // A Category filter only applies to Transactions; Transfers have no Category.
  let tr = null
  if (!filters.categoryId) {
    let q = supabase.from('transfers').select(TRANSFER_COLS).is('deleted_at', null)
    if (filters.from) q = q.gte('occurred_on', filters.from)
    if (filters.to) q = q.lte('occurred_on', filters.to)
    if (filters.accountId) q = q.or(`from_account_id.eq.${filters.accountId},to_account_id.eq.${filters.accountId}`)
    if (term) q = q.ilike('note', `%${term}%`)
    tr = q.order('occurred_on', { ascending: false }).order('created_at', { ascending: false }).limit(limit)
  }

  const [txRes, trRes] = await Promise.all([tx, tr])
  const items: ActivityItem[] = [
    ...(unwrap(txRes) as Transaction[]).map((t) => ({ type: 'transaction' as const, ...t })),
    ...(trRes ? (unwrap(trRes) as Transfer[]) : []).map((t) => ({ type: 'transfer' as const, ...t })),
  ]
  items.sort((a, b) =>
    a.occurred_on !== b.occurred_on
      ? a.occurred_on < b.occurred_on ? 1 : -1
      : a.created_at < b.created_at ? 1 : -1,
  )
  return items.slice(0, limit)
}

export async function createTransaction(input: {
  account_id: string
  category_id: string
  kind: TransactionKind
  amount_centavos: number
  occurred_on: string
  note: string | null
}): Promise<string> {
  const id = crypto.randomUUID()
  unwrap(await supabase.from('transactions').insert({ id, ...input }))
  return id
}

export async function updateTransaction(
  id: string,
  patch: Partial<{
    account_id: string
    category_id: string
    kind: TransactionKind
    amount_centavos: number
    occurred_on: string
    note: string | null
  }>,
): Promise<void> {
  unwrap(await supabase.from('transactions').update(patch).eq('id', id))
}

export async function deleteTransaction(id: string): Promise<void> {
  unwrap(await supabase.from('transactions').update({ deleted_at: new Date().toISOString() }).eq('id', id))
}

export async function createTransfer(input: {
  from_account_id: string
  to_account_id: string
  amount_centavos: number
  occurred_on: string
  note: string | null
  fee_centavos: number
}): Promise<string> {
  const id = crypto.randomUUID()
  unwrap(
    await supabase.rpc('create_transfer', {
      p_id: id,
      p_from_account_id: input.from_account_id,
      p_to_account_id: input.to_account_id,
      p_amount_centavos: input.amount_centavos,
      p_occurred_on: input.occurred_on,
      p_note: input.note,
      p_fee_centavos: input.fee_centavos,
      p_fee_id: crypto.randomUUID(),
    }),
  )
  return id
}

/** Soft-deletes a transfer and its linked fee expense, if any. */
export async function deleteTransfer(id: string): Promise<void> {
  unwrap(await supabase.rpc('delete_transfer', { p_id: id }))
}

/* -------------------------------------------------------------- charts */
const PAGE_ROWS = 1000 // PostgREST's default row cap; page through so a busy month is never cut short

/**
 * Every Transaction (expense and income) between two dates, only the columns a chart needs.
 * Transfers are not Transactions, so they are excluded by construction; a transfer fee is an expense.
 */
export async function fetchTransactionsInRange(from: string, to: string): Promise<TxRow[]> {
  const rows: TxRow[] = []
  for (let start = 0; ; start += PAGE_ROWS) {
    const page = unwrap(
      await supabase
        .from('transactions')
        .select('occurred_on,category_id,kind,amount_centavos')
        .is('deleted_at', null)
        .gte('occurred_on', from)
        .lte('occurred_on', to)
        .order('occurred_on')
        .order('id')
        .range(start, start + PAGE_ROWS - 1),
    ) as TxRow[]
    rows.push(...page)
    if (page.length < PAGE_ROWS) return rows
  }
}

/* ------------------------------------------------------------- summary */
export async function fetchPeriodSummary(from: string, to: string): Promise<{ spent: number; earned: number }> {
  const rows = unwrap(await supabase.rpc('period_summary', { p_from: from, p_to: to })) as {
    spent_centavos: number
    earned_centavos: number
  }[]
  const r = rows[0]
  return { spent: r?.spent_centavos ?? 0, earned: r?.earned_centavos ?? 0 }
}

/* -------------------------------------------------------------- budgets (v0.2, ADR-0006) */
export interface BudgetPeriodRow {
  id: string
  period: string
  expected_income_centavos: number | null
}

export interface BudgetPlan {
  /** Null when the Period has never been set up (it has not been started or copied yet). */
  periodRow: BudgetPeriodRow | null
  budgets: Budget[]
}

interface BudgetRow {
  id: string
  category_id: string
  period: string
  cadence: Cadence
  type: BudgetType
  sub_group: SubGroup | null
  due_day: number | null
  rollover: boolean
  budget_amounts: { effective_on: string; amount_centavos: number; deleted_at: string | null }[]
}

const BUDGET_COLS = 'id,category_id,period,cadence,type,sub_group,due_day,rollover,budget_amounts(effective_on,amount_centavos,deleted_at)'

function toBudget(r: BudgetRow): Budget {
  return {
    id: r.id,
    category_id: r.category_id,
    period: r.period,
    cadence: r.cadence,
    type: r.type,
    group: r.sub_group,
    due_day: r.due_day,
    rollover: r.rollover,
    amounts: r.budget_amounts
      .filter((a) => a.deleted_at === null)
      .map((a) => ({ effective_on: a.effective_on, amount_centavos: Number(a.amount_centavos) })),
  }
}

/** Budgets (with their dated amounts) for one Period, and the Period's own row if it exists. */
export async function fetchBudgetPlan(period: string): Promise<BudgetPlan> {
  const [rows, periodRows] = await Promise.all([
    supabase.from('budgets').select(BUDGET_COLS).is('deleted_at', null).eq('period', period).order('created_at'),
    supabase
      .from('budget_periods')
      .select('id,period,expected_income_centavos')
      .is('deleted_at', null)
      .eq('period', period)
      .limit(1),
  ])
  const periodRow = (unwrap(periodRows) as BudgetPeriodRow[])[0] ?? null
  return {
    periodRow: periodRow && {
      ...periodRow,
      expected_income_centavos: periodRow.expected_income_centavos === null ? null : Number(periodRow.expected_income_centavos),
    },
    budgets: (unwrap(rows) as unknown as BudgetRow[]).map(toBudget),
  }
}

/** Expense totals per Category over a range. Transfers are excluded by construction; a Transfer fee counts. */
export async function fetchSpentByCategory(from: string, to: string): Promise<Map<string, number>> {
  const rows = unwrap(await supabase.rpc('spent_by_category', { p_from: from, p_to: to })) as {
    category_id: string
    spent_centavos: number
  }[]
  return new Map(rows.map((r) => [r.category_id, Number(r.spent_centavos)]))
}

/** Every earlier Period's monthly Budgets and what was spent, keyed by Category then Period, for the Rollover chain. */
export async function fetchRolloverHistory(period: string): Promise<Map<string, Map<string, PastMonth>>> {
  const rows = unwrap(
    await supabase
      .from('budgets')
      .select(BUDGET_COLS)
      .is('deleted_at', null)
      .eq('cadence', 'monthly')
      .eq('type', 'spending')
      .lt('period', period)
      .order('period'),
  ) as unknown as BudgetRow[]
  const byCategory = new Map<string, Map<string, PastMonth>>()
  if (rows.length === 0) return byCategory
  const spentByPeriod = new Map<string, Map<string, number>>()
  for (const p of new Set(rows.map((r) => r.period))) {
    spentByPeriod.set(p, await fetchSpentByCategory(p, addDays(addMonths(p, 1), -1)))
  }
  for (const r of rows) {
    const b = toBudget(r)
    const months = byCategory.get(b.category_id) ?? new Map<string, PastMonth>()
    months.set(b.period, {
      cadence: b.cadence,
      rollover: b.rollover,
      amount: latestAmount(b.amounts),
      spent: spentByPeriod.get(b.period)?.get(b.category_id) ?? 0,
    })
    byCategory.set(b.category_id, months)
  }
  return byCategory
}

/** Makes sure the Period has a row (it marks the Period as started) and returns its id. */
async function ensurePeriodRow(period: string): Promise<string> {
  const existing = unwrap(
    await supabase.from('budget_periods').select('id').is('deleted_at', null).eq('period', period).limit(1),
  ) as { id: string }[]
  if (existing[0]) return existing[0].id
  const id = crypto.randomUUID()
  unwrap(await supabase.from('budget_periods').insert({ id, period }))
  return id
}

export async function setExpectedIncome(period: string, centavos: number | null): Promise<void> {
  const id = await ensurePeriodRow(period)
  unwrap(await supabase.from('budget_periods').update({ expected_income_centavos: centavos }).eq('id', id))
}

export async function createBudget(input: {
  category_id: string
  period: string
  cadence: Cadence
  /** Defaults to a Spending limit (ADR-0007). */
  type?: BudgetType
  group?: SubGroup | null
  due_day?: number | null
  rollover: boolean
  /** Null creates a suggested row with no amount. */
  amount_centavos: number | null
  effective_on: string
}): Promise<string> {
  await ensurePeriodRow(input.period)
  const id = crypto.randomUUID()
  unwrap(
    await supabase.from('budgets').insert({
      id,
      category_id: input.category_id,
      period: input.period,
      cadence: input.cadence,
      type: input.type ?? 'spending',
      sub_group: input.type === 'subscription' ? input.group ?? 'subscription' : null,
      due_day: input.type === 'subscription' ? input.due_day ?? null : null,
      rollover: (input.type ?? 'spending') === 'spending' && input.cadence === 'monthly' ? input.rollover : false,
    }),
  )
  if (input.amount_centavos !== null) {
    unwrap(
      await supabase.from('budget_amounts').insert({
        id: crypto.randomUUID(),
        budget_id: id,
        effective_on: input.effective_on,
        amount_centavos: input.amount_centavos,
      }),
    )
  }
  return id
}

export async function updateBudget(
  id: string,
  patch: { rollover?: boolean; sub_group?: SubGroup; due_day?: number | null },
): Promise<void> {
  unwrap(await supabase.from('budgets').update(patch).eq('id', id))
}

/** Sets the amount from `effectiveOn` on. A second edit on the same day replaces that day's row. */
export async function setBudgetAmount(budgetId: string, effectiveOn: string, centavos: number): Promise<void> {
  const same = unwrap(
    await supabase
      .from('budget_amounts')
      .select('id')
      .is('deleted_at', null)
      .eq('budget_id', budgetId)
      .eq('effective_on', effectiveOn)
      .limit(1),
  ) as { id: string }[]
  if (same[0]) {
    unwrap(await supabase.from('budget_amounts').update({ amount_centavos: centavos }).eq('id', same[0].id))
  } else {
    unwrap(
      await supabase
        .from('budget_amounts')
        .insert({ id: crypto.randomUUID(), budget_id: budgetId, effective_on: effectiveOn, amount_centavos: centavos }),
    )
  }
}

/** Stops budgeting a Category for the Period (soft delete; spending is untouched). */
export async function deleteBudget(id: string): Promise<void> {
  const now = new Date().toISOString()
  unwrap(await supabase.from('budget_amounts').update({ deleted_at: now }).eq('budget_id', id).is('deleted_at', null))
  unwrap(await supabase.from('budgets').update({ deleted_at: now }).eq('id', id))
}

/**
 * A new Period starts as a copy of the previous one (ADR-0006): same Categories, cadence and current amount.
 * Runs once, because the Period row marks it as started. Returns how many Budgets were copied.
 */
export async function startPeriodFromPrevious(period: string, previous: string): Promise<number> {
  const [here, prev] = await Promise.all([fetchBudgetPlan(period), fetchBudgetPlan(previous)])
  if (here.periodRow) return 0
  await ensurePeriodRow(period)
  let copied = 0
  for (const b of prev.budgets) {
    const c = copyForNextPeriod(b, period)
    await createBudget({ ...c, amount_centavos: c.amount, effective_on: period })
    copied++
  }
  if (prev.periodRow?.expected_income_centavos != null) await setExpectedIncome(period, prev.periodRow.expected_income_centavos)
  return copied
}

/**
 * The "Add giving" suggestion (ADR-0007): creates whichever of Charity, Community fund, Family support and School fund
 * are missing as expense Categories, and a weekly Subscription (Giving group) with no amount for each that has no
 * Budget this Period. Idempotent: running it twice adds nothing. Returns how many were added.
 */
export async function addGiving(period: string, categories: Category[]): Promise<number> {
  const plan = await fetchBudgetPlan(period)
  let position = categories.reduce((m, c) => Math.max(m, c.position), 0)
  let added = 0
  for (const o of GIVING) {
    const found = categories.find((c) => c.kind === 'expense' && !c.archived_at && c.name.toLowerCase() === o.name.toLowerCase())
    let categoryId = found?.id
    if (!categoryId) {
      position += 1
      categoryId = await createCategory({ name: o.name, kind: 'expense', icon: o.icon, position })
    }
    if (plan.budgets.some((b) => b.category_id === categoryId)) continue
    await createBudget({
      category_id: categoryId,
      period,
      cadence: 'weekly',
      type: 'subscription',
      group: 'giving',
      rollover: false,
      amount_centavos: null,
      effective_on: period,
    })
    added++
  }
  if (added === 0) await ensurePeriodRow(period)
  return added
}

/**
 * Creates a Subscription from a typed name: an ordinary expense Category (or an existing one with that name, when it
 * has no Budget yet) plus the Subscription on it (ADR-0007). Returns the Category id.
 */
export async function createSubscription(input: {
  period: string
  name: string
  icon: string
  group: SubGroup
  cadence: Cadence
  due_day: number | null
  amount_centavos: number
  categories: Category[]
}): Promise<string> {
  const found = input.categories.find((c) => c.kind === 'expense' && !c.archived_at && c.name.toLowerCase() === input.name.toLowerCase())
  const categoryId =
    found?.id ??
    (await createCategory({
      name: input.name,
      kind: 'expense',
      icon: input.icon,
      position: input.categories.reduce((m, c) => Math.max(m, c.position), 0) + 1,
    }))
  // An existing Category keeps its own icon unless the User picked a logo for it here.
  if (found && input.icon !== found.icon) await updateCategory(found.id, { icon: input.icon })
  await createBudget({
    category_id: categoryId,
    period: input.period,
    cadence: input.cadence,
    type: 'subscription',
    group: input.group,
    due_day: input.due_day,
    rollover: false,
    amount_centavos: input.amount_centavos,
    effective_on: input.period,
  })
  return categoryId
}

/** How many live Transactions sit on a Category, to decide whether deleting it needs a place to move them. */
export async function countCategoryTransactions(id: string): Promise<number> {
  const res = await supabase
    .from('transactions')
    .select('id', { count: 'exact', head: true })
    .eq('category_id', id)
    .is('deleted_at', null)
  if (res.error) throw new Error(res.error.message)
  return res.count ?? 0
}

/** Soft-deletes a Category. With Transactions on it they move to `moveTo` first; its Budgets go with it (ADR-0007). */
export async function deleteCategory(id: string, moveTo: string | null): Promise<void> {
  unwrap(await supabase.rpc('delete_category', { p_id: id, p_move_to: moveTo }))
}

/* ------------------------------------------------------------ clear all data (ADR-0005) */
/** Permanently deletes the signed-in user's Accounts, Transfers and Transactions; Categories reset to defaults. */
export async function clearAllServerData(): Promise<void> {
  unwrap(await supabase.rpc('clear_all_data'))
}
