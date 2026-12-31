import { CalendarDays, Search, SlidersHorizontal, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { ActivityList } from '@/components/ActivityList'
import { Sheet } from '@/components/Sheet'
import { Banner, Button, Empty, SelectField, TextField } from '@/components/ui'
import type { ActivityFilters } from '@/data/api'
import { useAccounts, useActivity, useCategories } from '@/data/hooks'
import { useQuickAdd } from '@/features/quickadd/QuickAdd'
import { formatShortDate } from '@/lib/dates'
import { CalendarSheet } from './CalendarSheet'

const PAGE = 100

function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value)
  useEffect(() => {
    const t = window.setTimeout(() => setV(value), ms)
    return () => window.clearTimeout(t)
  }, [value, ms])
  return v
}

interface Draft {
  from: string
  to: string
  categoryId: string
  accountId: string
}

function FilterFields({ draft, onChange, showAccount }: { draft: Draft; onChange: (d: Draft) => void; showAccount: boolean }) {
  const { data: categories = [] } = useCategories()
  const { data: accounts = [] } = useAccounts()
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <TextField label="From" type="date" value={draft.from} onChange={(e) => onChange({ ...draft, from: e.target.value })} />
      <TextField label="To" type="date" value={draft.to} onChange={(e) => onChange({ ...draft, to: e.target.value })} />
      <SelectField label="Category" value={draft.categoryId} onChange={(e) => onChange({ ...draft, categoryId: e.target.value })}>
        <option value="">All categories</option>
        {categories.map((c) => <option key={c.id} value={c.id}>{c.name}{c.archived_at ? ' (archived)' : ''}</option>)}
      </SelectField>
      {showAccount && (
        <SelectField label="Account" value={draft.accountId} onChange={(e) => onChange({ ...draft, accountId: e.target.value })}>
          <option value="">All accounts</option>
          {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}{a.archived_at ? ' (archived)' : ''}</option>)}
        </SelectField>
      )}
    </div>
  )
}

/** "16 Nov", "16 Nov to 22 Nov", "From 16 Nov", "Until 22 Nov". */
function dateChip(from: string, to: string): string {
  if (from && to) return from === to ? formatShortDate(from) : `${formatShortDate(from)} to ${formatShortDate(to)}`
  return from ? `From ${formatShortDate(from)}` : `Until ${formatShortDate(to)}`
}

/** Search + filters + day-grouped list (phones) / table (desktop). Reused by account detail. */
export function ActivityView({ fixedAccountId }: { fixedAccountId?: string }) {
  const { openEdit } = useQuickAdd()
  const [search, setSearch] = useState('')
  const debounced = useDebounced(search, 250)
  const [draft, setDraft] = useState<Draft>({ from: '', to: '', categoryId: '', accountId: '' })
  const [limit, setLimit] = useState(PAGE)
  const [sheet, setSheet] = useState(false)
  const [calendar, setCalendar] = useState(false)

  const filters: ActivityFilters = {
    from: draft.from || undefined,
    to: draft.to || undefined,
    categoryId: draft.categoryId || undefined,
    accountId: fixedAccountId ?? (draft.accountId || undefined),
    search: debounced.trim() || undefined,
    limit,
  }
  const q = useActivity(filters)
  const activeCount = [draft.from, draft.to, draft.categoryId, fixedAccountId ? '' : draft.accountId].filter(Boolean).length
  const hasFilters = activeCount > 0 || debounced.trim() !== ''

  function clear() {
    setDraft({ from: '', to: '', categoryId: '', accountId: '' })
    setSearch('')
    setLimit(PAGE)
  }
  const change = (d: Draft) => { setDraft(d); setLimit(PAGE) }

  return (
    <div>
      <div className="flex items-end gap-2">
        <div className="relative flex-1">
          <TextField
            label="Search"
            type="search"
            autoComplete="off"
            placeholder="Note or category"
            value={search}
            onChange={(e) => { setSearch(e.target.value); setLimit(PAGE) }}
            className="[&_input]:pl-10"
          />
          <Search size={18} strokeWidth={2} aria-hidden="true" className="pointer-events-none absolute bottom-3.5 left-3.5 text-ink-3" />
        </div>
        <Button variant="secondary" onClick={() => setCalendar(true)} aria-label="Calendar" aria-haspopup="dialog">
          <CalendarDays size={18} strokeWidth={2} aria-hidden="true" />
        </Button>
        <Button variant="secondary" onClick={() => setSheet(true)} className="lg:hidden" aria-label={activeCount ? `Filters, ${activeCount} active` : 'Filters'}>
          <SlidersHorizontal size={18} strokeWidth={2} aria-hidden="true" />
          {activeCount > 0 && <span className="rounded-full bg-avo px-1.5 text-xs font-bold text-on-avo">{activeCount}</span>}
        </Button>
      </div>

      {(draft.from || draft.to) && (
        <p className="mt-3 flex">
          <button type="button" onClick={() => change({ ...draft, from: '', to: '' })} className="pill gap-1.5 !pr-2.5" aria-label="Clear date filter">
            <CalendarDays size={16} strokeWidth={2} aria-hidden="true" />
            {dateChip(draft.from, draft.to)}
            <X size={16} strokeWidth={2.25} aria-hidden="true" />
          </button>
        </p>
      )}

      <div className="mt-3 hidden lg:block">
        <FilterFields draft={draft} onChange={change} showAccount={!fixedAccountId} />
      </div>

      <Sheet open={sheet} onOpenChange={setSheet} title="Filters" description="Filter transactions by date range, category and account.">
        <div className="space-y-4 overflow-y-auto p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
          <FilterFields draft={draft} onChange={change} showAccount={!fixedAccountId} />
          <div className="flex gap-2">
            <Button variant="secondary" onClick={clear} className="flex-1">Clear filters</Button>
            <Button variant="primary" onClick={() => setSheet(false)} className="flex-1">Show results</Button>
          </div>
        </div>
      </Sheet>

      {calendar && (
        <CalendarSheet
          open
          onOpenChange={setCalendar}
          from={draft.from}
          to={draft.to}
          onPick={(from, to) => change({ ...draft, from, to })}
        />
      )}

      <div className="panel mt-4">
        {q.isError ? (
          <Banner action={<button onClick={() => void q.refetch()} className="shrink-0 font-bold underline">Try again</button>}>
            Couldn&rsquo;t load transactions. Check your connection and try again.
          </Banner>
        ) : (
          <ActivityList
            items={q.data}
            loading={q.isLoading}
            onSelect={openEdit}
            empty={
              hasFilters ? (
                <Empty bare title="No transactions match these filters." action={<Button variant="secondary" onClick={clear}>Clear filters</Button>} />
              ) : (
                <Empty bare pose="desk" title="No transactions yet.">Add one with the + button.</Empty>
              )
            }
          />
        )}
        {q.data && q.data.length >= limit && (
          <div className="mt-4 flex justify-center">
            <Button variant="secondary" onClick={() => setLimit((l) => l + PAGE)}>Show more</Button>
          </div>
        )}
      </div>
    </div>
  )
}
