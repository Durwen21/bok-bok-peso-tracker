import { Link } from 'react-router-dom'
import { CategoryIcon } from '@/components/icons'
import { Money } from '@/components/Money'
import { useBudgetBoard } from '@/data/hooks'
import { periodStart } from '@/lib/budget'
import { attentionRows } from '@/lib/budgetBoard'
import { todayISO } from '@/lib/dates'
import { dueState, dueText } from '@/lib/subscriptions'
import { BudgetBar } from './BudgetBar'

const RANK = { pastDue: 0, dueToday: 1, dueSoon: 2 } as const

/**
 * Home's Budget status (ADR-0006, ADR-0007): Spending limits that are nearly used or past plan, then Subscriptions
 * that are unpaid and due within 3 days, today or past due, in plain facts. It renders nothing while loading, on
 * error, or when nothing has an amount yet, so a new User sees no empty box. No toasts, no mascot, never red.
 */
export function BudgetStrip() {
  const today = todayISO()
  const { board } = useBudgetBoard(periodStart(today))
  if (!board) return null

  const limitsWithAmount = board.all.filter((r) => r.status.level !== 'unset')
  const subsWithAmount = board.subscriptions.filter((r) => r.status.current.status !== 'unset')
  if (limitsWithAmount.length === 0 && subsWithAmount.length === 0) return null

  const rows = attentionRows(board)
  const due = board.subscriptions
    .map((r) => ({ r, state: dueState(r.status.current, today) }))
    .filter((x): x is { r: (typeof board.subscriptions)[number]; state: NonNullable<typeof x.state> } => x.state !== null)
    .sort((a, b) => RANK[a.state] - RANK[b.state] || a.r.status.current.due!.localeCompare(b.r.status.current.due!))

  return (
    <section aria-labelledby="budget-strip-h" className="panel">
      <div className="mb-2 flex items-center justify-between">
        <h2 id="budget-strip-h" className="font-display text-lg font-semibold text-ink">Budgets</h2>
        <Link to="/budget" className="btn btn-text">See all</Link>
      </div>

      {rows.length === 0 && due.length === 0 && (
        <p className="text-sm font-bold text-ink-2">No budget is near its limit and nothing is due soon.</p>
      )}

      {rows.length > 0 && (
        <ul className="space-y-4">
          {rows.slice(0, 3).map((r) => (
            <li key={r.budget.id}>
              <BudgetBar label={r.category?.name ?? 'Category'} status={r.status} />
            </li>
          ))}
        </ul>
      )}

      {due.length > 0 && (
        <div className={rows.length > 0 ? 'mt-4 border-t border-sunken pt-3' : ''}>
          <div className="mb-1 flex items-center justify-between">
            <h3 className="text-sm font-bold text-ink-2">Due soon</h3>
            <Link to="/subscriptions" className="btn btn-text">Subscriptions</Link>
          </div>
          <ul className="divide-y divide-sunken">
            {due.slice(0, 4).map(({ r, state }) => {
              const inst = r.status.current
              return (
                <li key={r.budget.id} className="flex items-center gap-3 py-2.5">
                  <CategoryIcon name={r.category?.icon ?? 'receipt'} size={32} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[15px] font-bold text-ink">{r.category?.name ?? 'Subscription'}</span>
                    <span className={`block text-xs font-bold ${state === 'pastDue' ? 'text-plum' : 'text-amber'}`}>{dueText(inst, state, today)}</span>
                  </span>
                  <Money centavos={inst.toGo > 0 ? inst.toGo : inst.amount ?? 0} size="md" />
                </li>
              )
            })}
          </ul>
        </div>
      )}
    </section>
  )
}
