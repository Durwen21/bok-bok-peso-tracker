import { ChevronDown } from 'lucide-react'
import { useMemo, useState } from 'react'
import type { AccountWithBalance } from '@/data/types'
import { accountBreakdown, formatShare, type Breakdown, type Insight, type Part } from '@/lib/accountBreakdown'
import { arcPath, donutArcs } from '@/lib/donut'
import { Mascot } from './Mascot'
import { Money } from './Money'

// The Accounts balance breakdown.

const SIZE = 176
const THICK = 24
const R = SIZE / 2 - THICK / 2

/** Fixed slot order (never cycled); the gray part is Others. Tokens are validated in index.css. */
const colorOf = (part: Part, index: number) => (part.others ? 'var(--viz-other)' : `var(--viz-${index + 1})`)

function Donut({ b, active, onHover, onPin }: { b: Breakdown; active: string | null; onHover: (key: string | null) => void; onPin: (key: string) => void }) {
  const arcs = useMemo(() => donutArcs(b.parts.map((p) => p.centavos), R), [b.parts])
  const on = b.parts.find((p) => p.key === active)
  return (
    <div className="relative mx-auto" style={{ width: SIZE, height: SIZE }}>
      <svg viewBox={`0 0 ${SIZE} ${SIZE}`} width={SIZE} height={SIZE} role="img" aria-label={b.summary}>
        {b.parts.map((p, i) => (
          <path
            key={p.key}
            d={arcPath(SIZE / 2, SIZE / 2, R, arcs[i]!)}
            fill="none"
            stroke={colorOf(p, i)}
            strokeWidth={THICK}
            opacity={active && active !== p.key ? 0.35 : 1}
            className="cursor-pointer transition-opacity"
            onPointerEnter={(e) => e.pointerType === 'mouse' && onHover(p.key)}
            onPointerLeave={(e) => e.pointerType === 'mouse' && onHover(null)}
            onClick={() => onPin(p.key)}
          />
        ))}
      </svg>
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-9 text-center" aria-hidden="true">
        {on ? (
          <>
            <span className="max-w-full truncate text-xs font-bold text-ink-2">{on.label}</span>
            <span className="font-display text-[26px] font-semibold leading-8 text-ink">{formatShare(on.centavos, b.total)}</span>
            <Money centavos={on.centavos} size="sm" />
          </>
        ) : (
          <>
            <span className="text-xs font-bold text-ink-2">Money in accounts</span>
            <Money centavos={b.total} size="sm" />
          </>
        )}
      </div>
    </div>
  )
}

function Legend({ b, active, pinned, onHover, onPin }: { b: Breakdown; active: string | null; pinned: string | null; onHover: (key: string | null) => void; onPin: (key: string) => void }) {
  return (
    <ul className="mt-4 space-y-1">
      {b.parts.map((p, i) => (
        <li key={p.key}>
          <button
            type="button"
            aria-pressed={pinned === p.key}
            onClick={() => onPin(p.key)}
            // Real mouse hover and keyboard focus only: a tap on a phone leaves an emulated hover and a
            // sticky focus behind, which would stop the pin from ever visibly releasing.
            onPointerEnter={(e) => e.pointerType === 'mouse' && onHover(p.key)}
            onPointerLeave={(e) => e.pointerType === 'mouse' && onHover(null)}
            onFocus={(e) => e.currentTarget.matches(':focus-visible') && onHover(p.key)}
            onBlur={() => onHover(null)}
            className={`flex min-h-11 w-full items-center gap-3 rounded-sm px-2 text-left hover:bg-sunken ${active === p.key ? 'bg-sunken' : ''}`}
          >
            <span aria-hidden="true" className="size-3.5 shrink-0 rounded-full" style={{ background: colorOf(p, i) }} />
            <span className="min-w-0 flex-1 truncate text-[15px] font-bold text-ink">{p.label}</span>
            <span className="w-12 shrink-0 text-right text-sm font-bold text-ink-2">{formatShare(p.centavos, b.total)}</span>
            <Money centavos={p.centavos} size="sm" />
          </button>
        </li>
      ))}
    </ul>
  )
}

type SortKey = 'name' | 'balance'

