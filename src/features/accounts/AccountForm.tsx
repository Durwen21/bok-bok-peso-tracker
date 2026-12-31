import { useState } from 'react'
import { useFeedback } from '@/components/feedback'
import { Sheet } from '@/components/Sheet'
import { Banner, Button, SelectField, TextField } from '@/components/ui'
import { useCreateAccount, useUpdateAccount } from '@/data/hooks'
import { ACCOUNT_TYPE_LABEL, type AccountType, type AccountWithBalance } from '@/data/types'
import { centavosToInput, parseAmountToCentavos, sanitizeAmountInput } from '@/lib/money'
import { LogoPicker } from './LogoPicker'

const TYPES = Object.keys(ACCOUNT_TYPE_LABEL) as AccountType[]

function Form({ account, onDone }: { account: AccountWithBalance | null; onDone: () => void }) {
  const { toast } = useFeedback()
  const create = useCreateAccount()
  const update = useUpdateAccount()
  const [name, setName] = useState(account?.name ?? '')
  const [type, setType] = useState<AccountType>(account?.type ?? 'cash')
  const [opening, setOpening] = useState(account ? centavosToInput(account.opening_balance_centavos) : '')
  const [institution, setInstitution] = useState<string | null>(account?.institution ?? null)
  const [negative, setNegative] = useState((account?.opening_balance_centavos ?? 0) < 0)
  const [errors, setErrors] = useState<{ name?: string; opening?: string; form?: string }>({})
  const busy = create.isPending || update.isPending

  async function save() {
    const next: typeof errors = {}
    if (!name.trim()) next.name = 'Enter a name for this account'
    // Empty opening balance means zero; a typed 0 is fine too.
    let cents = 0
    if (opening.trim() !== '' && opening !== '0' && opening !== '0.') {
      const parsed = parseAmountToCentavos(opening)
      if (parsed === null) next.opening = 'Enter an amount, or leave it empty for zero'
      else cents = negative ? -parsed : parsed
    }
    setErrors(next)
    if (Object.keys(next).length) return
    try {
      if (account) {
        await update.mutateAsync({
          id: account.id,
          patch: {
            name: name.trim(), type, opening_balance_centavos: cents,
            ...(institution !== (account.institution ?? null) ? { institution } : {}),
          },
        })
        toast('Account saved')
      } else {
        await create.mutateAsync({ name: name.trim(), type, opening_balance_centavos: cents, ...(institution ? { institution } : {}) })
        toast('Account added')
      }
      onDone()
    } catch {
      setErrors({ form: 'Couldn’t save. Check your connection and try again.' })
    }
  }

  async function toggleArchive() {
    if (!account) return
    try {
      await update.mutateAsync({ id: account.id, patch: { archived_at: account.archived_at ? null : new Date().toISOString() } })
      toast(account.archived_at ? 'Account restored' : 'Account archived')
      onDone()
    } catch {
      setErrors({ form: 'Couldn’t update the account. Try again.' })
    }
  }

  return (
    <form noValidate onSubmit={(e) => { e.preventDefault(); void save() }} className="space-y-4 overflow-y-auto p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
      <TextField label="Name" value={name} maxLength={60} autoComplete="off" error={errors.name} onChange={(e) => setName(e.target.value)} />
      <SelectField label="Type" value={type} onChange={(e) => setType(e.target.value as AccountType)}>
        {TYPES.map((t) => <option key={t} value={t}>{ACCOUNT_TYPE_LABEL[t]}</option>)}
      </SelectField>
      <LogoPicker name={name} type={type} value={institution} onChange={setInstitution} />
      <div>
        <TextField
          label="Opening balance (₱)"
          inputMode="decimal"
          autoComplete="off"
          placeholder="0.00"
          value={opening}
          error={errors.opening}
          helper={type === 'credit_card' ? 'A credit card can go negative. If you already owe money, tick the box below.' : 'The balance when you start tracking this account.'}
          onChange={(e) => setOpening(sanitizeAmountInput(e.target.value))}
        />
        <label className="mt-2 flex min-h-11 items-center gap-3 text-sm font-bold text-ink">
          <input type="checkbox" checked={negative} onChange={(e) => setNegative(e.target.checked)} className="size-5 accent-[var(--avo)]" />
          {type === 'credit_card' ? 'I owe this amount (negative balance)' : 'Opening balance is negative'}
        </label>
      </div>
      {errors.form && <Banner>{errors.form}</Banner>}
      <Button type="submit" variant="primary" block loading={busy}>{busy ? 'Saving…' : account ? 'Save changes' : 'Add account'}</Button>
      {account && (
        <Button type="button" variant="secondary" block onClick={() => void toggleArchive()} disabled={busy}>
          {account.archived_at ? 'Restore account' : 'Archive account'}
        </Button>
      )}
    </form>
  )
}

export function AccountSheet({ open, onOpenChange, account }: { open: boolean; onOpenChange: (o: boolean) => void; account: AccountWithBalance | null }) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange} title={account ? 'Edit account' : 'New account'} description="Name, type and opening balance of an account.">
      <Form key={account?.id ?? 'new'} account={account} onDone={() => onOpenChange(false)} />
    </Sheet>
  )
}
