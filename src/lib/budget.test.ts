import { describe, expect, it } from 'vitest'
import {
  allocatedTotal, amountOn, budgetStatus, carriedIn, copyForNextPeriod, daysLeftIn, effectiveDateForEdit,
  monthlyEquivalent, pendingNotice, windowOf, type Budget, type PastMonth,
} from './budget'

const NOV = { from: '2026-11-01', to: '2026-11-30' }
const OCT = { from: '2026-10-01', to: '2026-10-31' }
const amt = (effective_on: string, amount_centavos: number) => ({ effective_on, amount_centavos })

describe('amountOn', () => {
  it('uses the latest row that started on or before the day', () => {
    const a = [amt('2026-11-01', 30000), amt('2026-11-12', 25000)]
    expect(amountOn(a, '2026-11-11')).toBe(30000)
    expect(amountOn(a, '2026-11-12')).toBe(25000)
    expect(amountOn(a, '2026-11-30')).toBe(25000)
  })
  it('falls back to the first row for a day before it, and null with no rows', () => {
    expect(amountOn([amt('2026-11-05', 100)], '2026-11-01')).toBe(100)
    expect(amountOn([], '2026-11-01')).toBeNull()
  })
})

describe('windowOf', () => {
  it('daily is just the day', () => {
    expect(windowOf('daily', '2026-11-18', NOV)).toEqual({ from: '2026-11-18', to: '2026-11-18' })
  })
  it('monthly is the Period', () => {
    expect(windowOf('monthly', '2026-11-18', NOV)).toEqual(NOV)
  })
  it('weekly runs Monday to Sunday', () => {
    // 2026-11-18 is a Wednesday
    expect(windowOf('weekly', '2026-11-18', NOV)).toEqual({ from: '2026-11-16', to: '2026-11-22' })
  })
  it('weekly is clipped to the Period at both ends', () => {
    // Mon 26 Oct to Sun 1 Nov: November sees only Sunday the 1st
    expect(windowOf('weekly', '2026-11-01', NOV)).toEqual({ from: '2026-11-01', to: '2026-11-01' })
    expect(windowOf('weekly', '2026-10-30', OCT)).toEqual({ from: '2026-10-26', to: '2026-10-31' })
    // Mon 30 Nov to Sun 6 Dec
    expect(windowOf('weekly', '2026-11-30', NOV)).toEqual({ from: '2026-11-30', to: '2026-11-30' })
  })
})

describe('monthlyEquivalent', () => {
  it('daily = amount × days in the Period', () => {
    const r = monthlyEquivalent({ cadence: 'daily', amounts: [amt('2026-11-01', 30000)] }, NOV)
    expect(r.centavos).toBe(900000)
    expect(r.working).toBe('₱300.00 a day × 30 days')
  })
  it('weekly = amount × days ÷ 7, rounded half up (the ADR example)', () => {
    const r = monthlyEquivalent({ cadence: 'weekly', amounts: [amt('2026-11-01', 20000)] }, NOV)
    expect(r.centavos).toBe(85714) // ₱857.14
    expect(r.working).toBe('₱200.00 a week × 30 days ÷ 7')
  })
  it('weekly rounds to the nearest centavo (a ÷ 7 can never land on exactly .5)', () => {
    // 28-day February: exact, no rounding
    expect(monthlyEquivalent({ cadence: 'weekly', amounts: [amt('2026-02-01', 1)] }, { from: '2026-02-01', to: '2026-02-28' }).centavos).toBe(4)
    // 3 centavos a week over 30 days = 90 / 7 = 12.857 -> 13
    expect(monthlyEquivalent({ cadence: 'weekly', amounts: [amt('2026-11-01', 3)] }, NOV).centavos).toBe(13)
    // 1 centavo a week over 31 days = 4.43 -> 4
    expect(monthlyEquivalent({ cadence: 'weekly', amounts: [amt('2026-10-01', 1)] }, OCT).centavos).toBe(4)
  })
  it('monthly is the amount', () => {
    const r = monthlyEquivalent({ cadence: 'monthly', amounts: [amt('2026-11-01', 500000)] }, NOV)
    expect(r.centavos).toBe(500000)
    expect(r.working).toBe('')
  })
  it('a mid-Period edit keeps earlier days at the old amount', () => {
    // 11 days at ₱300 (1st-11th), 19 days at ₱250 (12th-30th)
    const r = monthlyEquivalent({ cadence: 'daily', amounts: [amt('2026-11-01', 30000), amt('2026-11-12', 25000)] }, NOV)
    expect(r.centavos).toBe(11 * 30000 + 19 * 25000)
  })
  it('a Budget with no amount counts for nothing', () => {
    expect(monthlyEquivalent({ cadence: 'weekly', amounts: [] }, NOV).centavos).toBe(0)
  })
  it('allocatedTotal adds the equivalents, and unallocated can reach exactly zero', () => {
    const budgets = [
      { cadence: 'daily' as const, amounts: [amt('2026-11-01', 30000)] }, // 900000
      { cadence: 'monthly' as const, amounts: [amt('2026-11-01', 100000)] }, // 100000
    ]
    expect(allocatedTotal(budgets, NOV)).toBe(1000000)
  })
})

