// Subscription status (ADR-0007). Pure: takes rows, returns facts, no fetching.
// A Subscription is never "left". It is Paid when the expenses on its Category inside its window add up
// to at least its amount; Partly paid below that; Unpaid with none. Nothing here is stored.
import { amountOn, latestAmount, type Budget, type DateSpan, type SubGroup } from './budget'
import { addDays, clampDayInMonth, datesOnWeekday, formatDayShort, formatShortDate, rangeOf, parseISODate, weekdayName } from './dates'
import { formatMoney } from './money'

/** The columns a payment lookup needs; a Transaction row from the charts query already has them. */
export interface PaymentRow {
  occurred_on: string
  category_id: string
  kind: 'expense' | 'income'
  amount_centavos: number
}

export type PayStatus = 'unset' | 'unpaid' | 'partly' | 'paid'
export type DueState = 'dueSoon' | 'dueToday' | 'pastDue'

/** Days ahead that count as "due soon" on Home. */
export const DUE_SOON_DAYS = 3

/** One payment a Subscription expects: the month for a monthly one, each week for a weekly one. */
export interface SubInstance {
  window: DateSpan
  /** The date it is due, when the owner set a due day. */
  due: string | null
  amount: number | null
  paid: number
  /** What is still to pay; 0 once Paid. */
  toGo: number
  status: PayStatus
}

export interface SubStatus {
  instances: SubInstance[]
  /** The instance that matters today (see `pickCurrent`). */
  current: SubInstance
  /** Weekly only: how many of the Period's payments are Paid. */
  tally: { paid: number; total: number } | null
  /** Sum of what is still to pay across the Period. */
  toGoTotal: number
}

type SubInput = Pick<Budget, 'category_id' | 'cadence' | 'amounts' | 'due_day'>

/** Expenses on a Category between two dates, inclusive. Income and other Categories never count. */
export function paidIn(rows: PaymentRow[], categoryId: string, span: DateSpan): number {
  let sum = 0
  for (const r of rows) {
    if (r.kind === 'expense' && r.category_id === categoryId && r.occurred_on >= span.from && r.occurred_on <= span.to) {
      sum += r.amount_centavos
    }
  }
  return sum
}

export function payStatus(amount: number | null, paid: number): PayStatus {
  if (amount === null) return 'unset'
  if (paid >= amount) return 'paid'
  return paid > 0 ? 'partly' : 'unpaid'
}

/**
 * The payments a Subscription expects in a Period. Monthly: one, over the whole Period. Weekly: one per due
 * weekday in the Period (Monday when no weekday was set), each over its own Monday-to-Sunday week, so a
 * payment made on the Sunday still counts for that week. A week belongs to the Period holding its due date.
 */
export function instancesFor(sub: SubInput, period: DateSpan, rows: PaymentRow[]): SubInstance[] {
  if (sub.cadence === 'monthly') {
    const amount = latestAmount(sub.amounts)
    const paid = paidIn(rows, sub.category_id, period)
    return [{
      window: period,
      due: sub.due_day ? clampDayInMonth(period.from, sub.due_day) : null,
      amount,
      paid,
      toGo: amount === null ? 0 : Math.max(0, amount - paid),
      status: payStatus(amount, paid),
    }]
  }
  const weekday = sub.due_day ?? 1
  return datesOnWeekday(period, weekday).map((d) => {
    const week = rangeOf('week', parseISODate(d))
    const window = { from: week.from, to: week.to }
    const amount = amountOn(sub.amounts, d)
    const paid = paidIn(rows, sub.category_id, window)
    return {
      window,
      due: sub.due_day ? d : null,
      amount,
      paid,
      toGo: amount === null ? 0 : Math.max(0, amount - paid),
      status: payStatus(amount, paid),
    }
  })
}

/** The instance whose window holds `asOf`; otherwise the first one (not started) or the last one (finished). */
export function pickCurrent(instances: SubInstance[], asOf: string): SubInstance {
  const hit = instances.find((i) => asOf >= i.window.from && asOf <= i.window.to)
  if (hit) return hit
  return asOf < instances[0]!.window.from ? instances[0]! : instances[instances.length - 1]!
}

/**
 * The date a payment starts with: today, or the nearest day of the payment's own window. Around a month's edge the
 * payment on offer can belong to next week or last week; dated today, it would count toward the wrong one.
 */
export function paymentDate(window: DateSpan, today: string): string {
  if (today < window.from) return window.from
  return today > window.to ? window.to : today
}

