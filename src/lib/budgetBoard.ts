// Assembles the Budget and Subscriptions screens from raw rows. Pure: no fetching, so it can be
// tested with numbers. Spending limits and Subscriptions are different kinds (ADR-0007) and are kept apart.
import {
  allocatedTotal, budgetStatus, carriedIn, latestAmount, monthlyEquivalent, unallocated, windowOf,
  type Budget, type BudgetStatus, type Cadence, type DateSpan, type MonthlyEquivalent, type PastMonth, type SubGroup,
} from './budget'
import { todayISO } from './dates'
import { groupOf, subStatus, type PaymentRow, type SubStatus } from './subscriptions'
import type { Category } from '@/data/types'

/** A Spending limit: consumed as you spend, with a bar and "left". */
export interface BoardRow {
  budget: Budget
  category: Category | undefined
  status: BudgetStatus
  equivalent: MonthlyEquivalent
}

/** A Subscription: committed and never "left"; it is Paid, Partly paid or Unpaid. */
export interface SubRow {
  budget: Budget
  category: Category | undefined
  group: SubGroup
  equivalent: MonthlyEquivalent
  status: SubStatus
}

export interface Board {
  /** Spending limits by cadence. */
  today: BoardRow[]
  week: BoardRow[]
  month: BoardRow[]
  /** Every Spending limit (the Home strip reads this). */
  all: BoardRow[]
  subscriptions: SubRow[]
  /** The Subscriptions' share of the plan (their monthly equivalents). */
  committed: number
  /** What is still to pay across the Subscriptions this Period. */
  stillToPay: number
  /** The Spending limits' share of the plan. */
  spendingAllocated: number
  /** committed + spendingAllocated */
  allocated: number
  expectedIncome: number | null
  /** expected income − allocated; null while no expected income is set. */
  unallocated: number | null
}

/** The day Budgets are measured on: today inside the current Period, else the nearest edge of the Period. */
export function asOfFor(period: DateSpan, today: string = todayISO()): string {
  if (today < period.from) return period.from
  if (today > period.to) return period.to
  return today
}

/** The date ranges whose spending the screen needs, one per cadence. */
export function windowsFor(period: DateSpan, asOf: string): Record<Cadence, DateSpan> {
  return {
    daily: windowOf('daily', asOf, period),
    weekly: windowOf('weekly', asOf, period),
    monthly: windowOf('monthly', asOf, period),
  }
}

/** The days around a Period whose payments can matter: a week that holds a due date may reach into a neighbour month. */
export function paymentRange(period: DateSpan): DateSpan {
  const day = (iso: string, n: number) => {
    const [y, m, d] = iso.split('-').map(Number)
    const x = new Date(y!, m! - 1, d! + n)
    return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`
  }
  return { from: day(period.from, -6), to: day(period.to, 6) }
}

export function buildBoard(input: {
  budgets: Budget[]
  categories: Category[]
  period: DateSpan
  asOf: string
  expectedIncome: number | null
  /** Spending per Category in each cadence's Window (see windowsFor). */
  spent: Record<Cadence, Map<string, number>>
  /** Earlier Periods' monthly Spending limits by Category, for Rollover. */
  history: Map<string, Map<string, PastMonth>>
  /** Expenses around the Period (see paymentRange), for Subscription status. */
  payments?: PaymentRow[]
}): Board {
  const { budgets, categories, period, asOf, spent, history, payments = [] } = input
  const byId = new Map(categories.map((c) => [c.id, c]))
  const byCategory = (a: { category?: Category }, b: { category?: Category }) =>
    (a.category?.position ?? 0) - (b.category?.position ?? 0) || (a.category?.name ?? '').localeCompare(b.category?.name ?? '')

  const limits = budgets.filter((b) => b.type === 'spending')
  const subs = budgets.filter((b) => b.type === 'subscription')

  const rows: BoardRow[] = limits.map((budget) => {
    const spentHere = spent[budget.cadence].get(budget.category_id) ?? 0
    let carried = 0
    if (budget.cadence === 'monthly' && budget.rollover) {
      const months = new Map(history.get(budget.category_id) ?? [])
      months.set(period.from, {
        cadence: budget.cadence,
        rollover: budget.rollover,
        amount: latestAmount(budget.amounts),
        spent: spentHere,
      })
      carried = carriedIn(months, period.from)
    }
    return {
      budget,
      category: byId.get(budget.category_id),
      status: budgetStatus(budget, period, asOf, spentHere, carried),
      equivalent: monthlyEquivalent(budget, period),
    }
  })
  rows.sort(byCategory)

  const subRows: SubRow[] = subs.map((budget) => ({
    budget,
    category: byId.get(budget.category_id),
    group: groupOf(budget),
    equivalent: monthlyEquivalent(budget, period),
    status: subStatus(budget, period, payments, asOf),
  }))
  // Giving after services is not a rule; both lists are shown by group. Within one: next due first, undated last.
  subRows.sort((a, b) => {
    const da = a.status.current.due ?? '9999-99-99'
    const db = b.status.current.due ?? '9999-99-99'
    return da < db ? -1 : da > db ? 1 : byCategory(a, b)
  })

  const committed = allocatedTotal(subs, period)
  const spendingAllocated = allocatedTotal(limits, period)
  const allocated = committed + spendingAllocated
  return {
    today: rows.filter((r) => r.budget.cadence === 'daily'),
    week: rows.filter((r) => r.budget.cadence === 'weekly'),
    month: rows.filter((r) => r.budget.cadence === 'monthly'),
    all: rows,
    subscriptions: subRows,
    committed,
    stillToPay: subRows.reduce((s, r) => s + r.status.toGoTotal, 0),
    spendingAllocated,
    allocated,
    expectedIncome: input.expectedIncome,
    unallocated: input.expectedIncome === null ? null : unallocated(input.expectedIncome, allocated),
  }
}

/** Spending limits that need a mention on Home: nearly used or past plan, most over first. */
export function attentionRows(board: Board): BoardRow[] {
  const rank = { over: 0, near: 1 } as Record<string, number>
  return board.all
    .filter((r) => r.status.level === 'near' || r.status.level === 'over')
    .sort((a, b) => rank[a.status.level]! - rank[b.status.level]! || (b.status.percent ?? 0) - (a.status.percent ?? 0))
}
