import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Sheet } from '@/components/Sheet'
import { Button } from '@/components/ui'
import { useRangeTransactions } from '@/data/hooks'
import { addMonths, calendarWeeks, formatDayShort, monthOf, todayISO } from '@/lib/dates'
import { spokenMoney } from '@/lib/money'
import { dayFlows } from '@/lib/spending'

// The History calendar. Picks a day or a whole month for the list.
// A day shows what happened on it: a filled dot for spending, a ring for income. Transfers are not shown.

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** The date filter now applied to the list ('' = none). */
  from: string
  to: string
  onPick: (from: string, to: string) => void
}

export function CalendarSheet({ open, onOpenChange, from, to, onPick }: Props) {
  const today = todayISO()
  // Opens on the month being looked at, else this month. A fresh mount per open keeps this simple.
  const [shown, setShown] = useState(() => monthOf(from || today).from)
  const month = monthOf(shown)
  const txQ = useRangeTransactions(month.from, month.to)
  const flows = useMemo(() => dayFlows(txQ.data ?? []), [txQ.data])
  const weeks = useMemo(() => calendarWeeks(shown), [shown])

  const isDay = from !== '' && from === to
  const isWholeMonth = from === month.from && to === month.to

  function pick(a: string, b: string) {
    onPick(a, b)
    onOpenChange(false)
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange} title="Calendar" description="Pick a day or a whole month to show in History.">
      <div className="flex-1 space-y-4 overflow-y-auto p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
        <div className="flex items-center justify-between gap-2">
          <button type="button" onClick={() => setShown(addMonths(shown, -1))} aria-label="Previous month" className="icon-btn !size-11">
            <ChevronLeft size={20} strokeWidth={2.25} aria-hidden="true" />
          </button>
          <h3 className="font-display text-lg font-semibold text-ink" aria-live="polite">{month.label}</h3>
          <button type="button" onClick={() => setShown(addMonths(shown, 1))} aria-label="Next month" className="icon-btn !size-11">
            <ChevronRight size={20} strokeWidth={2.25} aria-hidden="true" />
          </button>
        </div>

        <table className="w-full table-fixed border-separate border-spacing-y-1" aria-label={`${month.label}, tap a day to show it`}>
          <thead>
            <tr>
              {WEEKDAYS.map((d) => <th key={d} scope="col" className="pb-1 text-center text-xs font-bold text-ink-2">{d}</th>)}
            </tr>
          </thead>
          <tbody>
            {weeks.map((week, wi) => (
              <tr key={wi}>
                {week.map((day, di) => {
                  if (!day) return <td key={di} />
                  const f = flows.get(day)
                  const selected = isDay && day === from
                  const inRange = from !== '' && !isDay && day >= from && day <= to
                  const label = [
                    formatDayShort(day),
                    day === today ? 'today' : '',
                    f?.spent ? `spent ${spokenMoney(f.spent)}` : '',
                    f?.earned ? `earned ${spokenMoney(f.earned)}` : '',
                    !f ? 'nothing logged' : '',
                  ].filter(Boolean).join(', ')
                  return (
                    <td key={day} className="p-0 text-center">
                      <button
                        type="button"
                        onClick={() => pick(day, day)}
                        aria-label={label}
                        aria-pressed={selected}
                        className={`mx-auto flex h-12 w-full max-w-[48px] flex-col items-center justify-center gap-0.5 rounded-md text-[15px] font-bold
                          ${selected ? 'bg-avo text-on-avo' : inRange ? 'bg-avo-tint text-ink' : 'text-ink hover:bg-sunken'}
                          ${day === today && !selected ? 'outline outline-2 -outline-offset-2 outline-avo' : ''}`}
                      >
                        <span aria-hidden="true">{Number(day.slice(8))}</span>
                        <span className="flex h-2 items-center gap-1" aria-hidden="true">
                          {f?.spent ? <span className="size-2 rounded-full bg-current" /> : null}
                          {f?.earned ? <span className="size-2 rounded-full border-2 border-current" /> : null}
                        </span>
                      </button>
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>

        <p className="flex items-center justify-center gap-4 text-xs font-bold text-ink-2" aria-hidden="true">
          <span className="flex items-center gap-1.5"><span className="size-2 rounded-full bg-ink-2" /> Spent</span>
          <span className="flex items-center gap-1.5"><span className="size-2 rounded-full border-2 border-ink-2" /> Earned</span>
        </p>

        {txQ.isError && <p role="alert" className="text-center text-sm font-bold text-danger">Couldn&rsquo;t load this month&rsquo;s days. You can still pick one.</p>}

        <div className="flex flex-col gap-2 sm:flex-row">
          <Button variant="secondary" onClick={() => pick(month.from, month.to)} disabled={isWholeMonth} className="flex-1">
            Show all of {month.label.split(' ')[0]}
          </Button>
          <Button variant="secondary" onClick={() => pick('', '')} disabled={!from && !to} className="flex-1">
            Clear date
          </Button>
        </div>
      </div>
    </Sheet>
  )
}
