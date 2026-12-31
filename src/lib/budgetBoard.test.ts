import { describe, expect, it } from 'vitest'
import type { Budget } from './budget'
import { windowCaption } from './budget'
import { asOfFor, attentionRows, buildBoard, windowsFor } from './budgetBoard'
import type { Category } from '@/data/types'

const NOV = { from: '2026-11-01', to: '2026-11-30' }
const cat = (id: string, name: string, position: number): Category => ({ id, name, kind: 'expense', icon: 'tag', slug: null, position, archived_at: null })
const categories = [cat('food', 'Food', 1), cat('bus', 'Transport', 3), cat('charity', 'Charity', 20), cat('misc', 'Other', 10)]
const budget = (id: string, category_id: string, cadence: Budget['cadence'], amount: number | null, rollover = false): Budget => ({
  id, category_id, period: '2026-11-01', cadence, type: 'spending', group: null, due_day: null, rollover,
  amounts: amount === null ? [] : [{ effective_on: '2026-11-01', amount_centavos: amount }],
})

describe('asOfFor / windowsFor', () => {
  it('today inside the Period, else the nearest edge', () => {
    expect(asOfFor(NOV, '2026-11-18')).toBe('2026-11-18')
    expect(asOfFor(NOV, '2026-10-02')).toBe('2026-11-01')
    expect(asOfFor(NOV, '2026-12-09')).toBe('2026-11-30')
  })
  it('one Window per cadence', () => {
    const w = windowsFor(NOV, '2026-11-18')
    expect(w.daily).toEqual({ from: '2026-11-18', to: '2026-11-18' })
    expect(w.weekly).toEqual({ from: '2026-11-16', to: '2026-11-22' })
    expect(w.monthly).toEqual(NOV)
  })
})

describe('buildBoard', () => {
  const budgets = [
    budget('b-food', 'food', 'daily', 30000),
    budget('b-bus', 'bus', 'daily', 10000),
    budget('b-charity', 'charity', 'weekly', 20000),
    budget('b-misc', 'misc', 'monthly', 500000),
  ]
  const build = (over: Partial<Parameters<typeof buildBoard>[0]> = {}) =>
    buildBoard({
      budgets, categories, period: NOV, asOf: '2026-11-18', expectedIncome: 2_000_000,
      spent: {
        daily: new Map([['food', 24500], ['bus', 12000]]),
        weekly: new Map([['charity', 5000]]),
        monthly: new Map([['misc', 100000]]),
      },
      history: new Map(),
      ...over,
    })

  it('puts each Budget in its own section, ordered by Category position', () => {
    const b = build()
    expect(b.today.map((r) => r.category?.name)).toEqual(['Food', 'Transport'])
    expect(b.week.map((r) => r.category?.name)).toEqual(['Charity'])
    expect(b.month.map((r) => r.category?.name)).toEqual(['Other'])
  })

  it('each Budget is measured against only its own Window’s spending', () => {
    const b = build()
    const food = b.today[0]!
    expect(food.status.spent).toBe(24500)
    expect(food.status.remaining).toBe(5500)
    expect(food.status.level).toBe('near')
    expect(b.today[1]!.status.level).toBe('over')
    expect(b.week[0]!.status.remaining).toBe(15000)
    expect(b.month[0]!.status.remaining).toBe(400000)
  })

  it('allocation adds monthly equivalents: 9,000 + 3,000 + 857.14 + 5,000', () => {
    const b = build()
    expect(b.allocated).toBe(900000 + 300000 + 85714 + 500000)
    expect(b.unallocated).toBe(2_000_000 - b.allocated)
  })

  it('unallocated can reach exactly zero', () => {
    const b = build({ expectedIncome: 900000 + 300000 + 85714 + 500000 })
    expect(b.unallocated).toBe(0)
  })

  it('no expected income means no unallocated figure', () => {
    expect(build({ expectedIncome: null }).unallocated).toBeNull()
  })

  it('a suggested row with no amount is unset and counts for nothing', () => {
    const b = build({ budgets: [budget('b-h', 'charity', 'weekly', null)] })
    expect(b.week[0]!.status.level).toBe('unset')
    expect(b.allocated).toBe(0)
  })

  it('monthly Rollover carries last month in', () => {
    const history = new Map([['misc', new Map([['2026-10-01', { cadence: 'monthly' as const, rollover: true, amount: 500000, spent: 380000 }]])]])
    const b = build({ budgets: [budget('b-misc', 'misc', 'monthly', 500000, true)], history })
    expect(b.month[0]!.status.carried).toBe(120000)
    expect(b.month[0]!.status.limit).toBe(620000)
    expect(b.month[0]!.status.remaining).toBe(520000)
  })

  it('attentionRows lists only near/over, most over first', () => {
    const rows = attentionRows(build())
    expect(rows.map((r) => [r.category?.name, r.status.level])).toEqual([['Transport', 'over'], ['Food', 'near']])
  })

  it('treats Rollover as off for daily and weekly Budgets', () => {
    const b = build({ budgets: [{ ...budget('b-food', 'food', 'daily', 30000), rollover: true }], history: new Map([['food', new Map([['2026-10-01', { cadence: 'monthly' as const, rollover: true, amount: 100, spent: 0 }]])]]) })
    expect(b.today[0]!.status.carried).toBe(0)
  })
})

