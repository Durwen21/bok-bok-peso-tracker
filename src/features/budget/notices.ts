// In-app Budget notices (ADR-0006): once per Budget per Window, per level, right after the save that crossed it.
// "Seen" is remembered on this device only. A notice is a courtesy, not data, so it needs no table.
import * as api from '@/data/api'
import type { Category } from '@/data/types'
import { budgetStatus, carriedIn, latestAmount, pendingNotice, periodStart, windowOf } from '@/lib/budget'
import { monthOf, todayISO } from '@/lib/dates'

const STORE_KEY = 'ft.budget.notices'
const MAX_KEYS = 300

function readSeen(): Set<string> {
  try {
    const raw = localStorage.getItem(STORE_KEY)
    const list = raw ? (JSON.parse(raw) as unknown) : []
    return new Set(Array.isArray(list) ? list.filter((x): x is string => typeof x === 'string') : [])
  } catch {
    return new Set()
  }
}

function writeSeen(seen: Set<string>): void {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify([...seen].slice(-MAX_KEYS)))
  } catch {
    // Private mode or blocked storage: the notice may show again, which is harmless.
  }
}

/**
 * After an expense is saved, the notice to show for its Category, or null. Looks at the Budget of the current
 * Period only, and only when the expense falls inside that Budget's current Window.
 */
export async function noticeForExpense(
  input: { categoryId: string; occurredOn: string; categories: Category[] },
  today: string = todayISO(),
): Promise<string | null> {
  const periodKey = periodStart(today)
  const period = monthOf(today)
  const plan = await api.fetchBudgetPlan(periodKey)
  const budget = plan.budgets.find((b) => b.category_id === input.categoryId)
  // A Subscription is committed, not consumed: it has no "left", so it raises no Notice (ADR-0007).
  if (!budget || budget.type !== 'spending' || budget.amounts.length === 0) return null

  const window = windowOf(budget.cadence, today, period)
  if (input.occurredOn < window.from || input.occurredOn > window.to) return null

  const spent = (await api.fetchSpentByCategory(window.from, window.to)).get(input.categoryId) ?? 0
  let carried = 0
  if (budget.cadence === 'monthly' && budget.rollover) {
    const months = new Map((await api.fetchRolloverHistory(periodKey)).get(input.categoryId) ?? [])
    months.set(periodKey, { cadence: 'monthly', rollover: true, amount: latestAmount(budget.amounts), spent })
    carried = carriedIn(months, periodKey)
  }

  const status = budgetStatus(budget, period, today, spent, carried)
  const name = input.categories.find((c) => c.id === input.categoryId)?.name ?? 'this category'
  const seen = readSeen()
  const hit = pendingNotice(budget, name, status, seen)
  if (!hit) return null
  hit.remember.forEach((k) => seen.add(k))
  writeSeen(seen)
  return hit.notice.message
}
