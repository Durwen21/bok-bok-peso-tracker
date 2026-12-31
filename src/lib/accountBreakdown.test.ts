import { describe, expect, it } from 'vitest'
import type { AccountType, AccountWithBalance } from '@/data/types'
import { accountBreakdown, formatShare, percentOf } from './accountBreakdown'

let n = 0
const acct = (name: string, balance: number, type: AccountType = 'bank', archived = false): AccountWithBalance => ({
  id: `a${++n}`, name, type, opening_balance_centavos: 0, archived_at: archived ? '2026-01-01' : null, institution: null, balance_centavos: balance,
})

describe('percentOf (integer, half up)', () => {
  it.each([
    [1, 3, 33], [2, 3, 67], [1, 2, 50], [1, 8, 13], // 12.5 rounds up
    [5820000, 7169950, 81], [1250050, 7169950, 17], [99900, 7169950, 1],
  ])('%i of %i -> %i%%', (part, whole, want) => {
    expect(percentOf(part, whole)).toBe(want)
  })
  it('is exact at the amount ceiling (no float drift)', () => {
    expect(percentOf(99_999_999_999_99, 99_999_999_999_99)).toBe(100)
    expect(percentOf(49_999_999_999_99, 99_999_999_999_98)).toBe(50)
  })
  it('reads "<1%" / "less than 1%" for a tiny non-zero part', () => {
    expect(formatShare(1, 100000)).toBe('<1%')
    expect(formatShare(1, 100000, 'long')).toBe('less than 1%')
    expect(formatShare(0, 100000)).toBe('0%')
    expect(formatShare(500, 1000)).toBe('50%')
  })
})

describe('accountBreakdown', () => {
  it('needs at least two active accounts with money', () => {
    expect(accountBreakdown([])).toBeNull()
    expect(accountBreakdown([acct('Cash', 5000)])).toBeNull()
    expect(accountBreakdown([acct('Cash', 5000), acct('Empty', 0)])).toBeNull()
    expect(accountBreakdown([acct('Cash', 5000), acct('Old', 9000, 'bank', true)])).toBeNull() // archived is ignored
    expect(accountBreakdown([acct('Cash', 5000), acct('Card', -3000, 'credit_card')])).toBeNull()
  })

  it('splits the total, largest first, and ignores archived and non-positive accounts', () => {
    const b = accountBreakdown([
      acct('GCash', 99900, 'ewallet'), acct('Cash', 5820000, 'cash'), acct('BDO', 1250050, 'bank'),
      acct('Old', 777700, 'bank', true), acct('Empty', 0),
    ])!
    expect(b.total).toBe(7169950)
    expect(b.parts.map((p) => [p.label, p.centavos, p.percent])).toEqual([['Cash', 5820000, 81], ['BDO', 1250050, 17], ['GCash', 99900, 1]])
    expect(b.parts.reduce((s, p) => s + p.centavos, 0)).toBe(b.total)
    expect(b.parts.every((p) => !p.others)).toBe(true)
  })

  it('breaks ties by name so the order never flickers', () => {
    const b = accountBreakdown([acct('Beta', 1000), acct('Alpha', 1000)])!
    expect(b.parts.map((p) => p.label)).toEqual(['Alpha', 'Beta'])
  })

  it('keeps five named parts and folds the rest into Others, still summing to the total', () => {
    const accounts = [100, 90, 80, 70, 60, 50, 40].map((c, i) => acct(`Acc${i + 1}`, c * 100))
    const b = accountBreakdown(accounts)!
    expect(b.parts).toHaveLength(6)
    expect(b.parts.slice(0, 5).map((p) => p.label)).toEqual(['Acc1', 'Acc2', 'Acc3', 'Acc4', 'Acc5'])
    const others = b.parts[5]!
    expect(others).toMatchObject({ label: 'Others (2 accounts)', centavos: 9000, others: true })
    expect(others.accountIds).toHaveLength(2)
    expect(b.parts.reduce((s, p) => s + p.centavos, 0)).toBe(b.total)
  })

  it('a lone sixth account keeps its own name (gray part)', () => {
    const b = accountBreakdown([6, 5, 4, 3, 2, 1].map((c, i) => acct(`Acc${i + 1}`, c * 1000)))!
    expect(b.parts).toHaveLength(6)
    expect(b.parts[5]).toMatchObject({ label: 'Acc6', others: true })
  })

  it('lists negative balances as owed and never plots them', () => {
    const b = accountBreakdown([acct('Cash', 100000, 'cash'), acct('BDO', 50000), acct('Card', -30000, 'credit_card'), acct('Loan', -5000, 'credit_card')])!
    expect(b.total).toBe(150000)
    expect(b.parts.map((p) => p.label)).toEqual(['Cash', 'BDO'])
    expect(b.owed).toEqual([{ id: expect.any(String), name: 'Card', centavos: 30000 }, { id: expect.any(String), name: 'Loan', centavos: 5000 }])
    expect(b.owedTotal).toBe(35000)
    expect(b.net).toBe(115000) // = the sum of every active balance, i.e. Home's total
  })
})

