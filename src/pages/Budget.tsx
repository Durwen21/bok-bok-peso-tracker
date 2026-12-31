import { ChevronLeft, ChevronRight, Plus } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useFeedback } from '@/components/feedback'
import { CategoryIcon } from '@/components/icons'
import { Money } from '@/components/Money'
import { Banner, Button, Empty, PageTitle, Skeleton } from '@/components/ui'
import { useAddGiving, useBudgetBoard, useCategories, useStartPeriod } from '@/data/hooks'
import { AllocationCard } from '@/features/budget/AllocationCard'
import { BudgetBar } from '@/features/budget/BudgetBar'
import { BudgetSheet, type BudgetSheetTarget } from '@/features/budget/BudgetSheet'
import { latestAmount, periodStart, previousPeriod, nextPeriod, windowCaption } from '@/lib/budget'
import type { BoardRow, SubRow } from '@/lib/budgetBoard'
import { todayISO } from '@/lib/dates'
import { DAILY_SUGGESTIONS, GIVING } from '@/lib/suggestions'
import { cadenceCaption } from '@/lib/subscriptions'

function PeriodSwitcher({ label, onPrev, onNext }: { label: string; onPrev: () => void; onNext: () => void }) {
  return (
    <div className="flex items-center justify-between gap-2 lg:max-w-sm">
      <button type="button" onClick={onPrev} aria-label="Previous month" className="icon-btn !size-11">
        <ChevronLeft size={20} strokeWidth={2} aria-hidden="true" />
      </button>
      <p className="pill min-w-40 justify-center text-center" aria-live="polite">{label}</p>
      <button type="button" onClick={onNext} aria-label="Next month" className="icon-btn !size-11">
        <ChevronRight size={20} strokeWidth={2} aria-hidden="true" />
      </button>
    </div>
  )
}

function Row({ row, asOf, current, editable, onOpen }: { row: BoardRow; asOf: string; current: boolean; editable: boolean; onOpen: (r: BoardRow) => void }) {
  const name = row.category?.name ?? 'Category'
  const inner = (
    <div className="flex items-start gap-3">
      <span className="mt-0.5 flex size-10 shrink-0 items-center justify-center rounded-full bg-sunken text-ink-2">
        <CategoryIcon name={row.category?.icon ?? 'tag'} size={20} />
      </span>
      <div className="min-w-0 flex-1">
        <BudgetBar label={name} status={row.status} caption={windowCaption(row.budget.cadence, row.status.window, asOf, current)} />
      </div>
    </div>
  )
  if (!editable) return <li className="py-3">{inner}</li>
  return (
    <li>
      <button
        type="button"
        onClick={() => onOpen(row)}
        aria-label={`${name}, edit budget`}
        className="block min-h-14 w-full rounded-md py-3 text-left hover:bg-sunken focus-visible:bg-sunken"
      >
        {inner}
      </button>
    </li>
  )
}

function Section({ title, rows, ...rest }: { title: string; rows: BoardRow[]; asOf: string; current: boolean; editable: boolean; onOpen: (r: BoardRow) => void }) {
  if (rows.length === 0) return null
  const id = `sec-${title.replace(/\W+/g, '-').toLowerCase()}`
  return (
    <section aria-labelledby={id} className="panel">
      <h2 id={id} className="mb-1 font-display text-lg font-semibold text-ink">{title}</h2>
      <ul className="divide-y divide-sunken">
        {rows.map((r) => <Row key={r.budget.id} row={r} {...rest} />)}
      </ul>
    </section>
  )
}

/**
 * A Subscription as an input row: what it is, how often, how much. No status and no Mark paid: tracking lives on the
 * Subscriptions page (ADR-0007), so this screen never says "left" about something permanent.
 */