describe('budgetStatus', () => {
  const daily = { cadence: 'daily' as const, amounts: [amt('2026-11-01', 30000)] }
  it('is unset with no amount and enforces nothing', () => {
    const s = budgetStatus({ cadence: 'weekly', amounts: [] }, NOV, '2026-11-18', 99999)
    expect(s.level).toBe('unset')
    expect(s.remaining).toBeNull()
  })
  it('ok below 80%', () => {
    const s = budgetStatus(daily, NOV, '2026-11-18', 23999)
    expect(s.level).toBe('ok')
    expect(s.remaining).toBe(6001)
    expect(s.percent).toBe(79)
  })
  it('near from 80% up to and including 100%', () => {
    expect(budgetStatus(daily, NOV, '2026-11-18', 24000).level).toBe('near')
    expect(budgetStatus(daily, NOV, '2026-11-18', 30000).level).toBe('near')
    expect(budgetStatus(daily, NOV, '2026-11-18', 30000).remaining).toBe(0)
  })
  it('over past 100%, with a negative remaining', () => {
    const s = budgetStatus(daily, NOV, '2026-11-18', 34000)
    expect(s.level).toBe('over')
    expect(s.remaining).toBe(-4000)
  })
  it('uses the amount in force on the day', () => {
    const edited = { cadence: 'daily' as const, amounts: [amt('2026-11-01', 30000), amt('2026-11-12', 25000)] }
    expect(budgetStatus(edited, NOV, '2026-11-11', 27000).level).toBe('near')
    expect(budgetStatus(edited, NOV, '2026-11-12', 27000).level).toBe('over')
  })
  it('monthly adds what was carried in', () => {
    const m = { cadence: 'monthly' as const, amounts: [amt('2026-11-01', 100000)] }
    const s = budgetStatus(m, NOV, '2026-11-18', 110000, 20000)
    expect(s.limit).toBe(120000)
    expect(s.remaining).toBe(10000)
  })
  it('a negative carry that wipes out the limit reads over once anything is spent', () => {
    const m = { cadence: 'monthly' as const, amounts: [amt('2026-11-01', 100000)] }
    expect(budgetStatus(m, NOV, '2026-11-18', 1, -100000).level).toBe('over')
    expect(budgetStatus(m, NOV, '2026-11-18', 0, -100000).level).toBe('ok')
  })
})

describe('carriedIn (Rollover, monthly only)', () => {
  const month = (over: Partial<PastMonth>): PastMonth => ({ cadence: 'monthly', rollover: true, amount: 100000, spent: 0, ...over })
  it('carries last Period’s remaining', () => {
    const m = new Map([['2026-10-01', month({ spent: 70000 })], ['2026-11-01', month({})]])
    expect(carriedIn(m, '2026-11-01')).toBe(30000)
  })
  it('carries overspend as a negative', () => {
    const m = new Map([['2026-10-01', month({ spent: 130000 })], ['2026-11-01', month({})]])
    expect(carriedIn(m, '2026-11-01')).toBe(-30000)
  })
  it('chains across several Periods', () => {
    const m = new Map([
      ['2026-09-01', month({ spent: 60000 })], // +40000
      ['2026-10-01', month({ spent: 150000 })], // 100000 + 40000 - 150000 = -10000
      ['2026-11-01', month({})],
    ])
    expect(carriedIn(m, '2026-11-01')).toBe(-10000)
  })
  it('does nothing when this Period has Rollover off, or there is no earlier Period', () => {
    expect(carriedIn(new Map([['2026-10-01', month({})], ['2026-11-01', month({ rollover: false })]]), '2026-11-01')).toBe(0)
    expect(carriedIn(new Map([['2026-11-01', month({})]]), '2026-11-01')).toBe(0)
  })
  it('never carries into or out of a daily or weekly Budget', () => {
    expect(carriedIn(new Map([['2026-10-01', month({ cadence: 'daily' })], ['2026-11-01', month({})]]), '2026-11-01')).toBe(0)
    expect(carriedIn(new Map([['2026-10-01', month({})], ['2026-11-01', month({ cadence: 'weekly' })]]), '2026-11-01')).toBe(0)
  })
  it('crosses a year boundary', () => {
    const m = new Map([['2026-12-01', month({ spent: 40000 })], ['2027-01-01', month({})]])
    expect(carriedIn(m, '2027-01-01')).toBe(60000)
  })
})