/** "View as table": the same data, sortable, with a total. */
function BreakdownTable({ b }: { b: Breakdown }) {
  const [sort, setSort] = useState<{ key: SortKey; dir: 'asc' | 'desc' }>({ key: 'balance', dir: 'desc' })
  const rows = useMemo(() => {
    const sign = sort.dir === 'asc' ? 1 : -1
    return [...b.parts].sort((x, y) => sign * (sort.key === 'name' ? x.label.localeCompare(y.label) : x.centavos - y.centavos))
  }, [b.parts, sort])
  const header = (key: SortKey, label: string, align = 'text-left') => (
    <th scope="col" aria-sort={sort.key === key ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'} className={`pb-2 ${align}`}>
      <button
        type="button"
        // Names start A to Z, amounts start largest first; clicking the same column again flips it.
        onClick={() => setSort((s) => ({ key, dir: s.key === key ? (s.dir === 'asc' ? 'desc' : 'asc') : key === 'name' ? 'asc' : 'desc' }))}
        className="min-h-11 text-xs font-bold text-ink-2 hover:underline"
      >
        {label}{sort.key === key ? (sort.dir === 'asc' ? ' ▲' : ' ▼') : ''}
      </button>
    </th>
  )
  return (
    <table className="w-full text-sm">
      <caption className="sr-only">Money by account, sortable</caption>
      <thead>
        <tr>
          {header('name', 'Account')}
          <th scope="col" className="pb-2 text-right text-xs font-bold text-ink-2">Share</th>
          {header('balance', 'Balance', 'text-right')}
        </tr>
      </thead>
      <tbody>
        {rows.map((p) => (
          <tr key={p.key} className="border-t border-rule">
            <th scope="row" className="py-2 pr-2 text-left text-[15px] font-bold text-ink">{p.label}</th>
            <td className="py-2 text-right font-bold text-ink-2">{formatShare(p.centavos, b.total)}</td>
            <td className="py-2 text-right"><Money centavos={p.centavos} size="sm" /></td>
          </tr>
        ))}
      </tbody>
      <tfoot>
        <tr className="border-t border-ink">
          <th scope="row" className="pt-2 text-left font-display text-base font-semibold text-ink">Total</th>
          <td />
          <td className="pt-2 text-right"><Money centavos={b.total} size="md" /></td>
        </tr>
      </tfoot>
    </table>
  )
}

/** one plain sentence, and the arithmetic behind it one tap away. */
function InsightCard({ insight, first }: { insight: Insight; first: boolean }) {
  const { rows, total, formula } = insight.working
  return (
    <section className="panel" aria-label="Insight">
      <div className="flex items-start gap-3">
        <p className="min-w-0 flex-1 text-[15px] font-bold leading-6 text-ink">{insight.sentence}</p>
        {first && <Mascot pose="smart" size={56} alt="" className="shrink-0" />}
      </div>
      <details className="group mt-3">
        <summary className="pill min-h-11 cursor-pointer list-none select-none gap-1.5 [&::-webkit-details-marker]:hidden">
          Show the working
          <ChevronDown size={16} strokeWidth={2.25} aria-hidden="true" className="transition-transform group-open:rotate-180" />
        </summary>
        <div className="mt-3">
          <ul className="space-y-1.5">
            {rows.map((r) => (
              <li key={r.label} className="flex items-center justify-between gap-3">
                <span className="min-w-0 truncate text-sm font-bold text-ink-2">{r.label}</span>
                <Money centavos={r.centavos} size="sm" />
              </li>
            ))}
          </ul>
          <div className="total-rule mt-2 flex items-center justify-between gap-3 px-1 py-2">
            <span className="font-display text-base font-semibold text-ink">{total.label}</span>
            <Money centavos={total.centavos} size="md" />
          </div>
          <p className="mt-2 text-xs font-bold leading-5 text-ink-2">{formula}</p>
        </div>
      </details>
    </section>
  )
}

export function BalanceBreakdown({ accounts }: { accounts: AccountWithBalance[] }) {
  const b = useMemo(() => accountBreakdown(accounts), [accounts])
  const [hover, setHover] = useState<string | null>(null)
  const [pinned, setPinned] = useState<string | null>(null)
  const [asTable, setAsTable] = useState(false)
  const active = hover ?? pinned
  const pin = (key: string) => setPinned((p) => (p === key ? null : key))

  if (accounts.every((a) => a.archived_at)) return null

  // too little data gets a short explanation and nothing else.
  if (!b) {
    return (
      <section className="panel flex items-center gap-3" aria-labelledby="split-h">
        <Mascot pose="think" size={64} alt="" className="shrink-0" />
        <div>
          <h2 id="split-h" className="font-display text-lg font-semibold text-ink">Where your money is</h2>
          <p className="mt-1 text-sm font-bold text-ink-2">The split appears once two accounts have money in them.</p>
        </div>
      </section>
    )
  }

  return (
    <div className="flex flex-col gap-3">
      <section className="panel" aria-labelledby="split-h">
        <div className="mb-3 flex items-start justify-between gap-3">
          <div>
            <h2 id="split-h" className="font-display text-lg font-semibold text-ink">Where your money is</h2>
            <p className="mt-0.5 text-xs font-bold text-ink-2">Accounts with a balance above zero. Shares are rounded.</p>
          </div>
          <button type="button" onClick={() => setAsTable((v) => !v)} className="btn btn-text shrink-0" aria-pressed={asTable}>
            {asTable ? 'View as chart' : 'View as table'}
          </button>
        </div>

        {asTable ? (
          <BreakdownTable b={b} />
        ) : (
          <>
            <Donut b={b} active={active} onHover={setHover} onPin={pin} />
            <Legend b={b} active={active} pinned={pinned} onHover={setHover} onPin={pin} />
          </>
        )}

        {b.owed.length > 0 && (
          <p className="mt-3 border-t border-rule pt-3 text-sm font-bold text-ink-2">
            Not in the chart, negative balance:{' '}
            {b.owed.map((o, i) => (
              <span key={o.id} className="whitespace-nowrap">
                {i > 0 && ', '}{o.name} <Money centavos={-o.centavos} size="sm" />
              </span>
            ))}
          </p>
        )}
      </section>

      <section aria-label="Insights" className="flex flex-col gap-3">
        {b.insights.map((i, idx) => <InsightCard key={i.id} insight={i} first={idx === 0} />)}
      </section>
    </div>
  )
}
