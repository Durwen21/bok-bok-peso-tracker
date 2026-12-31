import { useMemo, useRef, useState } from 'react'
import { useCategories, useRangeTransactions } from '@/data/hooks'
import { chartWindow, formatDayShort, rangeOf, todayISO, weekdayInitial, type RangeKind } from '@/lib/dates'
import { spokenMoney } from '@/lib/money'
import { categorySplit, dailyTotals, peakDay, type CategoryPart, type DayTotal } from '@/lib/spending'
import { CategoryIcon } from './icons'
import { Mascot } from './Mascot'
import { Money } from './Money'
import { Banner, Skeleton } from './ui'

// Home's expense charts: spending by day and by category,
// following the Today / Week / Month switch. Plain HTML and CSS, no chart library.

const BAR_AREA = 112 // px; the tallest day fills it, bars start at zero

/** Axis labels: a weekday letter for up to a week of bars, a day number every seventh bar for a month. */
function axisLabel(day: DayTotal, index: number, count: number): string {
  if (count <= 7) return weekdayInitial(day.date)
  return index % 7 === 0 ? String(Number(day.date.slice(8))) : ''
}

function DailyBars({ days, today, unit }: { days: DayTotal[]; today: string; unit: string }) {
  const [hover, setHover] = useState<string | null>(null)
  const [pinned, setPinned] = useState<string | null>(null)
  const refs = useRef<(HTMLButtonElement | null)[]>([])
  const peak = useMemo(() => peakDay(days), [days])
  const max = peak?.centavos ?? 0
  const activeDate = hover ?? pinned
  const active = days.find((d) => d.date === activeDate) ?? null
  // Roving tab stop: one stop for the whole chart, arrows move between days.
  const tabDate = activeDate ?? (days.some((d) => d.date === today) ? today : days.at(-1)?.date)

  function onKeyDown(e: React.KeyboardEvent, i: number) {
    const to = e.key === 'ArrowRight' ? i + 1 : e.key === 'ArrowLeft' ? i - 1 : e.key === 'Home' ? 0 : e.key === 'End' ? days.length - 1 : null
    if (to === null || to < 0 || to >= days.length) return
    e.preventDefault()
    setPinned(days[to]!.date)
    refs.current[to]?.focus()
  }

  const total = days.reduce((s, d) => s + d.centavos, 0)
  const summary = peak
    ? `Spending by day, ${unit}: ${spokenMoney(total)} in total. Highest day ${formatDayShort(peak.date)}, ${spokenMoney(peak.centavos)}.`
    : `Spending by day, ${unit}: nothing spent.`

  return (
    <div>
      {/* Reading of one bar. Fixed height so choosing a day never moves the chart. */}
      <p className="flex min-h-7 items-center justify-between gap-3 text-sm font-bold text-ink-2" aria-live="polite">
        {active ? (
          <>
            <span>{formatDayShort(active.date)}</span>
            <Money centavos={active.centavos} kind={active.centavos ? 'expense' : 'neutral'} size="md" />
          </>
        ) : peak ? (
          <>
            <span>Highest: {formatDayShort(peak.date)}</span>
            <Money centavos={peak.centavos} kind="expense" size="md" />
          </>
        ) : null}
      </p>

      <div role="group" aria-label={summary} className="mt-2">
        <div
          className="flex items-end border-b border-rule"
          style={{ height: BAR_AREA, gap: days.length > 10 ? 3 : 10 }}
          onPointerLeave={(e) => e.pointerType === 'mouse' && setHover(null)}
        >
          {days.map((d, i) => {
            const h = d.centavos > 0 ? Math.max(4, Math.round((d.centavos / max) * BAR_AREA)) : 3
            const on = activeDate === d.date
            return (
              <button
                key={d.date}
                ref={(el) => { refs.current[i] = el }}
                type="button"
                tabIndex={d.date === tabDate ? 0 : -1}
                aria-pressed={pinned === d.date}
                aria-label={`${formatDayShort(d.date)}, ${d.centavos ? `spent ${spokenMoney(d.centavos)}` : 'nothing spent'}`}
                onClick={() => setPinned((p) => (p === d.date ? null : d.date))}
                onKeyDown={(e) => onKeyDown(e, i)}
                onPointerEnter={(e) => e.pointerType === 'mouse' && setHover(d.date)}
                // The whole column is the hit area (full chart height); the bar inside is only what is drawn.
                className="flex h-full min-w-0 flex-1 items-end justify-center rounded-sm outline-offset-1"
              >
                <span
                  aria-hidden="true"
                  className="block w-full max-w-[28px] rounded-full transition-opacity"
                  style={{
                    height: h,
                    background: d.centavos > 0 ? 'var(--chart-1)' : 'var(--rule)',
                    opacity: activeDate && !on ? 0.4 : 1,
                  }}
                />
              </button>
            )
          })}
        </div>
        <div className="mt-1.5 flex" style={{ gap: days.length > 10 ? 3 : 10 }} aria-hidden="true">
          {days.map((d, i) => (
            <span
              key={d.date}
              className={`relative min-w-0 flex-1 text-center text-xs ${d.date === today ? 'font-extrabold text-ink' : 'font-bold text-ink-2'}`}
            >
              {/* Month: a label wider than its bar may spill into the empty cells beside it. */}
              <span className={days.length > 10 ? 'absolute left-1/2 -translate-x-1/2' : ''}>{axisLabel(d, i, days.length)}</span>
              {days.length <= 10 && d.date === today && <span className="mx-auto mt-0.5 block size-1 rounded-full bg-ink" />}
              {days.length <= 10 && d.date !== today && <span className="block h-1.5" />}
            </span>
          ))}
        </div>
        {days.length > 10 && <div className="h-4" aria-hidden="true" />}
      </div>
    </div>
  )
}