describe('pendingNotice', () => {
  const b = { id: 'b1', cadence: 'daily' as const }
  const daily = { cadence: 'daily' as const, amounts: [amt('2026-11-01', 30000)] }
  const at = (spent: number) => budgetStatus(daily, NOV, '2026-11-18', spent)

  it('says nothing below 80% or with no amount', () => {
    expect(pendingNotice(b, 'Food', at(10000), new Set())).toBeNull()
    expect(pendingNotice(b, 'Food', budgetStatus({ cadence: 'daily', amounts: [] }, NOV, '2026-11-18', 5000), new Set())).toBeNull()
  })
  it('states the facts at 80%', () => {
    const r = pendingNotice(b, 'Food', at(24000), new Set())
    expect(r?.notice.level).toBe('near')
    expect(r?.notice.message).toBe('₱60.00 left of today’s Food')
  })
  it('states the facts when over', () => {
    const r = pendingNotice(b, 'Food', at(34000), new Set())
    expect(r?.notice.level).toBe('over')
    expect(r?.notice.message).toBe('₱40.00 over today’s Food')
  })
  it('fires once per level per Window', () => {
    const first = pendingNotice(b, 'Food', at(24000), new Set())!
    const seen = new Set(first.remember)
    expect(pendingNotice(b, 'Food', at(25000), seen)).toBeNull()
    const over = pendingNotice(b, 'Food', at(31000), seen)!
    expect(over.notice.level).toBe('over')
    expect(pendingNotice(b, 'Food', at(32000), new Set([...seen, ...over.remember]))).toBeNull()
  })
  it('jumping straight past 100% shows only the over notice and owes no 80% one after', () => {
    const r = pendingNotice(b, 'Food', at(31000), new Set())!
    expect(r.notice.level).toBe('over')
    expect(pendingNotice(b, 'Food', at(24000), new Set(r.remember))).toBeNull()
  })
  it('a new Window is a fresh notice', () => {
    const seen = new Set(pendingNotice(b, 'Food', at(24000), new Set())!.remember)
    const tomorrow = budgetStatus(daily, NOV, '2026-11-19', 24000)
    expect(pendingNotice(b, 'Food', tomorrow, seen)).not.toBeNull()
  })
  it('uses the weekly and monthly words', () => {
    const w = budgetStatus({ cadence: 'weekly', amounts: [amt('2026-11-01', 20000)] }, NOV, '2026-11-18', 20500)
    expect(pendingNotice({ id: 'w', cadence: 'weekly' }, 'Charity', w, new Set())?.notice.message).toBe('₱5.00 over this week’s Charity')
  })
})

describe('copy and edit helpers', () => {
  const src: Pick<Budget, 'category_id' | 'cadence' | 'rollover' | 'amounts' | 'type' | 'group' | 'due_day'> = {
    category_id: 'c1', cadence: 'daily', rollover: true, type: 'spending', group: null, due_day: null, amounts: [amt('2026-10-01', 30000), amt('2026-10-12', 25000)],
  }
  it('copies cadence and the current amount into the new Period', () => {
    expect(copyForNextPeriod(src, '2026-11-01')).toEqual({ category_id: 'c1', period: '2026-11-01', cadence: 'daily', type: 'spending', group: null, due_day: null, rollover: false, amount: 25000 })
  })
  it('keeps Rollover only for monthly', () => {
    expect(copyForNextPeriod({ ...src, cadence: 'monthly' }, '2026-11-01').rollover).toBe(true)
  })
  it('an edit takes effect today, or the first of an upcoming Period', () => {
    expect(effectiveDateForEdit(NOV, '2026-11-12')).toBe('2026-11-12')
    expect(effectiveDateForEdit({ from: '2026-12-01', to: '2026-12-31' }, '2026-11-12')).toBe('2026-12-01')
  })
  it('counts days left in a Window, today included', () => {
    expect(daysLeftIn({ from: '2026-11-16', to: '2026-11-22' }, '2026-11-18')).toBe(5)
    expect(daysLeftIn({ from: '2026-11-18', to: '2026-11-18' }, '2026-11-18')).toBe(1)
  })
})
