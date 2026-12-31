// Numbers behind the Home charts and the History calendar. Plain integer centavos, no floats:
// every figure here is a sum of stored amounts, so a chart can always be checked against the list.

import type { CategoryKind } from '@/data/types'
import { eachDay } from './dates'
import { percentOf } from './accountBreakdown'

/** The only columns a chart needs. Transfers are not transactions, so they never appear here. */
export interface TxRow {
  occurred_on: string
  category_id: string
  kind: CategoryKind
  amount_centavos: number
}

export interface DayTotal {
  date: string
  centavos: number
}

/** One entry per day from `from` to `to`, zero for days with nothing. */
export function dailyTotals(rows: TxRow[], kind: CategoryKind, from: string, to: string): DayTotal[] {
  const byDay = new Map<string, number>()
  for (const r of rows) {
    if (r.kind === kind) byDay.set(r.occurred_on, (byDay.get(r.occurred_on) ?? 0) + r.amount_centavos)
  }
  return eachDay(from, to).map((date) => ({ date, centavos: byDay.get(date) ?? 0 }))
}

/** Spent and earned per day, for the History calendar. Days with nothing are left out. */
export function dayFlows(rows: TxRow[]): Map<string, { spent: number; earned: number }> {
  const map = new Map<string, { spent: number; earned: number }>()
  for (const r of rows) {
    const f = map.get(r.occurred_on) ?? { spent: 0, earned: 0 }
    if (r.kind === 'expense') f.spent += r.amount_centavos
    else f.earned += r.amount_centavos
    map.set(r.occurred_on, f)
  }
  return map
}

export interface CategoryPart {
  key: string
  label: string
  centavos: number
  /** Whole percent, rounded half up (0 with centavos > 0 reads as "<1%"). */
  percent: number
  /** The grey part: every category past the fifth, folded together. */
  others: boolean
  /** Category ids behind this part (one, or several for Others). */
  categoryIds: string[]
}

export interface CategorySplit {
  total: number
  parts: CategoryPart[]
}

/** Largest categories shown by name; the rest fold into one "Others" part (as the Accounts donut does). */
export const MAX_NAMED_CATEGORIES = 5

/**
 * Where the money went inside `from`..`to`, largest first. Ties break by name so the order is stable.
 * Returns null when there is nothing to split.
 */
export function categorySplit(
  rows: TxRow[],
  kind: CategoryKind,
  from: string,
  to: string,
  nameOf: (categoryId: string) => string,
): CategorySplit | null {
  const byCat = new Map<string, number>()
  for (const r of rows) {
    if (r.kind !== kind || r.occurred_on < from || r.occurred_on > to || r.amount_centavos <= 0) continue
    byCat.set(r.category_id, (byCat.get(r.category_id) ?? 0) + r.amount_centavos)
  }
  const sorted = [...byCat.entries()]
    .map(([id, centavos]) => ({ id, label: nameOf(id), centavos }))
    .sort((a, b) => b.centavos - a.centavos || a.label.localeCompare(b.label))
  if (sorted.length === 0) return null

  const total = sorted.reduce((s, c) => s + c.centavos, 0)
  const named = sorted.slice(0, MAX_NAMED_CATEGORIES)
  const rest = sorted.slice(named.length)
  const parts: CategoryPart[] = named.map((c) => ({
    key: c.id, label: c.label, centavos: c.centavos, percent: percentOf(c.centavos, total), others: false, categoryIds: [c.id],
  }))
  if (rest.length > 0) {
    const centavos = rest.reduce((s, c) => s + c.centavos, 0)
    parts.push({ key: 'others', label: 'Others', centavos, percent: percentOf(centavos, total), others: true, categoryIds: rest.map((c) => c.id) })
  }
  return { total, parts }
}

/** The tallest day, earliest on a tie. Null when every day is zero. */
export function peakDay(days: DayTotal[]): DayTotal | null {
  let best: DayTotal | null = null
  for (const d of days) if (d.centavos > 0 && (!best || d.centavos > best.centavos)) best = d
  return best
}
