import { describe, expect, it } from 'vitest'
import { monthlyEquivalent } from './budget'
import {
  cadenceCaption, dueState, dueText, instancesFor, paidIn, payStatus, paymentDate, pickCurrent, statusText, subStatus, totalsOf, wordsFor,
  type PaymentRow,
} from './subscriptions'

const NOV = { from: '2026-11-01', to: '2026-11-30' }
const amt = (effective_on: string, amount_centavos: number) => ({ effective_on, amount_centavos })
const tx = (occurred_on: string, category_id: string, amount_centavos: number, kind: 'expense' | 'income' = 'expense'): PaymentRow => ({ occurred_on, category_id, kind, amount_centavos })

const claude = { category_id: 'claude', cadence: 'monthly' as const, amounts: [amt('2026-11-01', 110000)], due_day: 5 }
const charity = { category_id: 'charity', cadence: 'weekly' as const, amounts: [amt('2026-11-01', 20000)], due_day: 4 } // Thursdays

describe('payStatus / paidIn', () => {
  it('unpaid, partly, paid, and over is just paid', () => {
    expect(payStatus(110000, 0)).toBe('unpaid')
    expect(payStatus(110000, 40000)).toBe('partly')
    expect(payStatus(110000, 110000)).toBe('paid')
    expect(payStatus(110000, 113400)).toBe('paid')
    expect(payStatus(null, 500)).toBe('unset')
  })
  it('counts only expenses on that Category in the span', () => {
    const rows = [
      tx('2026-11-05', 'claude', 100), tx('2026-11-06', 'claude', 50),
      tx('2026-11-05', 'other', 999), tx('2026-11-05', 'claude', 777, 'income'), tx('2026-12-01', 'claude', 5),
    ]
    expect(paidIn(rows, 'claude', NOV)).toBe(150)
  })
})

describe('monthly Subscription', () => {
  it('is one instance over the Period, due on its day', () => {
    const [i, ...rest] = instancesFor(claude, NOV, [])
    expect(rest).toHaveLength(0)
    expect(i!.due).toBe('2026-11-05')
    expect(i!.status).toBe('unpaid')
    expect(i!.toGo).toBe(110000)
  })
  it('a due day past the month end falls on the last day', () => {
    expect(instancesFor({ ...claude, due_day: 31 }, NOV, [])[0]!.due).toBe('2026-11-30')
  })
  it('a payment logged in quick-add counts, not only Mark paid', () => {
    const s = subStatus(claude, NOV, [tx('2026-11-04', 'claude', 110000)], '2026-11-16')
    expect(s.current.status).toBe('paid')
    expect(s.toGoTotal).toBe(0)
  })
  it('a part payment leaves the rest to go', () => {
    const s = subStatus(claude, NOV, [tx('2026-11-04', 'claude', 40000)], '2026-11-16')
    expect(s.current.status).toBe('partly')
    expect(s.current.toGo).toBe(70000)
    expect(statusText(s.current)).toBe('Partly paid · ₱700.00 to go')
  })
  it('an amount that changed after the price rose uses the latest', () => {
    const s = subStatus({ ...claude, amounts: [amt('2026-11-01', 110000), amt('2026-11-10', 120000)] }, NOV, [], '2026-11-16')
    expect(s.current.amount).toBe(120000)
  })
  it('a Subscription with no amount yet is unset and owes nothing', () => {
    const s = subStatus({ ...claude, amounts: [] }, NOV, [], '2026-11-16')
    expect(s.current.status).toBe('unset')
    expect(s.toGoTotal).toBe(0)
  })
})