describe('insights', () => {
  const accounts = [acct('Cash', 5820000, 'cash'), acct('BDO Savings', 1250050, 'bank'), acct('GCash', 99900, 'ewallet')]

  it('states the largest account share with its working', () => {
    const [largest] = accountBreakdown(accounts)!.insights
    expect(largest).toMatchObject({ id: 'largest', sentence: 'Cash holds 81% of your money.' })
    expect(largest!.working.formula).toContain('₱58,200.00 ÷ ₱71,699.50 = 81%')
    expect(largest!.working.formula).toContain('above zero')
  })

  it('adds the by-type split only when two or more types hold money', () => {
    const b = accountBreakdown(accounts)!
    expect(b.insights.find((i) => i.id === 'types')!.sentence).toBe('By type: Cash 81%, Bank 17%, E-wallet 1%.')
    const oneType = accountBreakdown([acct('A', 3000), acct('B', 1000)])!
    expect(oneType.insights.map((i) => i.id)).toEqual(['largest'])
  })

  it('states negative balances and the total after them, only when there are some', () => {
    expect(accountBreakdown(accounts)!.insights.some((i) => i.id === 'owed')).toBe(false)
    const b = accountBreakdown([...accounts, acct('Card', -200000, 'credit_card')])!
    const owed = b.insights.find((i) => i.id === 'owed')!
    expect(owed.sentence).toBe('1 account has a negative balance, ₱2,000.00 in all. Your total balance is ₱69,699.50.')
    expect(owed.working.total).toEqual({ label: 'Total balance', centavos: 6969950 })
  })

  it('every insight\'s working adds up to the total it states', () => {
    for (const set of [
      accounts,
      [...accounts, acct('Card', -200000, 'credit_card'), acct('Wallet2', 400, 'ewallet')],
      [1, 2, 3, 4, 5, 6, 7].map((c) => acct(`X${c}`, c * 333, c % 2 ? 'bank' : 'cash')),
    ]) {
      for (const i of accountBreakdown(set)!.insights) {
        expect(i.working.rows.reduce((s, r) => s + r.centavos, 0)).toBe(i.working.total.centavos)
      }
    }
  })

  it('uses neutral wording: no praise, blame or advice', () => {
    const b = accountBreakdown([...accounts, acct('Card', -200000, 'credit_card')])!
    const text = b.insights.map((i) => i.sentence + i.working.formula).join(' ').toLowerCase()
    for (const word of ['great', 'strong', 'good', 'bad', 'should', 'careful', 'warning', 'risk', 'debt']) expect(text).not.toContain(word)
  })

  it('summarises the chart in one sentence for assistive tech', () => {
    expect(accountBreakdown(accounts)!.summary).toBe('Your money by account: Cash 81%, BDO Savings 17%, GCash 1%.')
  })
})
