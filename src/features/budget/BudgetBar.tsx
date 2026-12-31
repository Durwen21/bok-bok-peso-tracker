import type { BudgetStatus } from '@/lib/budget'
import { formatMoney, spokenMoney } from '@/lib/money'

/** Text beside a bar: what is left, or by how much it is over. Facts only, no praise or blame. */
export function remainingText(status: BudgetStatus): string {
  if (status.remaining === null) return 'No amount yet'
  return status.remaining >= 0
    ? `${formatMoney(status.remaining)} left`
    : `${formatMoney(-status.remaining)} over`
}

function spokenState(status: BudgetStatus): string {
  if (status.remaining === null || status.limit === null) return 'No amount set yet'
  const of = `of ${spokenMoney(status.limit)}`
  return status.remaining >= 0
    ? `${spokenMoney(status.remaining)} left ${of}`
    : `${spokenMoney(-status.remaining)} over ${of}`
}

const FILL: Record<string, string> = { ok: 'bg-leaf', near: 'bg-amber', over: 'bg-plum' }
const TEXT: Record<string, string> = { ok: 'text-ink', near: 'text-amber', over: 'text-plum' }

/**
 * The inset-track Budget bar. Within plan = leaf, approaching = amber, past plan = plum with a
 * tick at the limit and a hatched overflow. The remaining amount is always printed, so state never rests on colour.
 */
export function BudgetBar({ label, status, caption }: { label: string; status: BudgetStatus; caption?: string }) {
  const { level, limit, spent } = status
  const set = limit !== null
  const over = level === 'over'

  // Within the limit the fill is spent/limit. Past it the track is spent wide, with the limit drawn as a tick.
  const tickPct = over && limit! > 0 ? (limit! * 100) / spent : null
  // Solid up to the limit tick, hatched beyond it.
  const fillPct = !set ? 0 : over ? tickPct ?? 0 : limit! > 0 ? Math.min(100, (spent * 100) / limit!) : 0

  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <span className="min-w-0 truncate text-[15px] font-bold text-ink">{label}</span>
        <span className={`shrink-0 font-display text-[17px] font-semibold ${TEXT[level] ?? 'text-ink-2'}`}>{remainingText(status)}</span>
      </div>
      <div
        role="meter"
        aria-label={`${label} budget`}
        aria-valuemin={0}
        aria-valuemax={set ? Math.max(limit!, 0) : 1}
        aria-valuenow={set ? Math.min(spent, Math.max(limit!, 0)) : 0}
        aria-valuetext={spokenState(status)}
        className="relative mt-1.5 h-3.5 overflow-hidden rounded-full bg-sunken shadow-[var(--clay-press)] lg:h-4"
      >
        {set && (
          <>
            <div
              className={`absolute inset-y-0 left-0 rounded-full ${FILL[level] ?? 'bg-leaf'}`}
              style={{ width: `${fillPct}%`, transition: 'width var(--dur-base) var(--ease-out)' }}
            />
            {tickPct !== null && (
              <>
                <div className="hatch-plum absolute inset-y-0 right-0" style={{ left: `${tickPct}%` }} aria-hidden="true" />
                <div className="absolute inset-y-0 w-0.5 bg-ink" style={{ left: `calc(${tickPct}% - 1px)` }} aria-hidden="true" />
              </>
            )}
            {over && limit! <= 0 && <div className="hatch-plum absolute inset-0" aria-hidden="true" />}
          </>
        )}
      </div>
      <div className="mt-1 flex items-baseline justify-between gap-3 text-xs font-bold text-ink-2">
        <span className="min-w-0 truncate">{caption}</span>
        {set && <span className="shrink-0">of {formatMoney(limit!)}</span>}
      </div>
      {status.carried !== 0 && (
        <p className="mt-0.5 text-xs font-bold text-ink-2">Carried over {formatMoney(status.carried)}</p>
      )}
    </div>
  )
}