export function subStatus(sub: SubInput, period: DateSpan, rows: PaymentRow[], asOf: string): SubStatus {
  const instances = instancesFor(sub, period, rows)
  const weekly = sub.cadence === 'weekly'
  return {
    instances,
    current: pickCurrent(instances, asOf),
    tally: weekly
      ? { paid: instances.filter((i) => i.status === 'paid').length, total: instances.filter((i) => i.status !== 'unset').length }
      : null,
    toGoTotal: instances.reduce((s, i) => s + i.toGo, 0),
  }
}

/** When the instance is due, in relation to today. Null when it needs no mention. */
export function dueState(inst: SubInstance, today: string): DueState | null {
  if (inst.due === null || inst.status === 'paid' || inst.status === 'unset') return null
  if (inst.due < today) return 'pastDue'
  if (inst.due === today) return 'dueToday'
  return inst.due <= addDays(today, DUE_SOON_DAYS) ? 'dueSoon' : null
}

/** "Due in 3 days", "Due today", "Past due". */
export function dueText(inst: SubInstance, state: DueState, today: string): string {
  if (state === 'dueToday') return 'Due today'
  if (state === 'pastDue') return `Past due · ${formatShortDate(inst.due!)}`
  const n = Math.round((parseISODate(inst.due!).getTime() - parseISODate(today).getTime()) / 86_400_000)
  return `Due in ${n} ${n === 1 ? 'day' : 'days'}`
}

/** "Monthly · due 5 Dec" / "Weekly · Thursdays" / "Monthly". The small line under a Subscription's name. */
export function cadenceCaption(sub: Pick<Budget, 'cadence' | 'due_day'>, periodStart: string): string {
  if (sub.cadence === 'monthly') {
    return sub.due_day ? `Monthly · due ${formatShortDate(clampDayInMonth(periodStart, sub.due_day))}` : 'Monthly'
  }
  return sub.due_day ? `Weekly · ${weekdayName(sub.due_day)}s` : 'Weekly'
}

/**
 * The words for a payment. A Giving is never "Paid": it is Done, Partly done or Not done, and the action is
 * "Mark done" (ADR-0007). Services keep Paid / Unpaid / Mark paid. Same logic underneath.
 */
export interface Words {
  paid: string
  partly: string
  unpaid: string
  /** The button: "Mark paid" / "Mark done". */
  mark: string
  /** After the name in a toast: "Claude marked paid" / "Charity marked done". */
  marked: string
  /** "Paid 1 of 4 this month" / "Done 1 of 4 this month". */
  tally: string
}

export function wordsFor(group: SubGroup): Words {
  return group === 'giving'
    ? { paid: 'Done', partly: 'Partly done', unpaid: 'Not done', mark: 'Mark done', marked: 'marked done', tally: 'Done' }
    : { paid: 'Paid', partly: 'Partly paid', unpaid: 'Unpaid', mark: 'Mark paid', marked: 'marked paid', tally: 'Paid' }
}

/** Text of the chip beside a Subscription (facts only). */
export function statusText(inst: SubInstance, group: SubGroup = 'subscription'): string {
  const w = wordsFor(group)
  switch (inst.status) {
    case 'paid': return w.paid
    case 'partly': return `${w.partly} · ${formatMoney(inst.toGo)} to go`
    case 'unpaid': return w.unpaid
    default: return 'No amount yet'
  }
}

/** The week range as it reads on a weekly row: "Mon 16 – Sun 22 Nov". */
export function windowText(inst: SubInstance): string {
  return `${formatDayShort(inst.window.from)} – ${formatDayShort(inst.window.to)}`
}

/**
 * What a list of Subscriptions comes to over the Period: every payment expected (planned), how much of it is
 * covered (paid, capped at each payment's amount so an overpayment does not hide another one), and what is left.
 */
export function totalsOf(list: Pick<SubStatus, 'instances'>[]): { planned: number; paid: number; toGo: number } {
  let planned = 0
  let paid = 0
  let toGo = 0
  for (const s of list) {
    for (const i of s.instances) {
      if (i.amount === null) continue
      planned += i.amount
      paid += Math.min(i.paid, i.amount)
      toGo += i.toGo
    }
  }
  return { planned, paid, toGo }
}

/** Which list a Subscription sits in. */
export function groupOf(b: Pick<Budget, 'group'>): SubGroup {
  return b.group ?? 'subscription'
}
