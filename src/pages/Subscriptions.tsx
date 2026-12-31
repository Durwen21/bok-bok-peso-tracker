import { Check, ChevronLeft, ChevronRight, Plus } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { CategoryIcon } from '@/components/icons'
import { Money } from '@/components/Money'
import { Banner, Button, Empty, PageTitle, Skeleton } from '@/components/ui'
import { useBudgetBoard } from '@/data/hooks'
import { MarkPaidSheet, type MarkPaidTarget } from '@/features/subscriptions/MarkPaidSheet'
import { GROUP_LABEL, periodStart, previousPeriod, nextPeriod, type SubGroup } from '@/lib/budget'
import type { SubRow } from '@/lib/budgetBoard'
import { todayISO } from '@/lib/dates'
import { formatMoney } from '@/lib/money'
import { cadenceCaption, dueState, dueText, statusText, totalsOf, windowText, wordsFor } from '@/lib/subscriptions'

const GROUPS: SubGroup[] = ['subscription', 'giving']

/** Status as a chip. Text and a mark carry the state, never colour alone. Never red. */
function StatusChip({ row, today, isCurrent }: { row: SubRow; today: string; isCurrent: boolean }) {
  const inst = row.status.current
  const due = isCurrent ? dueState(inst, today) : null
  let tone = 'bg-sunken text-ink-2'
  let text = statusText(inst, row.group)
  if (inst.status === 'paid') tone = 'bg-leaf-tint text-leaf'
  else if (due === 'pastDue') { tone = 'bg-plum-tint text-plum'; text = dueText(inst, due, today) }
  else if (due) { tone = 'bg-amber-tint text-amber'; text = dueText(inst, due, today) }
  else if (inst.status === 'partly') tone = 'bg-amber-tint text-amber'
  return (
    <span className={`inline-flex min-h-7 items-center gap-1 rounded-full px-3 text-xs font-bold ${tone}`}>
      {inst.status === 'paid' && <Check size={14} strokeWidth={2.5} aria-hidden="true" />}
      {text}
    </span>
  )
}

function Row({ row, periodKey, today, isCurrent, editable, onMark }: { row: SubRow; periodKey: string; today: string; isCurrent: boolean; editable: boolean; onMark: (t: MarkPaidTarget) => void }) {
  const inst = row.status.current
  const name = row.category?.name ?? 'Subscription'
  const weekly = row.budget.cadence === 'weekly'
  const canMark = editable && inst.status !== 'paid' && inst.status !== 'unset'
  // A Giving is never "Paid": it is Done (ADR-0007). Same logic, different words.
  const w = wordsFor(row.group)
  return (
    <li className="py-3">
      <div className="flex items-start gap-3">
        <CategoryIcon name={row.category?.icon ?? 'receipt'} size={40} />
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline justify-between gap-3">
            <p className="min-w-0 truncate text-[15px] font-bold text-ink">{name}</p>
            {inst.amount === null ? <span className="shrink-0 text-sm font-bold text-ink-2">No amount yet</span> : <Money centavos={inst.amount} size="md" />}
          </div>
          <p className="text-xs font-bold text-ink-2">
            {cadenceCaption(row.budget, periodKey)}{weekly ? ` · ${windowText(inst)}` : ''}
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <StatusChip row={row} today={today} isCurrent={isCurrent} />
            {canMark && (
              <Button type="button" variant="secondary" aria-label={`Mark ${name} ${row.group === 'giving' ? 'done' : 'paid'}`} onClick={() => onMark({ row, inst })}>{w.mark}</Button>
            )}
          </div>
          {row.status.tally && row.status.tally.total > 0 && (
            <p className="mt-1.5 text-xs font-bold text-ink-2">{w.tally} {row.status.tally.paid} of {row.status.tally.total} this month</p>
          )}
        </div>
      </div>
    </li>
  )
}