describe('weekly Subscription (Giving)', () => {
  it('one payment per due weekday in the Period, each over its own Monday-to-Sunday week', () => {
    const is = instancesFor(charity, NOV, [])
    expect(is.map((i) => i.due)).toEqual(['2026-11-05', '2026-11-12', '2026-11-19', '2026-11-26'])
    expect(is[0]!.window).toEqual({ from: '2026-11-02', to: '2026-11-08' })
  })
  it('a payment on the Sunday still counts for that week', () => {
    const s = subStatus(charity, NOV, [tx('2026-11-08', 'charity', 20000)], '2026-11-16')
    expect(s.instances[0]!.status).toBe('paid')
    expect(s.instances[1]!.status).toBe('unpaid')
  })
  it('tallies paid weeks and what is still to pay', () => {
    const rows = [tx('2026-11-05', 'charity', 20000), tx('2026-11-12', 'charity', 20000)]
    const s = subStatus(charity, NOV, rows, '2026-11-16')
    expect(s.tally).toEqual({ paid: 2, total: 4 })
    expect(s.toGoTotal).toBe(40000)
  })
  it('the current instance is the week holding today', () => {
    const s = subStatus(charity, NOV, [], '2026-11-18')
    expect(s.current.due).toBe('2026-11-19')
  })
  it('before the first and after the last due date, the nearest instance', () => {
    const is = instancesFor(charity, NOV, [])
    expect(pickCurrent(is, '2026-10-28').due).toBe('2026-11-05')
    expect(pickCurrent(is, '2026-12-05').due).toBe('2026-11-26')
  })
  it('a payment made around the edge of the month is dated inside the week it pays for', () => {
    const JAN = { from: '2027-01-01', to: '2027-01-31' }
    const { current } = subStatus(charity, JAN, [], '2027-01-01') // due Thu 7 Jan, week of 4 Jan
    const date = paymentDate(current.window, '2027-01-01')
    expect(date).toBe('2027-01-04')
    expect(subStatus(charity, JAN, [tx(date, 'charity', 20000)], '2027-01-01').tally).toEqual({ paid: 1, total: 4 })
    expect(paymentDate({ from: '2026-11-23', to: '2026-11-29' }, '2026-11-30')).toBe('2026-11-29')
    expect(paymentDate(current.window, '2027-01-06')).toBe('2027-01-06')
  })
  it('with no weekday it tracks Mondays and shows no due date', () => {
    const is = instancesFor({ ...charity, due_day: null }, NOV, [])
    expect(is.map((i) => i.window.from)).toEqual(['2026-11-02', '2026-11-09', '2026-11-16', '2026-11-23', '2026-11-30'])
    expect(is.every((i) => i.due === null)).toBe(true)
  })
  it('a monthly one has no tally', () => {
    expect(subStatus(claude, NOV, [], '2026-11-16').tally).toBeNull()
  })
})

describe('dueState', () => {
  const inst = (due: string | null, status: 'unpaid' | 'paid' | 'partly' = 'unpaid') =>
    ({ window: NOV, due, amount: 100, paid: 0, toGo: 100, status })
  it('past due, due today, due soon within 3 days, and nothing beyond', () => {
    expect(dueState(inst('2026-11-14'), '2026-11-16')).toBe('pastDue')
    expect(dueState(inst('2026-11-16'), '2026-11-16')).toBe('dueToday')
    expect(dueState(inst('2026-11-19'), '2026-11-16')).toBe('dueSoon')
    expect(dueState(inst('2026-11-20'), '2026-11-16')).toBeNull()
  })
  it('paid items and items with no due day never ask', () => {
    expect(dueState(inst('2026-11-14', 'paid'), '2026-11-16')).toBeNull()
    expect(dueState(inst(null), '2026-11-16')).toBeNull()
  })
  it('a part payment still counts as due', () => {
    expect(dueState(inst('2026-11-16', 'partly'), '2026-11-16')).toBe('dueToday')
  })
  it('words', () => {
    expect(dueText(inst('2026-11-19'), 'dueSoon', '2026-11-16')).toBe('Due in 3 days')
    expect(dueText(inst('2026-11-17'), 'dueSoon', '2026-11-16')).toBe('Due in 1 day')
    expect(dueText(inst('2026-11-16'), 'dueToday', '2026-11-16')).toBe('Due today')
    expect(dueText(inst('2026-11-14'), 'pastDue', '2026-11-16')).toBe('Past due · Nov 14')
  })
})

