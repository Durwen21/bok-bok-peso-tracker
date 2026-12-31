import { ArrowLeftRight, ChevronDown } from 'lucide-react'
import { useId, useMemo, useState } from 'react'
import { useAccounts, useCategories } from '@/data/hooks'
import type { AccountWithBalance, ActivityItem, Category } from '@/data/types'
import { formatDayHeading, formatShortDate } from '@/lib/dates'
import { formatMoney, spokenMoney } from '@/lib/money'
import { useFeedback } from './feedback'
import { CategoryIcon } from './icons'
import { Money } from './Money'
import { Skeleton } from './ui'

interface Lookups {
  categories: Map<string, Category>
  accounts: Map<string, AccountWithBalance>
}

export function useLookups(): Lookups {
  const { data: categories } = useCategories()
  const { data: accounts } = useAccounts()
  return useMemo(
    () => ({
      categories: new Map((categories ?? []).map((c) => [c.id, c])),
      accounts: new Map((accounts ?? []).map((a) => [a.id, a])),
    }),
    [categories, accounts],
  )
}

const GRID = 'grid grid-cols-[1fr_auto] lg:grid-cols-[88px_1fr_160px_140px_150px] lg:items-center lg:gap-x-4'
// Under a day heading the date is already stated, so the table drops its Date column.
const GRID_DAY = 'grid grid-cols-[1fr_auto] lg:grid-cols-[1fr_160px_140px_150px] lg:items-center lg:gap-x-4'
// Compact: Date | Note (two lines) | Amount. Used where the table is narrow (Home).
const GRID_COMPACT = 'grid grid-cols-[1fr_auto] lg:grid-cols-[72px_minmax(0,1fr)_130px] lg:items-center lg:gap-x-4'

/**
 * One ledger row. Phone: two lines, grouped under day headings.
 * Desktop: a table row with Date | Note | Category | Account | Amount.
 */
function Row({ item, lookups, highlighted, onSelect, compact, dated }: { item: ActivityItem; lookups: Lookups; highlighted: boolean; onSelect: (i: ActivityItem) => void; compact: boolean; dated: boolean }) {
  const { categories, accounts } = lookups

  let title: string
  let category = ''
  let account = ''
  let kind: 'expense' | 'income' | 'transfer'
  let amount = item.amount_centavos
  let icon = null as React.ReactNode

  if (item.type === 'transaction') {
    const c = categories.get(item.category_id)
    category = c?.name ?? 'Uncategorized'
    account = accounts.get(item.account_id)?.name ?? 'Account'
    title = item.note?.trim() || category
    kind = item.kind
    icon = c ? <CategoryIcon name={c.icon} size={16} /> : null
  } else {
    const from = accounts.get(item.from_account_id)?.name ?? 'Account'
    const to = accounts.get(item.to_account_id)?.name ?? 'Account'
    title = item.note?.trim() || `${from} to ${to}`
    category = 'Transfer'
    account = `${from} → ${to}`
    kind = 'transfer'
    icon = <ArrowLeftRight size={16} strokeWidth={1.5} aria-hidden="true" />
  }

  const isFee = item.type === 'transaction' && item.transfer_id !== null
  // Left-edge mark carries kind without relying on color alone.
  const edge = kind === 'income' ? 'tx-income' : kind === 'transfer' ? 'tx-transfer' : ''

  return (
    <li>
      <button
        type="button"
        onClick={() => onSelect(item)}
        className={`tx-row ${highlighted ? 'anim-saved' : ''} ${compact ? GRID_COMPACT : dated ? GRID : GRID_DAY} min-h-14 w-full gap-x-3 px-3 py-2 text-left lg:min-h-12 lg:py-1.5 ${edge}`}
      >
        {(dated || compact) && <span className="hidden text-sm font-bold text-ink-2 lg:block">{formatShortDate(item.occurred_on)}</span>}
        <span className="min-w-0">
          <span className="block truncate text-[15px] font-bold text-ink">
            {title}
            {isFee && <span className="tx-fee ml-2 font-bold">Fee</span>}
          </span>
          <span className={`mt-0.5 flex items-center gap-1.5 truncate text-xs font-bold text-ink-2 ${compact ? '' : 'lg:hidden'}`}>
            {icon}
            <span className="truncate">{category} · {account}</span>
          </span>
        </span>
        <span className={`hidden items-center gap-1.5 truncate text-sm font-bold text-ink-2 ${compact ? '' : 'lg:flex'}`}>
          {icon}
          <span className="truncate">{category}</span>
        </span>
        <span className={`hidden truncate text-sm font-bold text-ink-2 ${compact ? '' : 'lg:block'}`}>{account}</span>
        <span className="self-center text-right">
          <Money centavos={amount} kind={kind} size="md" />
        </span>
      </button>
    </li>
  )
}

