import { Calculator, Check, Plus } from 'lucide-react'
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useFeedback } from '@/components/feedback'
import { AccountPicker } from '@/components/AccountPicker'
import { CategoryIcon } from '@/components/icons'
import { Keypad } from '@/components/Keypad'
import { Money } from '@/components/Money'
import { ConfirmDialog, Sheet, useIsDesktop } from '@/components/Sheet'
import { Banner, Button, FieldError, Segmented, TextField } from '@/components/ui'
import {
  useAccounts, useActivity, useCategories, useCreateCategory, useCreateTransaction, useCreateTransfer,
  useDeleteTransaction, useDeleteTransfer, useUpdateTransaction,
} from '@/data/hooks'
import type { ActivityItem } from '@/data/types'
import { noticeForExpense } from '@/features/budget/notices'
import { displayExpression, evaluate, expressionToCentavos, hasOperator, pressCalcKey } from '@/lib/calc'
import { todayISO } from '@/lib/dates'
import { centavosToInput, formatMoney, parseAmountToCentavos, sanitizeAmountInput } from '@/lib/money'
import { readPref, writePref } from '@/lib/prefs'
import { lastUsedAccountId, rankCategories } from '@/lib/quickadd'

export type Mode = 'expense' | 'income' | 'transfer'

interface QuickAddApi {
  /** Opens the sheet on a new transaction; `mode` picks the tab (Expense when omitted). */
  openAdd: (mode?: Mode) => void
  openEdit: (item: ActivityItem) => void
}

const QuickAddContext = createContext<QuickAddApi | null>(null)

export function useQuickAdd(): QuickAddApi {
  const ctx = useContext(QuickAddContext)
  if (!ctx) throw new Error('useQuickAdd must be used inside <QuickAddProvider>')
  return ctx
}

export function QuickAddProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState<ActivityItem | null>(null)
  const [startMode, setStartMode] = useState<Mode>('expense')
  // A fresh key remounts the form so every open starts from clean defaults.
  const [session, setSession] = useState(0)

  const openAdd = useCallback((mode: Mode = 'expense') => {
    setEditing(null)
    setStartMode(mode)
    setSession((s) => s + 1)
    setOpen(true)
  }, [])
  const openEdit = useCallback((item: ActivityItem) => {
    setEditing(item)
    setSession((s) => s + 1)
    setOpen(true)
  }, [])

  const api = useMemo(() => ({ openAdd, openEdit }), [openAdd, openEdit])
  const title = editing
    ? editing.type === 'transfer' ? 'Transfer' : editing.kind === 'income' ? 'Edit income' : 'Edit expense'
    : 'New transaction'

  return (
    <QuickAddContext.Provider value={api}>
      {children}
      <Sheet open={open} onOpenChange={setOpen} title={title} size="full" description="Enter an amount, choose a category and account, then save.">
        <EntryForm key={session} editing={editing} startMode={startMode} onDone={() => setOpen(false)} />
      </Sheet>
    </QuickAddContext.Provider>
  )
}

