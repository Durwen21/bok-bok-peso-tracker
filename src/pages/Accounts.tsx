import { ChevronDown, Plus } from 'lucide-react'
import { useState } from 'react'
import { AccountsGrid, AccountsStatement } from '@/components/AccountsStatement'
import { BalanceBreakdown } from '@/components/BalanceBreakdown'
import { Money } from '@/components/Money'
import { Banner, Button, Empty, PageTitle, Segmented, Skeleton } from '@/components/ui'
import { useAccounts } from '@/data/hooks'
import { ACCOUNT_TYPE_LABEL, type AccountWithBalance } from '@/data/types'
import { AccountSheet } from '@/features/accounts/AccountForm'
import { readPref, writePref } from '@/lib/prefs'

type View = 'list' | 'grid'

export function Accounts() {
  const q = useAccounts()
  const [editing, setEditing] = useState<AccountWithBalance | null>(null)
  const [open, setOpen] = useState(false)
  // Grid is the default; a device that chose List keeps it.
  const [view, setView] = useState<View>(() => (readPref('accounts-view') === 'list' ? 'list' : 'grid'))
  const changeView = (v: View) => { setView(v); writePref('accounts-view', v) }

  const active = q.data?.filter((a) => !a.archived_at) ?? []
  const archived = q.data?.filter((a) => a.archived_at) ?? []

  function openNew() { setEditing(null); setOpen(true) }
  function openEdit(a: AccountWithBalance) { setEditing(a); setOpen(true) }

  return (
    <div className="rise">
      <PageTitle
        action={
          <Button variant="secondary" onClick={openNew}>
            <Plus size={18} strokeWidth={2.25} aria-hidden="true" /> Add account
          </Button>
        }
      >
        Accounts
      </PageTitle>

      {q.isError ? (
        <Banner action={<button onClick={() => void q.refetch()} className="shrink-0 font-medium underline">Try again</button>}>
          Couldn&rsquo;t load your accounts. Check your connection and try again.
        </Banner>
      ) : q.isLoading ? (
        <div className="space-y-2" aria-busy="true"><Skeleton className="h-14 w-full" /><Skeleton className="h-14 w-full" /><Skeleton className="h-14 w-full" /></div>
      ) : active.length === 0 && archived.length === 0 ? (
        <Empty pose="coins" title="No accounts yet." action={<Button variant="primary" onClick={openNew}>Add account</Button>}>
          Add Cash, GCash, a bank account, or a credit card to start tracking.
        </Empty>
      ) : (
        <div className="flex flex-col gap-6 lg:grid lg:grid-cols-[minmax(0,34rem)_minmax(0,28rem)] lg:items-start">
          {/* Phone: accounts, breakdown, archived. Desktop: accounts left, breakdown right, archived under accounts. */}
          <div className="min-w-0">
            {active.length > 0 && (
              <div className="mb-3 ml-auto w-48">
                <Segmented
                  label="Accounts layout"
                  value={view}
                  onChange={changeView}
                  options={[{ value: 'list', label: 'List' }, { value: 'grid', label: 'Grid' }]}
                />
              </div>
            )}
            <div className="panel">
              {view === 'grid' ? <AccountsGrid accounts={active} /> : <AccountsStatement accounts={active} />}
            </div>
            <p className="mt-3 px-1 text-xs font-bold text-ink-2">Select an account to see its transactions.</p>
          </div>

          <div className="min-w-0 lg:col-start-2 lg:row-span-2 lg:row-start-1">
            <BalanceBreakdown accounts={active} />
          </div>

          {archived.length > 0 && (
            <details className="panel group min-w-0 lg:col-start-1">
              <summary className="flex min-h-11 list-none items-center justify-between text-sm font-bold text-ink-2">
                Archived ({archived.length})
                <ChevronDown size={18} strokeWidth={2} className="transition-transform group-open:rotate-180" aria-hidden="true" />
              </summary>
              <p className="mb-2 text-xs font-bold text-ink-2">Archived accounts aren&rsquo;t included in your total balance.</p>
              <ul className="space-y-2">
                {archived.map((a) => (
                  <li key={a.id}>
                    <button
                      type="button"
                      onClick={() => openEdit(a)}
                      className="tx-row flex min-h-14 w-full items-center justify-between gap-3 px-3 py-2 text-left text-ink-3"
                    >
                      <span>
                        <span className="block text-[15px] font-bold">{a.name}</span>
                        <span className="block text-xs">{ACCOUNT_TYPE_LABEL[a.type]} · Archived</span>
                      </span>
                      <Money centavos={a.balance_centavos} size="md" />
                    </button>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </div>
      )}

      <AccountSheet open={open} onOpenChange={setOpen} account={editing} />
    </div>
  )
}