describe('windowCaption', () => {
  it('says when each Window resets or ends', () => {
    expect(windowCaption('daily', { from: '2026-11-18', to: '2026-11-18' }, '2026-11-18', true)).toBe('Resets tomorrow')
    expect(windowCaption('weekly', { from: '2026-11-16', to: '2026-11-22' }, '2026-11-18', true)).toContain('5 days left')
    expect(windowCaption('monthly', NOV, '2026-11-18', true)).toContain('13 days left')
    expect(windowCaption('monthly', NOV, '2026-11-30', true)).toContain('1 day left')
    expect(windowCaption('monthly', NOV, '2026-11-30', false)).toMatch(/^Ends /)
  })
})


describe('Subscriptions in the board (ADR-0007)', () => {
  const sub = (id: string, category_id: string, cadence: 'weekly' | 'monthly', amount: number | null, due_day: number | null, group: 'subscription' | 'giving' = 'subscription'): Budget => ({
    ...budget(id, category_id, cadence, amount), type: 'subscription', group, due_day,
  })
  const cats = [...categories, cat('claude', 'Claude', 30)]
  const build = (budgets: Budget[], payments: { occurred_on: string; category_id: string; kind: 'expense' | 'income'; amount_centavos: number }[] = [], expectedIncome: number | null = 2_000_000) =>
    buildBoard({
      budgets, categories: cats, period: NOV, asOf: '2026-11-18', expectedIncome,
      spent: { daily: new Map(), weekly: new Map(), monthly: new Map() }, history: new Map(), payments,
    })

  it('keeps Subscriptions out of the Spending-limit sections and the Home attention list', () => {
    const b = build([budget('b-food', 'food', 'daily', 30000), sub('s1', 'claude', 'monthly', 110000, 5)])
    expect(b.subscriptions.map((r) => r.category?.name)).toEqual(['Claude'])
    expect(b.all.map((r) => r.category?.name)).toEqual(['Food'])
    expect(b.month).toHaveLength(0)
    expect(attentionRows(b)).toHaveLength(0)
  })

  it('takes Subscriptions off the plan first: committed, spending, then unallocated', () => {
    const b = build([
      sub('s1', 'claude', 'monthly', 110000, 5),
      sub('s2', 'charity', 'weekly', 20000, 4, 'giving'), // 4 Thursdays in Nov 2026 = 80000
      budget('b-food', 'food', 'daily', 30000), // 900000
    ])
    expect(b.committed).toBe(110000 + 80000)
    expect(b.spendingAllocated).toBe(900000)
    expect(b.allocated).toBe(b.committed + b.spendingAllocated)
    expect(b.unallocated).toBe(2_000_000 - 1_090_000)
  })

  it('still to pay shrinks as payments are logged, including a quick-add expense', () => {
    const none = build([sub('s1', 'claude', 'monthly', 110000, 5)])
    expect(none.stillToPay).toBe(110000)
    const paid = build([sub('s1', 'claude', 'monthly', 110000, 5)], [{ occurred_on: '2026-11-05', category_id: 'claude', kind: 'expense', amount_centavos: 110000 }])
    expect(paid.stillToPay).toBe(0)
    expect(paid.subscriptions[0]!.status.current.status).toBe('paid')
  })

  it('a Subscription with no amount owes nothing and counts for nothing', () => {
    const b = build([sub('s1', 'charity', 'weekly', null, 4, 'giving')])
    expect(b.committed).toBe(0)
    expect(b.stillToPay).toBe(0)
    expect(b.subscriptions[0]!.status.current.status).toBe('unset')
  })

  it('lists the next due first and puts undated ones last', () => {
    const b = build([sub('s1', 'claude', 'monthly', 110000, null), sub('s2', 'charity', 'monthly', 50000, 20), sub('s3', 'misc', 'monthly', 9000, 7)])
    expect(b.subscriptions.map((r) => r.budget.id)).toEqual(['s3', 's2', 's1'])
  })

  it('a Subscription never carries a Rollover', () => {
    const history = new Map([['claude', new Map([['2026-10-01', { cadence: 'monthly' as const, rollover: true, amount: 100, spent: 0 }]])]])
    const b = buildBoard({
      budgets: [{ ...sub('s1', 'claude', 'monthly', 110000, 5), rollover: true }], categories: cats, period: NOV, asOf: '2026-11-18', expectedIncome: null,
      spent: { daily: new Map(), weekly: new Map(), monthly: new Map() }, history,
    })
    expect(b.subscriptions[0]!.status.current.amount).toBe(110000)
    expect(b.all).toHaveLength(0)
  })
})
