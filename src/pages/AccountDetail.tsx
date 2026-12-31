import { ChevronLeft } from 'lucide-react'
import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { AccountAvatar } from '@/components/icons'
import { Money } from '@/components/Money'
import { Banner, Button, Skeleton } from '@/components/ui'
import { useAccounts } from '@/data/hooks'
import { ACCOUNT_TYPE_LABEL } from '@/data/types'
import { AccountSheet } from '@/features/accounts/AccountForm'
import { ActivityView } from '@/features/activity/ActivityView'

export function AccountDetail() {
  const { id = '' } = useParams()
  const q = useAccounts()
  const account = q.data?.find((a) => a.id === id)
  const [editing, setEditing] = useState(false)

  return (
    <div className="rise">
      <Link to="/accounts" className="-ml-2 flex min-h-12 items-center gap-1 px-2 text-sm font-bold text-avo hover:underline">
        <ChevronLeft size={18} strokeWidth={2} aria-hidden="true" /> Accounts
      </Link>
      {q.isLoading ? (
        <Skeleton className="mt-2 h-24 w-full" />
      ) : !account ? (
        <Banner>That account wasn&rsquo;t found.</Banner>
      ) : (
        <>
          <header className="hero mb-5 mt-2">
            <div className="flex min-w-0 items-center gap-3">
              <AccountAvatar name={account.name} type={account.type} institution={account.institution} size={48} />
              <div className="min-w-0">
                <h1 className="break-words font-display text-2xl font-semibold leading-[30px]">{account.name}</h1>
                <p className="text-sm font-bold">{ACCOUNT_TYPE_LABEL[account.type]}{account.archived_at ? ' · Archived' : ''}</p>
              </div>
            </div>
            <div className="mt-3"><Money centavos={account.balance_centavos} size="xl" onHero /></div>
            <div className="mt-2 flex items-center justify-between gap-3">
              <p className="text-xs font-bold">
                Opening balance <Money centavos={account.opening_balance_centavos} size="sm" onHero />
              </p>
              <Button variant="secondary" onClick={() => setEditing(true)} className="shrink-0">Edit account</Button>
            </div>
          </header>
          <ActivityView fixedAccountId={account.id} />
          <AccountSheet open={editing} onOpenChange={setEditing} account={account} />
        </>
      )}
    </div>
  )
}
