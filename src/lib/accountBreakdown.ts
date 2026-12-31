// Accounts balance breakdown. Deterministic and explainable: every
// insight carries its working, and the working's rows add up to its total. Integer centavos only;
// shares are whole percents from integer maths.

import { ACCOUNT_TYPE_LABEL, type AccountType, type AccountWithBalance } from '@/data/types'
import { formatMoney } from './money'

/** The donut's named parts; anything beyond folds into one "Others" part. */
export const MAX_NAMED_PARTS = 5

export interface Part {
  key: string
  label: string
  centavos: number
  /** Whole percent, rounded half up. 0 means "less than 1%" when centavos > 0. */
  percent: number
  accountIds: string[]
  /** The gray part: several small Accounts folded together, or the one Account past the fifth. */
  others: boolean
}

export interface Working {
  /** Signed centavos; the rows sum to `total`. */
  rows: { label: string; centavos: number }[]
  total: { label: string; centavos: number }
  formula: string
}

export interface Insight {
  id: 'largest' | 'types' | 'owed'
  sentence: string
  working: Working
}

export interface Breakdown {
  parts: Part[]
  /** Sum of the balances above zero: the whole the donut splits. */
  total: number
  owed: { id: string; name: string; centavos: number }[]
  owedTotal: number
  /** Money in accounts minus what is owed: equals the sum of all active balances. */
  net: number
  insights: Insight[]
  /** One sentence for the chart's accessible name. */
  summary: string
}

/** part / whole as a whole percent, rounded half up, integer maths. whole must be > 0. */
export function percentOf(part: number, whole: number): number {
  return Math.floor((part * 200 + whole) / (whole * 2))
}

/** "81%", or "less than 1%" / "<1%" for a non-zero part that rounds to 0. */
export function formatShare(part: number, whole: number, style: 'short' | 'long' = 'short'): string {
  const p = percentOf(part, whole)
  if (part > 0 && p === 0) return style === 'long' ? 'less than 1%' : '<1%'
  return `${p}%`
}

const byBalanceThenName = (a: AccountWithBalance, b: AccountWithBalance) =>
  b.balance_centavos - a.balance_centavos || a.name.localeCompare(b.name)

/** Null when there is nothing worth plotting: fewer than two active Accounts with money. */
export function accountBreakdown(accounts: AccountWithBalance[]): Breakdown | null {
  const active = accounts.filter((a) => !a.archived_at)
  const positive = active.filter((a) => a.balance_centavos > 0).sort(byBalanceThenName)
  if (positive.length < 2) return null

  const total = positive.reduce((s, a) => s + a.balance_centavos, 0)
  const negative = active.filter((a) => a.balance_centavos < 0).sort((a, b) => a.balance_centavos - b.balance_centavos || a.name.localeCompare(b.name))
  const owed = negative.map((a) => ({ id: a.id, name: a.name, centavos: -a.balance_centavos }))
  const owedTotal = owed.reduce((s, o) => s + o.centavos, 0)

  const named = positive.slice(0, MAX_NAMED_PARTS)
  const rest = positive.slice(MAX_NAMED_PARTS)
  const parts: Part[] = named.map((a) => ({
    key: a.id, label: a.name, centavos: a.balance_centavos, percent: percentOf(a.balance_centavos, total), accountIds: [a.id], others: false,
  }))
  if (rest.length > 0) {
    const sum = rest.reduce((s, a) => s + a.balance_centavos, 0)
    parts.push({
      key: 'others',
      label: rest.length === 1 ? rest[0]!.name : `Others (${rest.length} accounts)`,
      centavos: sum, percent: percentOf(sum, total), accountIds: rest.map((a) => a.id), others: true,
    })
  }

  const insights: Insight[] = []
  const counted = 'Only Accounts with a balance above zero are counted.'

  // (a) the largest Account's share
  const largest = positive[0]!
  insights.push({
    id: 'largest',
    sentence: `${largest.name} holds ${formatShare(largest.balance_centavos, total, 'long')} of your money.`,
    working: {
      rows: positive.map((a) => ({ label: a.name, centavos: a.balance_centavos })),
      total: { label: 'Money in accounts', centavos: total },
      formula: `${formatMoney(largest.balance_centavos)} ÷ ${formatMoney(total)} = ${formatShare(largest.balance_centavos, total, 'long')}, rounded to a whole percent. ${counted}`,
    },
  })

  // (b) the split by Account type, only when more than one type holds money
  const byType = new Map<AccountType, { centavos: number; count: number }>()
  for (const a of positive) {
    const cur = byType.get(a.type) ?? { centavos: 0, count: 0 }
    byType.set(a.type, { centavos: cur.centavos + a.balance_centavos, count: cur.count + 1 })
  }
  if (byType.size >= 2) {
    const types = [...byType.entries()].sort((a, b) => b[1].centavos - a[1].centavos || ACCOUNT_TYPE_LABEL[a[0]].localeCompare(ACCOUNT_TYPE_LABEL[b[0]]))
    insights.push({
      id: 'types',
      sentence: `By type: ${types.map(([t, v]) => `${ACCOUNT_TYPE_LABEL[t]} ${formatShare(v.centavos, total, 'long')}`).join(', ')}.`,
      working: {
        rows: types.map(([t, v]) => ({ label: `${ACCOUNT_TYPE_LABEL[t]} (${v.count} ${v.count === 1 ? 'account' : 'accounts'})`, centavos: v.centavos })),
        total: { label: 'Money in accounts', centavos: total },
        formula: `Each share is the type's total ÷ ${formatMoney(total)}, rounded to a whole percent. ${counted}`,
      },
    })
  }

  // (c) negative balances and the total after them
  const net = total - owedTotal
  if (owed.length > 0) {
    insights.push({
      id: 'owed',
      sentence: `${owed.length} ${owed.length === 1 ? 'account has' : 'accounts have'} a negative balance, ${formatMoney(owedTotal)} in all. Your total balance is ${formatMoney(net)}.`,
      working: {
        rows: [
          { label: 'Money in accounts', centavos: total },
          ...negative.map((a) => ({ label: a.name, centavos: a.balance_centavos })),
        ],
        total: { label: 'Total balance', centavos: net },
        formula: 'Money in accounts, plus each negative balance, is your total balance (the figure on Home).',
      },
    })
  }

  const summary = `Your money by account: ${parts.map((p) => `${p.label} ${formatShare(p.centavos, total, 'long')}`).join(', ')}.`
  return { parts, total, owed, owedTotal, net, insights, summary }
}