export function ActivityList({
  items,
  loading,
  onSelect,
  grouped = true,
  compact = false,
  empty,
}: {
  items: ActivityItem[] | undefined
  loading: boolean
  onSelect: (item: ActivityItem) => void
  grouped?: boolean
  /** Narrow table (Home): Date | Note | Amount, with category and account under the note. */
  compact?: boolean
  empty: React.ReactNode
}) {
  const lookups = useLookups()
  const { highlightId } = useFeedback()
  const listId = useId()
  // Days the user folded away. Per visit only; nothing to persist.
  const [folded, setFolded] = useState<ReadonlySet<string>>(new Set())
  const toggleDay = (day: string) =>
    setFolded((prev) => {
      const next = new Set(prev)
      if (!next.delete(day)) next.add(day)
      return next
    })

  if (loading && !items) {
    return (
      <div aria-busy="true" aria-label="Loading transactions" className="space-y-2">
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className="tx-row flex min-h-14 items-center justify-between px-3">
            <div className="space-y-2">
              <Skeleton className="h-4 w-40" />
              <Skeleton className="h-3 w-28" />
            </div>
            <Skeleton className="h-4 w-20" />
          </div>
        ))}
      </div>
    )
  }
  if (!items || items.length === 0) return <>{empty}</>

  // Table header for desktop
  const header = (
    <div className={`${compact ? GRID_COMPACT : grouped ? GRID_DAY : GRID} hidden px-3 pb-2 pl-[19px] text-xs font-bold text-ink-2 lg:grid`} aria-hidden="true">
      {(!grouped || compact) && <span>Date</span>}
      <span>Note</span>
      {!compact && <span>Category</span>}
      {!compact && <span>Account</span>}
      <span className="text-right">Amount</span>
    </div>
  )

  if (!grouped) {
    return (
      <div>
        {header}
        <ul className="space-y-2">
          {items.map((it) => (
            <Row key={`${it.type}-${it.id}`} item={it} lookups={lookups} highlighted={highlightId === it.id} onSelect={onSelect} compact={compact} dated />
          ))}
        </ul>
      </div>
    )
  }

  // Day totals are of the rows shown: a filter or the page limit can leave out some of a day's rows.
  // Transfers are neither spent nor earned; a transfer fee is an ordinary expense.
  const groups: { day: string; rows: ActivityItem[]; spent: number; earned: number }[] = []
  for (const it of items) {
    let g = groups[groups.length - 1]
    if (!g || g.day !== it.occurred_on) {
      g = { day: it.occurred_on, rows: [], spent: 0, earned: 0 }
      groups.push(g)
    }
    g.rows.push(it)
    if (it.type === 'transaction') {
      if (it.kind === 'expense') g.spent += it.amount_centavos
      else g.earned += it.amount_centavos
    }
  }

  return (
    <div>
      {header}
      {groups.map((g) => {
        const isFolded = folded.has(g.day)
        const rowsId = `${listId}-${g.day}`
        return (
          <section key={g.day} aria-label={formatDayHeading(g.day)}>
            <div className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5 bg-surface pb-2 pt-3">
              <h3 className="min-w-0 max-w-full">
                <button
                  type="button"
                  aria-expanded={!isFolded}
                  aria-controls={rowsId}
                  onClick={() => toggleDay(g.day)}
                  className="pill max-w-full gap-1.5 !pl-2.5"
                >
                  <ChevronDown size={16} strokeWidth={2.25} aria-hidden="true" className={`shrink-0 transition-transform ${isFolded ? '-rotate-90' : ''}`} />
                  <span className="truncate">{formatDayHeading(g.day)}</span>
                </button>
              </h3>
              <p className="ml-auto flex shrink-0 gap-1.5 text-xs font-bold">
                {g.spent > 0 && (
                  <span className="rounded-full bg-danger-tint px-2.5 py-1 text-danger">
                    <span className="sr-only">Spent {spokenMoney(g.spent)}</span>
                    <span aria-hidden="true">{formatMoney(-g.spent)}</span>
                  </span>
                )}
                {g.earned > 0 && (
                  <span className="rounded-full bg-leaf-tint px-2.5 py-1 text-leaf">
                    <span className="sr-only">Earned {spokenMoney(g.earned)}</span>
                    <span aria-hidden="true">{formatMoney(g.earned, { sign: 'always' })}</span>
                  </span>
                )}
              </p>
            </div>
            <ul id={rowsId} hidden={isFolded} className="space-y-2 lg:mt-1">
              {g.rows.map((it) => (
                <Row key={`${it.type}-${it.id}`} item={it} lookups={lookups} highlighted={highlightId === it.id} onSelect={onSelect} compact={compact} dated={false} />
              ))}
            </ul>
          </section>
        )
      })}
    </div>
  )
}
