import { useMemo, useState } from 'react'
import { AccountPicker } from '@/components/AccountPicker'
import { useFeedback } from '@/components/feedback'
import { CategoryIcon } from '@/components/icons'
import { Sheet } from '@/components/Sheet'
import { Banner, Button, TextField } from '@/components/ui'
import { useAccounts, useActivity, useCreateTransaction } from '@/data/hooks'
import type { SubRow } from '@/lib/budgetBoard'
import { formatShortDate, todayISO } from '@/lib/dates'
import { centavosToInput, parseAmountToCentavos, sanitizeAmountInput } from '@/lib/money'
import { lastUsedAccountId } from '@/lib/quickadd'
import { paymentDate, wordsFor, type SubInstance } from '@/lib/subscriptions'

export interface MarkPaidTarget {
  row: SubRow
  /** The payment being made: this week's, or the month's. */
  inst: SubInstance
}

/**
 * Mark paid (ADR-0007): a small confirm sheet that logs one ordinary expense on the Subscription's Category.
 * The amount starts as what is still to pay and can be changed (a price swing, a part payment); the account starts
 * as the one you used last. Nothing is created automatically; this only runs when the owner taps the button.
 */
function Form({ target, onDone }: { target: MarkPaidTarget; onDone: () => void }) {
  const { toast, markSaved } = useFeedback()
  const accountsQ = useAccounts()
  const recentQ = useActivity({ limit: 100 })
  const createTx = useCreateTransaction()
  const accounts = useMemo(() => (accountsQ.data ?? []).filter((a) => !a.archived_at), [accountsQ.data])
  const defaultAccount = useMemo(() => lastUsedAccountId(recentQ.data ?? [], accounts), [recentQ.data, accounts])

  const { row, inst } = target
  const start = inst.toGo > 0 ? inst.toGo : inst.amount ?? 0
  const [amount, setAmount] = useState(centavosToInput(start))
  const [accountOverride, setAccountOverride] = useState<string | null>(null)
  const [date, setDate] = useState(paymentDate(inst.window, todayISO()))
  const [errors, setErrors] = useState<{ amount?: string; account?: string; form?: string }>({})
  const accountId = accountOverride ?? defaultAccount ?? ''
  const name = row.category?.name ?? 'Subscription'
  const giving = row.group === 'giving'
  // A Giving is Done, never Paid (ADR-0007).
  const w = wordsFor(row.group)

  async function save() {
    const cents = parseAmountToCentavos(amount)
    const next: typeof errors = {}
    if (cents === null) next.amount = 'Enter an amount greater than ₱0.00'
    if (!accountId) next.account = 'Choose an account'
    setErrors(next)
    if (Object.keys(next).length > 0 || cents === null) return
    try {
      const id = await createTx.mutateAsync({
        account_id: accountId, category_id: row.budget.category_id, kind: 'expense',
        amount_centavos: cents, occurred_on: date, note: null,
      })
      markSaved(id)
      toast(`${name} ${w.marked}`)
      onDone()
    } catch {
      setErrors({ form: 'Couldn’t save. Check your connection and try again.' })
    }
  }

  return (
    <form noValidate onSubmit={(e) => { e.preventDefault(); void save() }} className="space-y-4 overflow-y-auto p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
      <div className="flex items-center gap-3">
        <CategoryIcon name={row.category?.icon ?? 'receipt'} size={44} />
        <p className="font-display text-lg font-semibold text-ink">{name}</p>
      </div>
      <TextField
        label="Amount (₱)"
        inputMode="decimal"
        autoComplete="off"
        value={amount}
        error={errors.amount}
        helper={
          giving
            ? inst.status === 'partly' ? 'What is still to go. Change it if the amount was different.' : 'Change it if the amount was different.'
            : inst.status === 'partly' ? 'What is still to pay. Change it if you paid a different amount.' : 'Change it if the charge came to a different amount.'
        }
        onChange={(e) => setAmount(sanitizeAmountInput(e.target.value))}
      />
      <AccountPicker label="Account" accounts={accounts} value={accountId} error={errors.account} onChange={(id) => { setAccountOverride(id); setErrors((x) => ({ ...x, account: undefined })) }} />
      <TextField label="Date" type="date" value={date} helper={paymentDate(inst.window, todayISO()) === todayISO() ? undefined : `Starts at ${formatShortDate(paymentDate(inst.window, todayISO()))} so it counts for the right week. Change it if you need to.`} max="9999-12-31" onChange={(e) => e.target.value && setDate(e.target.value)} />
      {errors.form && <Banner>{errors.form}</Banner>}
      <Button type="submit" variant="primary" block loading={createTx.isPending}>{createTx.isPending ? 'Saving…' : w.mark}</Button>
    </form>
  )
}

export function MarkPaidSheet({ target, onOpenChange }: { target: MarkPaidTarget | null; onOpenChange: (open: boolean) => void }) {
  return (
    <Sheet open={target !== null} onOpenChange={onOpenChange} title={target?.row.group === 'giving' ? 'Mark done' : 'Mark paid'} description={target?.row.group === 'giving' ? 'Log this giving as done.' : 'Log the payment for this subscription.'}>
      {target && <Form key={`${target.row.budget.id}-${target.inst.window.from}`} target={target} onDone={() => onOpenChange(false)} />}
    </Sheet>
  )
}