function EntryForm({ editing, startMode, onDone }: { editing: ActivityItem | null; startMode: Mode; onDone: () => void }) {
  const isDesktop = useIsDesktop()
  const { toast, markSaved } = useFeedback()
  const accountsQ = useAccounts()
  const categoriesQ = useCategories()
  const recentQ = useActivity({ limit: 100 })

  const accounts = useMemo(() => (accountsQ.data ?? []).filter((a) => !a.archived_at || a.id === editingAccountId(editing)), [accountsQ.data, editing])
  const categories = categoriesQ.data ?? []
  const recent = recentQ.data ?? []

  const createCat = useCreateCategory()
  const createTx = useCreateTransaction()
  const updateTx = useUpdateTransaction()
  const createTr = useCreateTransfer()
  const deleteTx = useDeleteTransaction()
  const deleteTr = useDeleteTransfer()

  const initialMode: Mode = editing ? (editing.type === 'transfer' ? 'transfer' : editing.kind) : startMode
  const [mode, setMode] = useState<Mode>(initialMode)
  const [amount, setAmount] = useState(editing ? centavosToInput(editing.amount_centavos) : '')
  const [categoryId, setCategoryId] = useState<string | null>(editing?.type === 'transaction' ? editing.category_id : null)
  const [accountOverride, setAccountOverride] = useState<string | null>(
    editing ? (editing.type === 'transaction' ? editing.account_id : editing.from_account_id) : null,
  )
  const [toOverride, setToOverride] = useState<string | null>(editing?.type === 'transfer' ? editing.to_account_id : null)
  const [date, setDate] = useState(editing?.occurred_on ?? todayISO())
  const [note, setNote] = useState(editing?.note ?? '')
  const [showNote, setShowNote] = useState(Boolean(editing?.note))
  const [fee, setFee] = useState('')
  const [showAll, setShowAll] = useState(false)
  // Calculator pad on/off is remembered per device.
  const [calc, setCalc] = useState(() => readPref('calc') === '1')
  const [adding, setAdding] = useState(false)
  const [newName, setNewName] = useState('')
  const [newError, setNewError] = useState<string | null>(null)
  const [errors, setErrors] = useState<{ amount?: string; category?: string; account?: string; fee?: string; form?: string }>({})
  const [confirmDelete, setConfirmDelete] = useState(false)

  // Defaults come from history: last-used account, most-used categories.
  const defaultAccount = useMemo(() => lastUsedAccountId(recent, accounts), [recent, accounts])
  const accountId = accountOverride ?? defaultAccount ?? ''
  const toAccountId = toOverride ?? accounts.find((a) => a.id !== accountId)?.id ?? ''

  const kind = mode === 'transfer' ? 'expense' : mode
  const ranked = useMemo(() => rankCategories(categories, recent, kind), [categories, recent, kind])
  const shown = showAll ? ranked : ranked.slice(0, ranked.length > 8 ? 7 : 8)

  const isEditTransfer = editing?.type === 'transfer'
  const busy = createTx.isPending || updateTx.isPending || createTr.isPending || deleteTx.isPending || deleteTr.isPending
  const verb = mode === 'transfer' ? 'transfer' : mode

  function onKey(key: string) {
    setAmount((a) => pressCalcKey(a, key))
    setErrors((e) => ({ ...e, amount: undefined }))
  }

  function toggleCalc() {
    const next = !calc
    // Leaving the calculator folds a finished expression into its result.
    if (!next) setAmount((a) => pressCalcKey(a, '='))
    setCalc(next)
    writePref('calc', next ? '1' : '0')
  }

  // Live result under the amount while an expression is typed.
  const expr = hasOperator(amount)
  const exprValue = expr ? evaluate(amount) : null
  const exprHint = !expr
    ? null
    : exprValue === null ? 'Can’t calculate that yet'
    : exprValue <= 0 ? 'The result must be more than ₱0.00'
    : `= ${formatMoney(exprValue)}`

  async function addCategory() {
    const name = newName.trim()
    if (!name) return setNewError('Enter a name for this category')
    const clash = categories.find((c) => c.kind === kind && c.name.toLowerCase() === name.toLowerCase())
    if (clash) return setNewError(clash.archived_at ? `“${clash.name}” is archived. Restore it in Settings.` : `You already have “${clash.name}”.`)
    setNewError(null)
    try {
      const position = categories.reduce((m, c) => Math.max(m, c.position), 0) + 1
      const id = await createCat.mutateAsync({ name, kind, icon: 'tag', position })
      setCategoryId(id)
      setShowAll(true) // a brand-new category has no history, so it would rank below the fold
      setAdding(false)
      setNewName('')
      setErrors((x) => ({ ...x, category: undefined }))
      toast('Category added')
    } catch {
      setNewError('Couldn’t add the category. Check your connection and try again.')
    }
  }

  async function save() {
    const next: typeof errors = {}
    const cents = expressionToCentavos(amount)
    if (cents === null) next.amount = expr ? 'The calculation must come to more than ₱0.00' : 'Enter an amount greater than ₱0.00'
    if (!accountId) next.account = 'Choose an account'
    let feeCents = 0
    if (mode === 'transfer') {
      if (!toAccountId || toAccountId === accountId) next.account = 'Choose two different accounts'
      if (fee.trim() !== '') {
        const f = parseAmountToCentavos(fee)
        if (f === null) next.fee = 'Enter a fee greater than ₱0.00, or leave it empty'
        else feeCents = f
      }
    } else if (!categoryId) next.category = 'Choose a category'
    setErrors(next)
    if (Object.keys(next).length > 0 || cents === null) return

    const cleanNote = note.trim() === '' ? null : note.trim()
    try {
      let savedId: string
      if (mode === 'transfer') {
        savedId = await createTr.mutateAsync({
          from_account_id: accountId, to_account_id: toAccountId, amount_centavos: cents,
          occurred_on: date, note: cleanNote, fee_centavos: feeCents,
        })
        toast('Transfer saved')
      } else if (editing && editing.type === 'transaction') {
        await updateTx.mutateAsync({
          id: editing.id,
          patch: { account_id: accountId, category_id: categoryId!, amount_centavos: cents, occurred_on: date, note: cleanNote },
        })
        savedId = editing.id
        toast('Changes saved')
      } else {
        savedId = await createTx.mutateAsync({
          account_id: accountId, category_id: categoryId!, kind: mode, amount_centavos: cents,
          occurred_on: date, note: cleanNote,
        })
        toast(mode === 'income' ? 'Income saved' : 'Expense saved')
      }
      markSaved(savedId)
      onDone()
      // A Budget notice (80% / over) is a courtesy after the save; it never blocks or fails it (ADR-0006).
      if (mode === 'expense' && categoryId) {
        noticeForExpense({ categoryId, occurredOn: date, categories })
          .then((message) => { if (message) toast(message) })
          .catch(() => {})
      }
    } catch {
      setErrors({ form: 'Couldn’t save. Check your connection and try again.' })
    }
  }

  async function remove() {
    if (!editing) return
    try {
      if (editing.type === 'transfer') await deleteTr.mutateAsync(editing.id)
      else await deleteTx.mutateAsync(editing.id)
      toast(editing.type === 'transfer' ? 'Transfer deleted' : 'Transaction deleted')
      setConfirmDelete(false)
      onDone()
    } catch {
      setConfirmDelete(false)
      setErrors({ form: 'Couldn’t delete. Check your connection and try again.' })
    }
  }

  if (accountsQ.isSuccess && accounts.length === 0) {
    return (
      <div className="p-4">
        <p className="font-display text-lg font-semibold text-ink">Add an account first.</p>
        <p className="mt-1 text-sm font-bold text-ink-2">Transactions belong to an account such as Cash, GCash or a bank account.</p>
        <Link to="/accounts" onClick={onDone} className="btn btn-primary mt-4">
          Go to accounts
        </Link>
      </div>
    )
  }

  // Transfers are not editable in v0.1: show what it was, allow delete.
  if (isEditTransfer && editing?.type === 'transfer') {
    const from = accounts.find((a) => a.id === editing.from_account_id)?.name ?? 'Account'
    const to = accounts.find((a) => a.id === editing.to_account_id)?.name ?? 'Account'
    return (
      <div className="flex flex-1 flex-col gap-4 p-4">
        <div>
          <p className="text-sm font-bold text-ink-2">{from} to {to}</p>
          <Money centavos={editing.amount_centavos} kind="transfer" size="xl" />
          <p className="mt-1 text-sm font-bold text-ink-2">{editing.occurred_on}{editing.note ? ` · ${editing.note}` : ''}</p>
        </div>
        {errors.form && <Banner>{errors.form}</Banner>}
        <Button variant="destructive" onClick={() => setConfirmDelete(true)}>Delete transfer</Button>
        <ConfirmDialog
          open={confirmDelete} onOpenChange={setConfirmDelete} loading={busy}
          title="Delete this transfer?" body={`This changes the balance of ${from} and ${to}. A fee recorded with it is deleted too.`}
          confirmLabel="Delete" onConfirm={remove}
        />
      </div>
    )
  }

  return (
    <form
      noValidate
      onSubmit={(e) => { e.preventDefault(); void save() }}
      className="flex min-h-0 flex-1 flex-col"
    >
      <div className="flex-1 space-y-4 overflow-y-auto px-4 pb-4 pt-3">
        {!editing && (
          <Segmented
            label="Type"
            value={mode}
            options={[
              { value: 'expense', label: 'Expense' },
              { value: 'income', label: 'Income' },
              { value: 'transfer', label: 'Transfer' },
            ]}
            onChange={(m) => { setMode(m); setCategoryId(null); setErrors({}); setAdding(false); setNewError(null) }}
          />
        )}

        <div>
          <label htmlFor="qa-amount" className="mb-1.5 block text-sm font-bold text-ink">Amount</label>
          <div className={`amount-field ${errors.amount ? 'is-invalid' : ''}`}>
            <span className="money text-[32px] font-bold leading-[48px] text-ink-2" aria-hidden="true">{'₱'}</span>
            <input
              id="qa-amount"
              inputMode={isDesktop ? 'decimal' : 'none'}
              autoComplete="off"
              autoFocus={isDesktop}
              value={displayExpression(amount)}
              placeholder="0.00"
              aria-invalid={errors.amount ? true : undefined}
              aria-describedby={errors.amount ? 'qa-amount-err' : undefined}
              onChange={(e) => { setAmount(sanitizeAmountInput(e.target.value)); setErrors((x) => ({ ...x, amount: undefined })) }}
              className={`money min-w-0 flex-1 bg-transparent text-right font-extrabold leading-[48px] text-ink outline-none placeholder:font-bold placeholder:text-ink-3 ${
                amount.length > 14 ? 'text-[22px]' : amount.length > 9 ? 'text-[28px]' : 'text-[40px]'
              }`}
            />
          </div>
          {errors.amount && <FieldError id="qa-amount-err">{errors.amount}</FieldError>}
          {!isDesktop && (
            <div className="mt-1 flex min-h-11 items-center justify-between gap-2">
              <p aria-live="polite" className={`min-w-0 truncate px-1 text-sm font-bold ${exprValue !== null && exprValue > 0 ? 'text-ink' : 'text-ink-2'}`}>
                {exprHint}
              </p>
              <button
                type="button"
                aria-pressed={calc}
                onClick={toggleCalc}
                className={`flex min-h-11 shrink-0 items-center gap-1.5 rounded-full px-3 text-sm font-bold ${calc ? 'bg-avo-tint text-avo' : 'text-ink-2'}`}
              >
                <Calculator size={18} strokeWidth={2} aria-hidden="true" /> Calculator
              </button>
            </div>
          )}
        </div>

        {mode !== 'transfer' ? (
          <fieldset>
            <legend className="mb-2 text-sm font-bold text-ink">{mode === 'income' ? 'Income category' : 'Category'}</legend>
            <div className="grid grid-cols-4 gap-2">
              {shown.map((c) => {
                const selected = c.id === categoryId
                return (
                  <button
                    key={c.id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => { setCategoryId(c.id); setErrors((x) => ({ ...x, category: undefined })) }}
                    className="tile relative flex min-h-16 flex-col items-center justify-center gap-1 px-1 text-center text-xs font-bold"
                  >
                    <CategoryIcon name={c.icon} size={24} />
                    <span className="w-full truncate" title={c.name}>{c.name}</span>
                    {selected && (
                      <span className="absolute right-1.5 top-1.5 flex size-4 items-center justify-center rounded-full bg-avo text-on-avo">
                        <Check size={10} strokeWidth={3} aria-hidden="true" />
                      </span>
                    )}
                  </button>
                )
              })}
              {!showAll && ranked.length > 8 && (
                <button
                  type="button"
                  onClick={() => setShowAll(true)}
                  className="tile flex min-h-16 flex-col items-center justify-center gap-1 text-xs font-bold"
                >
                  <Plus size={24} strokeWidth={2} aria-hidden="true" />
                  All
                </button>
              )}
              <button
                type="button"
                aria-expanded={adding}
                onClick={() => { setAdding((v) => !v); setNewError(null) }}
                className="tile flex min-h-16 flex-col items-center justify-center gap-1 border-dashed border-edge text-xs font-bold"
              >
                <Plus size={24} strokeWidth={2} aria-hidden="true" />
                New
              </button>
            </div>
            {adding && (
              <div className="mt-3 flex items-start gap-2">
                <TextField
                  label="New category name"
                  className="min-w-0 flex-1"
                  value={newName}
                  maxLength={40}
                  autoComplete="off"
                  autoFocus
                  error={newError}
                  onChange={(e) => { setNewName(e.target.value); setNewError(null) }}
                  onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void addCategory() } }}
                />
                <Button type="button" variant="primary" className="mt-[26px]" loading={createCat.isPending} onClick={() => void addCategory()}>
                  Add
                </Button>
              </div>
            )}
            {errors.category && <FieldError>{errors.category}</FieldError>}
          </fieldset>
        ) : (
          <div className="space-y-3">
            <AccountPicker
              label="From" accounts={accounts} value={accountId} error={errors.account}
              onChange={(id) => { setAccountOverride(id); setErrors((x) => ({ ...x, account: undefined })) }}
              disabledId={toAccountId} disabledHint="Selected as To"
            />
            <AccountPicker
              label="To" accounts={accounts} value={toAccountId}
              onChange={(id) => { setToOverride(id); setErrors((x) => ({ ...x, account: undefined })) }}
              disabledId={accountId} disabledHint="Selected as From"
            />
            <TextField
              label="Transfer fee (optional)" inputMode="decimal" autoComplete="off" value={fee} error={errors.fee}
              helper="Recorded as an expense in Fees & Charges."
              onChange={(e) => { setFee(sanitizeAmountInput(e.target.value)); setErrors((x) => ({ ...x, fee: undefined })) }}
            />
          </div>
        )}

        {mode !== 'transfer' && (
          <AccountPicker
            label="Account" accounts={accounts} value={accountId} error={errors.account}
            onChange={(id) => { setAccountOverride(id); setErrors((x) => ({ ...x, account: undefined })) }}
          />
        )}

        <div className="flex flex-wrap items-center gap-2">
          <label className="flex min-h-11 items-center rounded-full bg-raised px-3 text-sm text-ink shadow-[var(--soft)]">
            <input
              type="date"
              aria-label="Date"
              value={date}
              max="9999-12-31"
              onChange={(e) => e.target.value && setDate(e.target.value)}
              className="bg-transparent py-2 text-sm font-bold text-ink outline-none"
            />
          </label>
          {!showNote && (
            <button type="button" onClick={() => setShowNote(true)} className="flex min-h-11 items-center gap-1 rounded-full px-3 text-sm font-bold text-avo hover:underline">
              <Plus size={16} strokeWidth={2} aria-hidden="true" /> Note
            </button>
          )}
        </div>
        {showNote && (
          <TextField label="Note" value={note} maxLength={200} autoComplete="off" onChange={(e) => setNote(e.target.value)} />
        )}
        {errors.form && <Banner>{errors.form}</Banner>}
      </div>

      <div className="shrink-0 space-y-3 bg-surface px-4 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-3 shadow-[0_-6px_14px_rgba(70,95,40,0.08)]">
        {!isDesktop && <Keypad onKey={onKey} calc={calc} />}
        <Button type="submit" variant="primary" block loading={busy}>
          {busy ? 'Saving…' : editing ? 'Save changes' : `Save ${verb}`}
        </Button>
        {editing && (
          <Button type="button" variant="destructive" block onClick={() => setConfirmDelete(true)}>
            Delete transaction
          </Button>
        )}
      </div>

      <ConfirmDialog
        open={confirmDelete} onOpenChange={setConfirmDelete} loading={busy}
        title="Delete this transaction?"
        body={`This changes the balance of ${accounts.find((a) => a.id === accountId)?.name ?? 'the account'}.`}
        confirmLabel="Delete" onConfirm={remove}
      />
    </form>
  )
}

function editingAccountId(editing: ActivityItem | null): string | null {
  if (!editing) return null
  return editing.type === 'transaction' ? editing.account_id : editing.from_account_id
}