const RAMP = ['var(--chart-1)', 'var(--chart-2)', 'var(--chart-3)', 'var(--chart-3)', 'var(--chart-3)']
const shareText = (p: CategoryPart) => (p.centavos > 0 && p.percent === 0 ? '<1%' : `${p.percent}%`)

function CategoryBars({ parts, total, nameIcon }: { parts: CategoryPart[]; total: number; nameIcon: (p: CategoryPart) => string | null }) {
  return (
    <div>
      <ul className="space-y-3">
        {parts.map((p, i) => {
          const icon = nameIcon(p)
          return (
            <li key={p.key}>
              <div className="flex items-center gap-2">
                {icon && <CategoryIcon name={icon} size={16} />}
                <span className="min-w-0 flex-1 truncate text-[15px] font-bold text-ink">{p.label}</span>
                <span className="shrink-0 text-sm font-bold text-ink-2">
                  <span className="sr-only">{p.percent} percent</span>
                  <span aria-hidden="true">{shareText(p)}</span>
                </span>
                <Money centavos={p.centavos} size="sm" className="w-[104px] shrink-0 text-right" />
              </div>
              <div className="mt-1.5 h-3.5 rounded-full bg-sunken" aria-hidden="true">
                <div
                  className="h-full rounded-full"
                  style={{
                    width: `${Math.max(1.5, (p.centavos / total) * 100)}%`,
                    background: p.others ? 'var(--chart-muted)' : RAMP[i] ?? 'var(--chart-3)',
                  }}
                />
              </div>
            </li>
          )
        })}
      </ul>
      <div className="total-rule mt-3 flex items-center justify-between gap-3 px-1 py-2">
        <span className="font-display text-base font-semibold text-ink">Total spent</span>
        <Money centavos={total} kind="expense" size="md" />
      </div>
    </div>
  )
}

