// Budget maths (ADR-0006). Pure functions, integer centavos only.
// A Budget has a cadence; spending is checked against the Window that cadence names:
//   daily   -> today
//   weekly  -> the Monday-to-Sunday week, clipped to the Period
//   monthly -> the Period (one calendar month)
import { addMonths, datesOnWeekday, eachDay, formatDayShort, formatShortDate, monthOf, parseISODate, rangeOf, weekdayName } from './dates'
import { formatMoney } from './money'

export type Cadence = 'daily' | 'weekly' | 'monthly'

export const CADENCE_LABEL: Record<Cadence, string> = { daily: 'Daily', weekly: 'Weekly', monthly: 'Monthly' }
export const CADENCES: Cadence[] = ['daily', 'weekly', 'monthly']

/** A Budget's amount from `effective_on` onwards, until a later row replaces it. */
export interface BudgetAmount {
  effective_on: string
  amount_centavos: number
}

/** A Spending limit is consumed as you spend; a Subscription is required and permanent (ADR-0007). */
export type BudgetType = 'spending' | 'subscription'
export type SubGroup = 'subscription' | 'giving'

export const GROUP_LABEL: Record<SubGroup, string> = { subscription: 'Subscriptions', giving: 'Giving' }

export interface Budget {
  id: string
  category_id: string
  /** First day of the Period this Budget belongs to, 'YYYY-MM-01'. */
  period: string
  cadence: Cadence
  type: BudgetType
  /** Subscriptions only. */
  group: SubGroup | null
  /** Subscriptions only: day of the month (monthly) or ISO weekday 1-7 (weekly). Optional. */
  due_day: number | null
  /** Monthly Spending limits only. */
  rollover: boolean
  /** May be empty: a suggested row with no amount yet. Nothing is enforced for it. */
  amounts: BudgetAmount[]
}

export interface DateSpan {
  from: string
  to: string
}

export type BudgetLevel = 'unset' | 'ok' | 'near' | 'over'

/** Warn at this share of the Window (ADR-0006). Fixed, not configurable. */
export const NEAR_PERCENT = 80

/** The amount in force on `date`: the latest row that started on or before it. Null when none. */
export function amountOn(amounts: BudgetAmount[], date: string): number | null {
  let best: BudgetAmount | null = null
  for (const a of amounts) {
    if (a.effective_on <= date && (best === null || a.effective_on > best.effective_on)) best = a
  }
  if (best) return best.amount_centavos
  // A date before every row (an earlier day of the Period) uses the first row, which is the plan.
  let first: BudgetAmount | null = null
  for (const a of amounts) if (first === null || a.effective_on < first.effective_on) first = a
  return first ? first.amount_centavos : null
}

/** The most recent amount, whatever its date. */
export function latestAmount(amounts: BudgetAmount[]): number | null {
  let best: BudgetAmount | null = null
  for (const a of amounts) if (best === null || a.effective_on > best.effective_on) best = a
  return best ? best.amount_centavos : null
}

/** The Window a Budget is measured over on `asOf`, never wider than its Period. */
export function windowOf(cadence: Cadence, asOf: string, period: DateSpan): DateSpan {
  if (cadence === 'daily') return { from: asOf, to: asOf }
  if (cadence === 'monthly') return { from: period.from, to: period.to }
  const week = rangeOf('week', parseISODate(asOf))
  return { from: week.from < period.from ? period.from : week.from, to: week.to > period.to ? period.to : week.to }
}

/** Whole days from `from` to `to`, counting both ends. */
export function daysInSpan(span: DateSpan): number {
  return eachDay(span.from, span.to).length
}

/** The Window text on a row: "Today", "Mon 16 – Sun 22 Nov", "November". */
export const WINDOW_NOUN: Record<Cadence, string> = { daily: 'today’s', weekly: 'this week’s', monthly: 'this month’s' }

/** Round half up for a non-negative integer ratio a / b. */
function divRoundHalfUp(a: number, b: number): number {
  return Math.floor((2 * a + b) / (2 * b))
}

export interface MonthlyEquivalent {
  centavos: number
  /** Plain-words working, e.g. "₱200.00 a week × 30 days ÷ 7". Empty for a monthly Budget. */
  working: string
}

/**
 * What a Budget counts as in the Period's Allocation (ADR-0006):
 * daily = the amount on each day added up; weekly = that added up and divided by 7; monthly = the amount.
 * Summing per day keeps a mid-Period edit exact. Rounded half up to the centavo, once, at the end.
 */
