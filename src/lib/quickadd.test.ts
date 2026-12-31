import { describe, expect, it } from 'vitest'
import type { Account, ActivityItem, Category } from '../data/types'
import { lastUsedAccountId, rankCategories } from './quickadd'

const acct = (id: string, archived = false): Account => ({
  id, name: id, type: 'cash', opening_balance_centavos: 0, archived_at: archived ? '2026-01-01' : null, institution: null,
})
const cat = (id: string, kind: 'expense' | 'income' = 'expense', archived = false): Category => ({
  id, name: id, kind, icon: 'tag', slug: null, position: 0, archived_at: archived ? '2026-01-01' : null,
})
const tx = (id: string, account_id: string, category_id: string, created_at: string): ActivityItem => ({
  type: 'transaction', id, account_id, category_id, kind: 'expense', amount_centavos: 100,
  occurred_on: '2026-11-01', note: null, transfer_id: null, created_at,
})

describe('lastUsedAccountId', () => {
  const accounts = [acct('cash'), acct('gcash'), acct('old', true)]
  it('uses the account of the newest entry', () => {
    const activity = [tx('1', 'cash', 'f', '2026-11-01T10:00'), tx('2', 'gcash', 'f', '2026-11-02T10:00')]
    expect(lastUsedAccountId(activity, accounts)).toBe('gcash')
  })
  it('skips archived accounts', () => {
    const activity = [tx('1', 'cash', 'f', '2026-11-01T10:00'), tx('2', 'old', 'f', '2026-11-02T10:00')]
    expect(lastUsedAccountId(activity, accounts)).toBe('cash')
  })
  it('falls back to the first active account with no history', () => {
    expect(lastUsedAccountId([], accounts)).toBe('cash')
    expect(lastUsedAccountId([], [])).toBeNull()
  })
})

describe('rankCategories', () => {
  const categories = [cat('food'), cat('transport'), cat('bills'), cat('salary', 'income'), cat('gone', 'expense', true)]
  it('orders by use, most-used first', () => {
    const activity = [
      tx('1', 'a', 'bills', '1'), tx('2', 'a', 'bills', '2'), tx('3', 'a', 'transport', '3'),
    ]
    expect(rankCategories(categories, activity, 'expense').map((c) => c.id)).toEqual(['bills', 'transport', 'food'])
  })
  it('does not count auto-created transfer fees as usage', () => {
    const fee = { ...tx('f1', 'a', 'bills', '1'), transfer_id: 't1' } as ActivityItem
    const fee2 = { ...tx('f2', 'a', 'bills', '2'), transfer_id: 't2' } as ActivityItem
    const activity = [fee, fee2, tx('3', 'a', 'transport', '3')]
    expect(rankCategories(categories, activity, 'expense').map((c) => c.id)).toEqual(['transport', 'food', 'bills'])
  })
  it('keeps default order with no history, and filters kind and archived', () => {
    expect(rankCategories(categories, [], 'expense').map((c) => c.id)).toEqual(['food', 'transport', 'bills'])
    expect(rankCategories(categories, [], 'income').map((c) => c.id)).toEqual(['salary'])
  })
})