/** "View as table": the same two data sets as plain tables. */
function ChartTables({ days, split, unit }: { days: DayTotal[]; split: ReturnType<typeof categorySplit>; unit: string }) {
  return (
    <div className="space-y-5">
      <table className="w-full text-sm">
        <caption className="mb-1 text-left text-xs font-bold text-ink-2">Spending by day, {unit}</caption>
        <thead>
          <tr>
            <th scope="col" className="pb-1 text-left text-xs font-bold text-ink-2">Day</th>
            <th scope="col" className="pb-1 text-right text-xs font-bold text-ink-2">Spent</th>
          </tr>
        </thead>
        <tbody>
          {days.map((d) => (
            <tr key={d.date} className="border-t border-rule">
              <th scope="row" className="py-1.5 text-left font-bold text-ink">{formatDayShort(d.date)}</th>
              <td className="py-1.5 text-right"><Money centavos={d.centavos} size="sm" /></td>
            </tr>
          ))}
        </tbody>
      </table>
      {split && (
        <table className="w-full text-sm">
          <caption className="mb-1 text-left text-xs font-bold text-ink-2">Spending by category</caption>
          <thead>
            <tr>
              <th scope="col" className="pb-1 text-left text-xs font-bold text-ink-2">Category</th>
              <th scope="col" className="pb-1 text-right text-xs font-bold text-ink-2">Share</th>
              <th scope="col" className="pb-1 text-right text-xs font-bold text-ink-2">Spent</th>
            </tr>
          </thead>
          <tbody>
            {split.parts.map((p) => (
              <tr key={p.key} className="border-t border-rule">
                <th scope="row" className="py-1.5 pr-2 text-left font-bold text-ink">{p.label}</th>
                <td className="py-1.5 text-right font-bold text-ink-2">{shareText(p)}</td>
                <td className="py-1.5 text-right"><Money centavos={p.centavos} size="sm" /></td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t border-ink">
              <th scope="row" className="pt-2 text-left font-display text-base font-semibold text-ink">Total</th>
              <td />
              <td className="pt-2 text-right"><Money centavos={split.total} kind="expense" size="md" /></td>
            </tr>
          </tfoot>
        </table>
      )}
    </div>
  )
}

export function SpendingCharts({ kind }: { kind: RangeKind }) {
  const today = todayISO()
  const win = chartWindow(kind)
  const range = rangeOf(kind)
  const txQ = useRangeTransactions(win.from, win.to)
  const categoriesQ = useCategories()
  const [asTable, setAsTable] = useState(false)

  const categories = categoriesQ.data
  const byId = useMemo(() => new Map((categories ?? []).map((c) => [c.id, c])), [categories])
  const rows = txQ.data
  const days = useMemo(() => (rows ? dailyTotals(rows, 'expense', win.from, win.to) : null), [rows, win.from, win.to])
  const split = useMemo(
    () => (rows && categories ? categorySplit(rows, 'expense', range.from, range.to, (id) => byId.get(id)?.name ?? 'Uncategorized') : null),
    [rows, categories, byId, range.from, range.to],
  )
  const nothing = days !== null && days.every((d) => d.centavos === 0)
  const unit = win.label.toLowerCase()

  return (
    <section aria-labelledby="spending-h" className="panel">
      <div className="mb-3 flex items-start justify-between gap-3">
        <div>
          <h2 id="spending-h" className="font-display text-lg font-semibold text-ink">Spending</h2>
          <p className="mt-0.5 text-xs font-bold text-ink-2">{win.label}. Transfers are not counted.</p>
        </div>
        {days && !nothing && (
          <button type="button" onClick={() => setAsTable((v) => !v)} className="btn btn-text shrink-0" aria-pressed={asTable}>
            {asTable ? 'View as chart' : 'View as table'}
          </button>
        )}
      </div>

      {txQ.isError ? (
        <Banner action={<button onClick={() => void txQ.refetch()} className="shrink-0 font-bold underline">Try again</button>}>
          Couldn&rsquo;t load your spending. Check your connection and try again.
        </Banner>
      ) : !days ? (
        // Real outer size, so nothing jumps when the data arrives.
        <div aria-busy="true" aria-label="Loading spending">
          <Skeleton className="h-7 w-full" />
          <Skeleton className="mt-2 h-[132px] w-full" />
        </div>
      ) : nothing ? (
        <div className="flex items-center gap-3 py-1">
          <Mascot pose="think" size={64} alt="" className="shrink-0" />
          <p className="text-sm font-bold text-ink-2">No spending {kind === 'day' ? 'in the last 7 days' : kind === 'week' ? 'this week' : 'this month'} yet. Charts appear after the first expense.</p>
        </div>
      ) : asTable ? (
        <ChartTables days={days} split={split} unit={unit} />
      ) : (
        <div className="space-y-6">
          <DailyBars days={days} today={today} unit={unit} />
          <div>
            <h3 className="mb-3 font-display text-base font-semibold text-ink">By category · {range.label}</h3>
            {split ? (
              <CategoryBars parts={split.parts} total={split.total} nameIcon={(p) => (p.others ? null : byId.get(p.key)?.icon ?? null)} />
            ) : (
              <p className="text-sm font-bold text-ink-2">Nothing spent {range.label.toLowerCase()}.</p>
            )}
          </div>
        </div>
      )}
    </section>
  )
}