function SubscriptionRow({ row, periodKey, editable, onOpen }: { row: SubRow; periodKey: string; editable: boolean; onOpen: (r: SubRow) => void }) {
  const name = row.category?.name ?? 'Subscription'
  const amount = latestAmount(row.budget.amounts)
  const inner = (
    <div className="flex items-center gap-3">
      <span className="flex size-10 shrink-0 items-center justify-center">
        <CategoryIcon name={row.category?.icon ?? 'receipt'} size={40} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[15px] font-bold text-ink">{name}</span>
        <span className="block truncate text-xs font-bold text-ink-2">
          {row.group === 'giving' ? 'Giving · ' : ''}{cadenceCaption(row.budget, periodKey)}
        </span>
      </span>
      {amount === null ? <span className="shrink-0 text-sm font-bold text-ink-2">No amount yet</span> : <Money centavos={amount} size="md" />}
    </div>
  )
  if (!editable) return <li className="py-2.5">{inner}</li>
  return (
    <li>
      <button type="button" onClick={() => onOpen(row)} aria-label={`${name}, edit subscription`} className="block min-h-14 w-full rounded-md py-2.5 text-left hover:bg-sunken focus-visible:bg-sunken">
        {inner}
      </button>
    </li>
  )
}

export function Budget() {
  const { toast } = useFeedback()
  const today = todayISO()
  const currentPeriod = periodStart(today)
  const [periodKey, setPeriodKey] = useState(currentPeriod)
  const { board, period, asOf, plan, isLoading, isError, refetch } = useBudgetBoard(periodKey)
  const categoriesQ = useCategories()
  const startPeriod = useStartPeriod()
  const addGiving = useAddGiving()
  const [sheet, setSheet] = useState<BudgetSheetTarget | null>(null)
  const [sheetOpen, setSheetOpen] = useState(false)
  const [params, setParams] = useSearchParams()

  const isCurrent = periodKey === currentPeriod
  // The past is read-only: a finished month does not change after the fact (ADR-0006).
  const editable = periodKey >= currentPeriod

  // "Add subscription" on the Subscriptions page lands here with ?add=subscription: open the form once, then tidy the URL.
  const opened = useRef(false)
  useEffect(() => {
    if (opened.current || params.get('add') !== 'subscription') return
    opened.current = true
    setSheet({ budget: null, type: 'subscription' })
    setSheetOpen(true)
    setParams({}, { replace: true })
  }, [params, setParams])

  // A Period that has never been set up starts as a copy of the last one, once.
  const started = useRef<string | null>(null)
  useEffect(() => {
    if (!plan || plan.periodRow || !editable || started.current === periodKey || startPeriod.isPending) return
    started.current = periodKey
    startPeriod.mutate({ period: periodKey, previous: previousPeriod(periodKey) }, {
      onSuccess: (n) => { if (n > 0) toast(`Started ${period.label} from last month’s budgets`) },
    })
  }, [plan, editable, periodKey, startPeriod, period.label, toast])

  const budgetedIds = useMemo(
    () => new Set([...(board?.all ?? []).map((r) => r.budget.category_id), ...(board?.subscriptions ?? []).map((r) => r.budget.category_id)]),
    [board],
  )

  function open(t: BudgetSheetTarget) {
    setSheet(t)
    setSheetOpen(true)
  }

  const categories = categoriesQ.data ?? []
  const byName = (n: string) => categories.find((c) => c.kind === 'expense' && !c.archived_at && c.name.toLowerCase() === n.toLowerCase())
  const dailySuggestions = DAILY_SUGGESTIONS.map(byName).filter((c): c is NonNullable<typeof c> => !!c && !budgetedIds.has(c.id))
  const givingMissing = GIVING.some((o) => {
    const c = byName(o.name)
    return !c || !budgetedIds.has(c.id)
  })
  const showSuggestions = editable && board !== null && (dailySuggestions.length > 0 || givingMissing)

  async function onAddGiving() {
    try {
      const n = await addGiving.mutateAsync({ period: periodKey, categories })
      toast(n > 0 ? 'Giving added. Set an amount for each.' : 'Giving is already here')
    } catch {
      toast('Couldn’t add them. Check your connection and try again.')
    }
  }

  const switcher = (
    <PeriodSwitcher label={period.label} onPrev={() => setPeriodKey(previousPeriod(periodKey))} onNext={() => setPeriodKey(nextPeriod(periodKey))} />
  )

  if (isError) {
    return (
      <div className="rise space-y-4">
        <PageTitle>Budget</PageTitle>
        <Banner action={<button onClick={refetch} className="shrink-0 font-bold underline">Try again</button>}>
          Couldn’t load your budgets. Check your connection and try again.
        </Banner>
      </div>
    )
  }

  if (isLoading || !board) {
    return (
      <div className="space-y-4" aria-busy="true" aria-label="Loading budgets">
        <PageTitle>Budget</PageTitle>
        <Skeleton className="h-11 w-full" />
        <Skeleton className="h-48 w-full" />
        <Skeleton className="h-40 w-full" />
      </div>
    )
  }

  const hasBudgets = board.all.length + board.subscriptions.length > 0
  const rowProps = {
    asOf, current: isCurrent, editable,
    onOpen: (r: BoardRow) => open({ budget: r.budget }),
  }

  const suggestions = showSuggestions && (
    <section aria-labelledby="sugg-h" className="panel">
      <h2 id="sugg-h" className="font-display text-lg font-semibold text-ink">Suggested</h2>
      <p className="mb-2 text-sm font-bold text-ink-2">Pick an amount and the app starts counting. Nothing is checked until you do.</p>
      <ul className="divide-y divide-sunken">
        {dailySuggestions.map((c) => (
          <li key={c.id}>
            <button type="button" onClick={() => open({ budget: null, type: 'spending', categoryId: c.id, cadence: 'daily' })} className="flex min-h-14 w-full items-center gap-3 rounded-md text-left hover:bg-sunken">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-sunken text-ink-2"><CategoryIcon name={c.icon} size={20} /></span>
              <span className="min-w-0 flex-1">
                <span className="block text-[15px] font-bold text-ink">{c.name}</span>
                <span className="block text-xs font-bold text-ink-2">Spending limit · Daily</span>
              </span>
              <span className="text-sm font-bold text-avo">Set amount</span>
            </button>
          </li>
        ))}
        {givingMissing && (
          <li className="py-3">
            <p className="text-[15px] font-bold text-ink">Giving</p>
            <p className="mb-2 text-xs font-bold text-ink-2">{GIVING.map((o) => o.name).join(', ')}. Each starts as a weekly subscription.</p>
            <Button type="button" variant="secondary" loading={addGiving.isPending} onClick={() => void onAddGiving()}>Add giving</Button>
          </li>
        )}
      </ul>
    </section>
  )

  return (
    <div className="rise flex flex-col gap-5 lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)] lg:items-start lg:gap-x-6 [&>*]:min-w-0">
      <div className="flex flex-col gap-5 lg:col-span-2 [&>*]:min-w-0">
        <PageTitle
          action={editable && (
            <Button type="button" variant="primary" onClick={() => open({ budget: null })}>
              <Plus size={18} strokeWidth={2.25} aria-hidden="true" /> Add budget
            </Button>
          )}
        >
          Budget
        </PageTitle>
        {switcher}
      </div>

      <div className="flex flex-col gap-5 lg:col-start-2 lg:row-start-2">
        <AllocationCard board={board} period={periodKey} label={period.label} editable={editable} />
        {suggestions}
      </div>

      <div className="flex flex-col gap-5 lg:col-start-1 lg:row-start-2">
        {!hasBudgets && (
          <Empty
            pose="study"
            title={editable ? `Plan ${period.label}.` : `No budgets in ${period.label}.`}
          >
            {editable ? 'Set your expected income, then give each category a share. Daily, weekly or monthly.' : 'Budgets you set in a month show here afterwards.'}
          </Empty>
        )}

        {board.subscriptions.length > 0 && (
          <section aria-labelledby="subs-h" className="panel">
            <div className="mb-1 flex items-center justify-between gap-3">
              <h2 id="subs-h" className="font-display text-lg font-semibold text-ink">Subscriptions</h2>
              <Link to="/subscriptions" className="btn btn-text">See status</Link>
            </div>
            <ul className="divide-y divide-sunken">
              {board.subscriptions.map((r) => (
                <SubscriptionRow key={r.budget.id} row={r} periodKey={periodKey} editable={editable} onOpen={(x) => open({ budget: x.budget })} />
              ))}
            </ul>
          </section>
        )}

        <Section title={isCurrent ? 'Today' : 'Daily'} rows={board.today} {...rowProps} />
        <Section title={isCurrent ? 'This week' : 'Weekly'} rows={board.week} {...rowProps} />
        <Section title={isCurrent ? 'This month' : 'Monthly'} rows={board.month} {...rowProps} />
      </div>

      <BudgetSheet open={sheetOpen} onOpenChange={setSheetOpen} target={sheet} period={period} budgetedIds={budgetedIds} />
    </div>
  )
}
