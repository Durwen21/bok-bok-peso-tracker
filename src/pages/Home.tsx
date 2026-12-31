import { Settings } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ActivityList } from '@/components/ActivityList'
import { AccountsStatement, sumBalances } from '@/components/AccountsStatement'
import { Mascot } from '@/components/Mascot'
import { SpendingCharts } from '@/components/SpendingCharts'
import { useIsDesktop } from '@/components/Sheet'
import { Money } from '@/components/Money'
import { useAuth } from '@/auth/AuthProvider'
import { greetingLine } from '@/lib/profile'
import { Banner, Empty, PageTitle, Segmented, Skeleton } from '@/components/ui'
import { useAccounts, useActivity, useRangeSummary } from '@/data/hooks'
import { BudgetStrip } from '@/features/budget/BudgetStrip'
import { useQuickAdd } from '@/features/quickadd/QuickAdd'
import { periodOf, rangeOf, type RangeKind } from '@/lib/dates'

/** Phone top bar: buddy mark, wordmark, apricot period pill, settings. */
function TopBar({ label }: { label: string }) {
  return (
    <div className="flex items-center gap-3">
      <img className="brand-mark" src="/images/avocado-think.png" alt="" />
      <h1 className="mr-auto min-w-0 truncate font-display text-[18px] font-semibold text-ink">Peso Tracker</h1>
      <span className="pill pill-apricot">{label.replace(/^([A-Za-z]{3})[A-Za-z]*/, '$1')}</span>
      <Link to="/settings" aria-label="Settings" className="icon-btn !size-11">
        <Settings size={20} strokeWidth={2} aria-hidden="true" />
      </Link>
    </div>
  )
}

/** Neutral time-of-day hello with the display name. Never reacts to spending. */
function Greeting() {
  const { profile } = useAuth()
  return (
    <p className="font-display text-[22px] font-semibold leading-7 text-ink">
      {greetingLine(profile.name)}
    </p>
  )
}

export function Home() {
  const accountsQ = useAccounts()
  const [rangeKind, setRangeKind] = useState<RangeKind>('month')
  const range = rangeOf(rangeKind)
  const summaryQ = useRangeSummary(range)
  const recentQ = useActivity({ limit: 8 })
  const { openEdit } = useQuickAdd()
  const period = periodOf()

  const accounts = accountsQ.data
  const noAccounts = accountsQ.isSuccess && accounts?.length === 0

  const isDesktop = useIsDesktop()
  const title = (
    <>
      {isDesktop ? <PageTitle>{period.label}</PageTitle> : <TopBar label={period.label} />}
      <Greeting />
    </>
  )

  if (accountsQ.isError || summaryQ.isError) {
    return (
      <div className="rise space-y-4">
        {title}
        <Banner action={<button onClick={() => { void accountsQ.refetch(); void summaryQ.refetch() }} className="shrink-0 font-bold underline">Try again</button>}>
          Couldn&rsquo;t load your balances. Check your connection and try again.
        </Banner>
      </div>
    )
  }

  if (noAccounts) {
    return (
      <div className="rise space-y-5">
        {title}
        <Empty
          pose="coins"
          title="Add your first account to start tracking."
          action={<Link to="/accounts" className="btn btn-primary">Add account</Link>}
        >
          Cash, GCash, a bank account, or a credit card.
        </Empty>
      </div>
    )
  }

  // Archived accounts are not part of the total (the Accounts screen says so).
  const active = accounts?.filter((a) => !a.archived_at)
  const total = active ? sumBalances(active) : null

  return (
    <div className="rise flex flex-col gap-5 lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)] lg:items-start lg:gap-x-6 lg:gap-y-5 [&>*]:min-w-0">
      <div className="flex flex-col gap-5 lg:col-span-2 [&>*]:min-w-0">{title}</div>

      <div className="flex flex-col gap-5 lg:col-start-1">
        {/* hero: the one saturated card on the screen; the buddy peeks over it */}
        <div className="hero mt-7">
          <Mascot
            pose="study"
            size={72}
            alt=""
            className="pointer-events-none absolute -top-[46px] right-5"
          />
          <section aria-labelledby="total-h">
            <h2 id="total-h" className="font-display text-[15px] font-medium">Total balance</h2>
            <div className="mt-1">
              {total === null ? <Skeleton onHero className="h-12 w-56" /> : <Money centavos={total} size="hero" onHero />}
            </div>
          </section>

          <div className="mt-4">
            <Segmented
              label="Spent and earned over"
              value={rangeKind}
              onChange={setRangeKind}
              options={[
                { value: 'day', label: 'Day' },
                { value: 'week', label: 'Week' },
                { value: 'month', label: 'Month' },
              ]}
            />
          </div>

          <section aria-labelledby="period-h" className="mt-3 flex flex-col gap-2">
            <h2 id="period-h" className="sr-only">{range.label}</h2>
            <div className="hero-chip flex items-center justify-between gap-3">
              <p className="font-display text-[14px] font-medium">Spent</p>
              {summaryQ.data ? <Money centavos={summaryQ.data.spent} kind="expense" size="lg" onHero /> : <Skeleton onHero className="h-8 w-32" />}
            </div>
            <div className="hero-chip flex items-center justify-between gap-3">
              <p className="font-display text-[14px] font-medium">Earned</p>
              {summaryQ.data ? <Money centavos={summaryQ.data.earned} kind="income" size="lg" onHero /> : <Skeleton onHero className="h-8 w-32" />}
            </div>
          </section>
        </div>

        <aside aria-labelledby="accounts-h" className="panel hidden lg:block">
          <h2 id="accounts-h" className="mb-3 font-display text-lg font-semibold text-ink">Accounts</h2>
          {active ? <AccountsStatement accounts={active} /> : <Skeleton className="h-40 w-full" />}
        </aside>
      </div>

      <div className="flex flex-col gap-5 lg:col-start-2 lg:row-start-2 lg:mt-7 [&>*]:min-w-0">
        <BudgetStrip />

        <SpendingCharts kind={rangeKind} />

        <section aria-labelledby="recent-h" className="panel">
          <div className="mb-2 flex items-center justify-between">
            <h2 id="recent-h" className="font-display text-lg font-semibold text-ink">Recent</h2>
            <Link to="/activity" className="btn btn-text">See all</Link>
          </div>
          <ActivityList
            items={recentQ.data}
            loading={recentQ.isLoading}
            grouped={false}
            compact
            onSelect={openEdit}
            empty={<Empty bare pose="desk" title="No transactions yet.">Add one with the + button.</Empty>}
          />
        </section>
      </div>
    </div>
  )
}