export function monthlyEquivalent(
  b: Pick<Budget, 'cadence' | 'amounts'> & Partial<Pick<Budget, 'type' | 'due_day'>>,
  period: DateSpan,
): MonthlyEquivalent {
  if (b.amounts.length === 0) return { centavos: 0, working: '' }
  if (b.cadence === 'monthly') return { centavos: latestAmount(b.amounts) ?? 0, working: '' }
  // A weekly Subscription with a due weekday is paid on real dates, so count them (ADR-0007).
  if (b.type === 'subscription' && b.due_day) {
    const dues = datesOnWeekday(period, b.due_day)
    const each = dues.map((d) => amountOn(b.amounts, d) ?? 0)
    const sum = each.reduce((s, n) => s + n, 0)
    const name = `${weekdayName(b.due_day)}${dues.length === 1 ? '' : 's'}`
    const steady = new Set(each).size === 1
    return {
      centavos: sum,
      working: steady ? `${formatMoney(each[0] ?? 0)} × ${dues.length} ${name}` : `Each ${weekdayName(b.due_day)}’s amount added up over ${dues.length} ${name}`,
    }
  }
  const days = eachDay(period.from, period.to)
  const perDay = days.map((d) => amountOn(b.amounts, d) ?? 0)
  const sum = perDay.reduce((s, n) => s + n, 0)
  const steady = new Set(perDay).size === 1
  const unit = formatMoney(perDay[0] ?? 0)
  if (b.cadence === 'daily') {
    return { centavos: sum, working: steady ? `${unit} a day × ${days.length} days` : `Each day’s amount added up over ${days.length} days` }
  }
  return {
    centavos: divRoundHalfUp(sum, 7),
    working: steady ? `${unit} a week × ${days.length} days ÷ 7` : `Each day’s amount added up over ${days.length} days, ÷ 7`,
  }
}

/** Sum of the monthly equivalents: the planned total of an Allocation. */
export function allocatedTotal(budgets: Pick<Budget, 'cadence' | 'amounts'>[], period: DateSpan): number {
  return budgets.reduce((s, b) => s + monthlyEquivalent(b, period).centavos, 0)
}

/** Expected income minus what is allocated. Negative means more is planned than is expected. */
export function unallocated(expectedIncome: number, allocated: number): number {
  return expectedIncome - allocated
}

/* ------------------------------------------------------------------ rollover */

/** What one Period's monthly Budget looked like, for the Rollover chain. */
export interface PastMonth {
  cadence: Cadence
  rollover: boolean
  amount: number | null
  spent: number
}

/**
 * What a monthly Budget with Rollover carries in from the previous Period: that Period's amount, plus what
 * it carried in itself, minus what was spent. Overspend carries as a negative amount.
 * `months` is keyed by the first day of each Period. Only monthly Budgets roll over (ADR-0006).
 */
export function carriedIn(months: Map<string, PastMonth>, period: string): number {
  const here = months.get(period)
  if (!here || here.cadence !== 'monthly' || !here.rollover) return 0
  const prevKey = addMonths(period, -1)
  const prev = months.get(prevKey)
  if (!prev || prev.cadence !== 'monthly' || prev.amount === null) return 0
  return prev.amount + carriedIn(months, prevKey) - prev.spent
}

/* ------------------------------------------------------------------ status */

export interface BudgetStatus {
  level: BudgetLevel
  window: DateSpan
  /** The most that can be spent in the Window: the amount in force plus anything carried in. Null when unset. */
  limit: number | null
  spent: number
  /** limit − spent; negative when over. Null when unset. */
  remaining: number | null
  /** Whole percent of the limit used, capped for display at 999. Null when unset or the limit is not above zero. */
  percent: number | null
  carried: number
}

/** Where a Budget stands on `asOf` given what has been spent in its Window. */
export function budgetStatus(
  b: Pick<Budget, 'cadence' | 'amounts'>,
  period: DateSpan,
  asOf: string,
  spent: number,
  carried = 0,
): BudgetStatus {
  const window = windowOf(b.cadence, asOf, period)
  const amount = b.cadence === 'monthly' ? latestAmount(b.amounts) : amountOn(b.amounts, asOf)
  if (amount === null) {
    return { level: 'unset', window, limit: null, spent, remaining: null, percent: null, carried: 0 }
  }
  const limit = amount + carried
  const remaining = limit - spent
  let level: BudgetLevel = 'ok'
  if (spent > limit) level = 'over'
  else if (limit > 0 && spent * 100 >= limit * NEAR_PERCENT) level = 'near'
  const percent = limit > 0 ? Math.min(999, Math.floor((spent * 100) / limit)) : null
  return { level, window, limit, spent, remaining, percent, carried }
}