export function Subscriptions() {
  const navigate = useNavigate()
  const today = todayISO()
  const currentPeriod = periodStart(today)
  const [periodKey, setPeriodKey] = useState(currentPeriod)
  const { board, period, isLoading, isError, refetch } = useBudgetBoard(periodKey)
  const [marking, setMarking] = useState<MarkPaidTarget | null>(null)
  const isCurrent = periodKey === currentPeriod
  // A finished month is read-only: payments for it are logged in History, not marked here.
  const editable = periodKey >= currentPeriod
  const add = () => navigate('/budget?add=subscription')

  const title = (
    <PageTitle action={editable && <Button type="button" variant="primary" onClick={add}><Plus size={18} strokeWidth={2.25} aria-hidden="true" /> Add subscription</Button>}>
      Subscriptions
    </PageTitle>
  )

  if (isError) {
    return (
      <div className="rise space-y-4">
        {title}
        <Banner action={<button onClick={refetch} className="shrink-0 font-bold underline">Try again</button>}>Couldn’t load your subscriptions. Check your connection and try again.</Banner>
      </div>
    )
  }
  if (isLoading || !board) {
    return (
      <div className="space-y-4" aria-busy="true" aria-label="Loading subscriptions">
        {title}
        <Skeleton className="h-11 w-full" />
        <Skeleton className="h-40 w-full" />
      </div>
    )
  }

  const all = totalsOf(board.subscriptions.map((r) => r.status))

  return (
    <div className="rise flex max-w-[760px] flex-col gap-5 [&>*]:min-w-0">
      {title}

      <div className="flex items-center justify-between gap-2 lg:max-w-sm">
        <button type="button" onClick={() => setPeriodKey(previousPeriod(periodKey))} aria-label="Previous month" className="icon-btn !size-11">
          <ChevronLeft size={20} strokeWidth={2} aria-hidden="true" />
        </button>
        <p className="pill min-w-40 justify-center text-center" aria-live="polite">{period.label}</p>
        <button type="button" onClick={() => setPeriodKey(nextPeriod(periodKey))} aria-label="Next month" className="icon-btn !size-11">
          <ChevronRight size={20} strokeWidth={2} aria-hidden="true" />
        </button>
      </div>

      {board.subscriptions.length === 0 ? (
        <Empty pose="desk" title="No subscriptions yet." action={editable ? <Button type="button" variant="primary" onClick={add}>Add subscription</Button> : undefined}>
          Netflix, Claude, your giving. Anything you pay on a schedule.
        </Empty>
      ) : (
        <>
          <section aria-label="Summary" className="panel">
            <div className="total-rule flex items-center justify-between gap-3 px-1 py-3">
              <p className="font-display text-[15px] font-semibold text-ink">This month</p>
              <p className="text-right text-[15px] font-bold text-ink">
                {formatMoney(all.paid)} <span className="text-ink-2">of {formatMoney(all.planned)}</span>
              </p>
            </div>
            {all.toGo > 0 && <p className="mt-2 px-1 text-xs font-bold text-ink-2">{formatMoney(all.toGo)} still to go</p>}
          </section>

          {GROUPS.map((g) => {
            const rows = board.subscriptions.filter((r) => r.group === g)
            if (rows.length === 0) return null
            const t = totalsOf(rows.map((r) => r.status))
            return (
              <section key={g} aria-labelledby={`grp-${g}`} className="panel">
                <div className="mb-1 flex items-baseline justify-between gap-3">
                  <h2 id={`grp-${g}`} className="font-display text-lg font-semibold text-ink">{GROUP_LABEL[g]}</h2>
                  <p className="text-xs font-bold text-ink-2">{formatMoney(t.paid)} of {formatMoney(t.planned)}</p>
                </div>
                <ul className="divide-y divide-sunken">
                  {rows.map((r) => (
                    <Row key={r.budget.id} row={r} periodKey={periodKey} today={today} isCurrent={isCurrent} editable={editable} onMark={setMarking} />
                  ))}
                </ul>
              </section>
            )
          })}
          <p className="px-1 text-xs font-bold text-ink-2">
            To change an amount, a due day or a logo, use the <Link to="/budget" className="underline">Budget</Link> page.
          </p>
        </>
      )}

      <MarkPaidSheet target={marking} onOpenChange={(o) => { if (!o) setMarking(null) }} />
    </div>
  )
}