describe('captions and totals', () => {
  it('describes cadence and due day', () => {
    expect(cadenceCaption(claude, '2026-11-01')).toBe('Monthly · due Nov 5')
    expect(cadenceCaption(charity, '2026-11-01')).toBe('Weekly · Thursdays')
    expect(cadenceCaption({ cadence: 'monthly', due_day: null }, '2026-11-01')).toBe('Monthly')
  })
  it('totals cap each payment at its amount so an overpayment does not hide another', () => {
    const rows = [tx('2026-11-05', 'charity', 50000), tx('2026-11-04', 'claude', 40000)]
    const t = totalsOf([subStatus(charity, NOV, rows, '2026-11-16'), subStatus(claude, NOV, rows, '2026-11-16')])
    expect(t.planned).toBe(4 * 20000 + 110000)
    expect(t.paid).toBe(20000 + 40000) // 500 on Charity week 1 counts as 200, not 500
    expect(t.toGo).toBe(3 * 20000 + 70000)
  })
})

describe('monthlyEquivalent for a weekly Subscription with a due weekday (ADR-0007)', () => {
  it('counts the real due dates: ₱200 every Thursday in November 2026 is 4 × ₱200', () => {
    const r = monthlyEquivalent({ type: 'subscription', cadence: 'weekly', due_day: 4, amounts: [amt('2026-11-01', 20000)] }, NOV)
    expect(r.centavos).toBe(80000)
    expect(r.working).toBe('₱200.00 × 4 Thursdays')
  })
  it('a 5-Thursday month counts five', () => {
    const r = monthlyEquivalent({ type: 'subscription', cadence: 'weekly', due_day: 4, amounts: [amt('2026-10-01', 20000)] }, { from: '2026-10-01', to: '2026-10-31' })
    expect(r.centavos).toBe(100000)
  })
  it('with no weekday it still falls back to amount × days ÷ 7', () => {
    const r = monthlyEquivalent({ type: 'subscription', cadence: 'weekly', due_day: null, amounts: [amt('2026-11-01', 20000)] }, NOV)
    expect(r.centavos).toBe(85714)
  })
  it('a Spending limit weekly is unchanged', () => {
    const r = monthlyEquivalent({ type: 'spending', cadence: 'weekly', due_day: null, amounts: [amt('2026-11-01', 20000)] }, NOV)
    expect(r.centavos).toBe(85714)
  })
})

describe('wording: a Giving is Done, never Paid', () => {
  const inst = (status: 'unpaid' | 'partly' | 'paid' | 'unset', toGo = 600) => ({ window: NOV, due: null, amount: 1000, paid: 0, toGo, status })
  it('services keep Paid / Unpaid / Mark paid', () => {
    const w = wordsFor('subscription')
    expect([w.paid, w.unpaid, w.mark, w.marked, w.tally]).toEqual(['Paid', 'Unpaid', 'Mark paid', 'marked paid', 'Paid'])
    expect(statusText(inst('partly'))).toBe('Partly paid · ₱6.00 to go')
  })
  it('giving say Done / Not done / Mark done', () => {
    const w = wordsFor('giving')
    expect([w.paid, w.unpaid, w.mark, w.marked, w.tally]).toEqual(['Done', 'Not done', 'Mark done', 'marked done', 'Done'])
    expect(statusText(inst('paid'), 'giving')).toBe('Done')
    expect(statusText(inst('unpaid'), 'giving')).toBe('Not done')
    expect(statusText(inst('partly'), 'giving')).toBe('Partly done · ₱6.00 to go')
  })
  it('no giving word contains "paid" in any case', () => {
    const all = Object.values(wordsFor('giving')).join(' ') + ['paid', 'partly', 'unpaid'].map((s) => statusText(inst(s as 'paid'), 'giving')).join(' ')
    expect(all.toLowerCase()).not.toContain('paid')
  })
})