/* ------------------------------------------------------------------ notices */

export interface Notice {
  level: 'near' | 'over'
  /** Stable per Budget, Window and level, so a notice shows once per Window. */
  key: string
  message: string
}

/**
 * The one notice to show now, or null. Fires at 80% and again past 100%, once each per Window. If a save jumps
 * straight past 100% the "over" notice shows and the earlier one is not owed. Facts only (ADR-0006).
 * Returns the keys to remember as seen, which include the lower level that was skipped.
 */
export function pendingNotice(
  b: Pick<Budget, 'id' | 'cadence'>,
  categoryName: string,
  status: BudgetStatus,
  seen: ReadonlySet<string>,
): { notice: Notice; remember: string[] } | null {
  if (status.level !== 'near' && status.level !== 'over') return null
  const base = `${b.id}|${status.window.from}`
  const nearKey = `${base}|near`
  const overKey = `${base}|over`
  const noun = WINDOW_NOUN[b.cadence]
  if (status.level === 'over') {
    if (seen.has(overKey)) return null
    const over = formatMoney(-(status.remaining ?? 0), { sign: 'never' })
    return { notice: { level: 'over', key: overKey, message: `${over} over ${noun} ${categoryName}` }, remember: [nearKey, overKey] }
  }
  if (seen.has(nearKey) || seen.has(overKey)) return null
  const left = formatMoney(status.remaining ?? 0, { sign: 'never' })
  return { notice: { level: 'near', key: nearKey, message: `${left} left of ${noun} ${categoryName}` }, remember: [nearKey] }
}

/* ------------------------------------------------------------------ periods */

/** 'YYYY-MM-01' of the Period holding `iso`. */
export function periodStart(iso: string): string {
  return monthOf(iso).from
}

export function previousPeriod(period: string): string {
  return addMonths(period, -1)
}

export function nextPeriod(period: string): string {
  return addMonths(period, 1)
}

/** A new Period starts as a copy of the last one: same Categories, cadence and current amount (ADR-0006). */
export function copyForNextPeriod(
  source: Pick<Budget, 'category_id' | 'cadence' | 'rollover' | 'amounts' | 'type' | 'group' | 'due_day'>,
  newPeriod: string,
): {
  category_id: string
  period: string
  cadence: Cadence
  type: BudgetType
  group: SubGroup | null
  due_day: number | null
  rollover: boolean
  amount: number | null
} {
  return {
    category_id: source.category_id,
    period: newPeriod,
    cadence: source.cadence,
    type: source.type,
    group: source.group,
    due_day: source.due_day,
    rollover: source.type === 'spending' && source.cadence === 'monthly' ? source.rollover : false,
    amount: latestAmount(source.amounts),
  }
}

/** When an amount edit takes effect: today, or the first of the Period if that Period has not started. */
export function effectiveDateForEdit(period: DateSpan, today: string): string {
  if (today < period.from) return period.from
  if (today > period.to) return period.to // a past Period is not edited in place, but never write outside it
  return today
}

/** Days left in a Window, today included. */
export function daysLeftIn(window: DateSpan, asOf: string): number {
  return eachDay(asOf, window.to).length
}

/** The small line under a Budget bar: when its Window resets or ends. `current` is false for a past or future Period. */
export function windowCaption(cadence: Cadence, window: DateSpan, asOf: string, current: boolean): string {
  if (cadence === 'daily') return current ? 'Resets tomorrow' : formatShortDate(window.from)
  if (cadence === 'weekly') {
    const range = `${formatDayShort(window.from)} – ${formatDayShort(window.to)}`
    if (!current) return range
    const left = daysLeftIn(window, asOf)
    return `${range} · ${left} ${left === 1 ? 'day' : 'days'} left`
  }
  if (!current) return `Ends ${formatShortDate(window.to)}`
  const left = daysLeftIn(window, asOf)
  return `Ends ${formatShortDate(window.to)} · ${left} ${left === 1 ? 'day' : 'days'} left`
}
