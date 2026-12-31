import { Link } from 'react-router-dom'
import type { AccountWithBalance } from '@/data/types'
import { ACCOUNT_TYPE_LABEL } from '@/data/types'
import { AccountAvatar } from './icons'
import { Money } from './Money'

export function sumBalances(accounts: AccountWithBalance[]): number {
  return accounts.reduce((sum, a) => sum + a.balance_centavos, 0)
}

/** Card layout for the Accounts screen's grid view: logo, name, type, balance. Same total as the list. */
export function AccountsGrid({ accounts }: { accounts: AccountWithBalance[] }) {
  const total = sumBalances(accounts)
  return (
    <div>
      <ul className="grid grid-cols-2 gap-3">
        {accounts.map((a) => (
          <li key={a.id} className="min-w-0">
            <Link
              to={`/accounts/${a.id}`}
              className="flex h-full min-h-32 flex-col justify-between gap-3 rounded-md bg-raised p-3 shadow-[var(--soft)] hover:bg-sunken active:translate-y-px"
            >
              <span className="flex items-center gap-2.5">
                <AccountAvatar name={a.name} type={a.type} institution={a.institution} size={40} />
                <span className="min-w-0 text-xs font-bold text-ink-2">{ACCOUNT_TYPE_LABEL[a.type]}</span>
              </span>
              <span className="min-w-0">
                <span className="block truncate text-[15px] font-bold text-ink">{a.name}</span>
                <Money centavos={a.balance_centavos} size="md" />
              </span>
            </Link>
          </li>
        ))}
      </ul>
      <div className="total-rule mt-3 flex items-center justify-between px-1 py-3">
        <span className="font-display text-base font-semibold text-ink">Total</span>
        <Money centavos={total} size="lg" />
      </div>
    </div>
  )
}

/**
 * Statement layout: one row per Account, ending in a total
 * with the accounting double rule. The total includes every account listed.
 */
export function AccountsStatement({ accounts, linkRows = true }: { accounts: AccountWithBalance[]; linkRows?: boolean }) {
  const total = sumBalances(accounts)
  return (
    <div>
      <ul className="space-y-2">
        {accounts.map((a) => {
          const body = (
            <>
              <span className="flex min-w-0 items-center gap-3">
                <AccountAvatar name={a.name} type={a.type} institution={a.institution} size={40} />
                <span className="min-w-0">
                  <span className="block truncate text-[15px] font-bold text-ink">{a.name}</span>
                  <span className="block text-xs font-bold text-ink-2">{ACCOUNT_TYPE_LABEL[a.type]}</span>
                </span>
              </span>
              <Money centavos={a.balance_centavos} size="md" />
            </>
          )
          const cls = 'tx-row flex min-h-14 items-center justify-between gap-3 px-3 py-2'
          return (
            <li key={a.id}>
              {linkRows ? (
                <Link to={`/accounts/${a.id}`} className={cls}>{body}</Link>
              ) : (
                <div className={cls}>{body}</div>
              )}
            </li>
          )
        })}
      </ul>
      <div className="total-rule mt-3 flex items-center justify-between px-1 py-3">
        <span className="font-display text-base font-semibold text-ink">Total</span>
        <Money centavos={total} size="lg" />
      </div>
    </div>
  )
}
