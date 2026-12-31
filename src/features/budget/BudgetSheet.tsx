import { useState } from 'react'
import { useFeedback } from '@/components/feedback'
import { ConfirmDialog, Sheet } from '@/components/Sheet'
import { Banner, Button, SelectField, Segmented, TextField } from '@/components/ui'
import {
  useCategories, useCreateBudget, useCreateSubscription, useDeleteBudget, useSetBudgetAmount, useUpdateBudget, useUpdateCategory,
} from '@/data/hooks'
import type { Category } from '@/data/types'
import {
  CADENCE_LABEL, effectiveDateForEdit, latestAmount, monthlyEquivalent,
  type Budget, type BudgetType, type Cadence, type DateSpan, type SubGroup,
} from '@/lib/budget'
import { todayISO, weekdayName } from '@/lib/dates'
import { centavosToInput, formatMoney, parseAmountToCentavos, sanitizeAmountInput } from '@/lib/money'
import { defaultSubscriptionIcon } from '@/lib/services'
import { LogoPicker } from './LogoPicker'

const PER: Record<Cadence, string> = { daily: 'a day', weekly: 'a week', monthly: 'a month' }
const SPENDING_CADENCES: Cadence[] = ['daily', 'weekly', 'monthly']
const SUBSCRIPTION_CADENCES: Cadence[] = ['weekly', 'monthly']

function ordinal(n: number): string {
  const v = n % 100
  if (v >= 11 && v <= 13) return `${n}th`
  return `${n}${({ 1: 'st', 2: 'nd', 3: 'rd' } as Record<number, string>)[n % 10] ?? 'th'}`
}

export interface BudgetSheetTarget {
  /** Editing an existing Budget; null adds one. */
  budget: Budget | null
  /** Adding: which Type to start on (the Subscriptions page opens this on 'subscription'). */
  type?: BudgetType
  /** Adding a Spending limit: a Category and cadence to start from (a suggested row). */
  categoryId?: string
  cadence?: Cadence
}

function Form({
  target, period, budgetedIds, onDone,
}: {
  target: BudgetSheetTarget
  period: DateSpan
  /** Categories that already have a Budget this Period (one Budget per Category). */
  budgetedIds: Set<string>
  onDone: () => void
}) {
  const { toast } = useFeedback()
  const categoriesQ = useCategories()
  const create = useCreateBudget()
  const createSub = useCreateSubscription()
  const update = useUpdateBudget()
  const updateCategory = useUpdateCategory()
  const setAmount = useSetBudgetAmount()
  const remove = useDeleteBudget()
  const editing = target.budget
  const categories = categoriesQ.data ?? []

  const [type, setType] = useState<BudgetType>(editing?.type ?? target.type ?? 'spending')
  const isSub = type === 'subscription'
  const [cadence, setCadence] = useState<Cadence>(editing?.cadence ?? target.cadence ?? (isSub ? 'monthly' : 'daily'))
  const current = editing ? latestAmount(editing.amounts) : null
  const [amount, setAmountText] = useState(current === null ? '' : centavosToInput(current))
  const [confirmStop, setConfirmStop] = useState(false)
  const [errors, setErrors] = useState<{ category?: string; name?: string; amount?: string; form?: string }>({})

  // Spending limit
  const [categoryId, setCategoryId] = useState(editing?.category_id ?? target.categoryId ?? '')
  const [rollover, setRollover] = useState(editing?.rollover ?? false)
  // Subscription
  const editingCategory = editing ? categories.find((c) => c.id === editing.category_id) : undefined
  const [name, setName] = useState('')
  const [group, setGroup] = useState<SubGroup>(editing?.group ?? 'subscription')
  const [dueDay, setDueDay] = useState(editing?.due_day ? String(editing.due_day) : '')
  const [iconChoice, setIconChoice] = useState<string | null>(null)

  const busy = create.isPending || createSub.isPending || update.isPending || setAmount.isPending || remove.isPending || updateCategory.isPending

  const choices: Category[] = categories.filter(
    (c) => c.kind === 'expense' && !c.archived_at && (!budgetedIds.has(c.id) || c.id === editing?.category_id),
  )
  const categoryName = editingCategory?.name ?? categories.find((c) => c.id === categoryId)?.name
  const displayName = editing ? (editingCategory?.name ?? '') : name
  const cents = parseAmountToCentavos(amount)
  const due = dueDay === '' ? null : Number(dueDay)
  const cadences = isSub ? SUBSCRIPTION_CADENCES : SPENDING_CADENCES
  const preview = cents === null
    ? null
    : monthlyEquivalent({ type, cadence, due_day: isSub ? due : null, amounts: [{ effective_on: period.from, amount_centavos: cents }] }, period)
  // The unit changes when the Type or the cadence does, so the old amounts no longer mean anything.
  const startsOver = editing !== null && (type !== editing.type || cadence !== editing.cadence)

  function switchType(next: BudgetType) {
    setType(next)
    if (next === 'subscription' && cadence === 'daily') setCadence('monthly')
    setErrors({})
  }

  async function save() {
    const next: typeof errors = {}
    const typed = name.trim()
    const existing = !editing && isSub
      ? categories.find((c) => c.kind === 'expense' && c.name.toLowerCase() === typed.toLowerCase())
      : undefined
    if (isSub && !editing) {
      if (!typed) next.name = 'Enter a name, for example Netflix'
      else if (existing?.archived_at) next.name = `“${existing.name}” is archived. Restore it in Settings.`
      else if (existing && budgetedIds.has(existing.id)) next.name = `“${existing.name}” already has a budget this month`
    } else if (!categoryId && !editing) {
      next.category = 'Choose a category'
    }
    if (cents === null) next.amount = 'Enter an amount greater than ₱0.00'
    setErrors(next)
    if (Object.keys(next).length > 0 || cents === null) return

    const effectiveOn = effectiveDateForEdit(period, todayISO())
    const icon = iconChoice ?? defaultSubscriptionIcon(isSub ? displayName : '', group)
    try {
      if (!editing) {
        if (isSub) {
          await createSub.mutateAsync({
            period: period.from, name: typed, icon, group, cadence, due_day: due, amount_centavos: cents, categories,
          })
          toast('Subscription added')
        } else {
          await create.mutateAsync({
            category_id: categoryId, period: period.from, cadence, type: 'spending', rollover: cadence === 'monthly' && rollover,
            amount_centavos: cents, effective_on: period.from,
          })
          toast('Budget added')
        }
      } else if (startsOver) {
        await remove.mutateAsync(editing.id)
        await create.mutateAsync({
          category_id: editing.category_id, period: period.from, cadence, type,
          group: isSub ? group : null, due_day: isSub ? due : null,
          rollover: !isSub && cadence === 'monthly' && rollover, amount_centavos: cents, effective_on: period.from,
        })
        if (isSub && iconChoice) await updateCategory.mutateAsync({ id: editing.category_id, patch: { icon: iconChoice } })
        toast('Budget changed')
      } else {
        if (!isSub && cadence === 'monthly' && rollover !== editing.rollover) {
          await update.mutateAsync({ id: editing.id, patch: { rollover } })
        }
        if (isSub) {
          const patch: { sub_group?: SubGroup; due_day?: number | null } = {}
          if (group !== editing.group) patch.sub_group = group
          if (due !== editing.due_day) patch.due_day = due
          if (Object.keys(patch).length > 0) await update.mutateAsync({ id: editing.id, patch })
          if (iconChoice) await updateCategory.mutateAsync({ id: editing.category_id, patch: { icon: iconChoice } })
        }
        if (cents !== current) {
          // Applies from today; earlier days keep their amount (ADR-0006). A suggested row gets its first amount from day 1.
          await setAmount.mutateAsync({
            budgetId: editing.id,
            effectiveOn: editing.amounts.length === 0 ? period.from : effectiveOn,
            centavos: cents,
          })
        }
        toast(isSub ? 'Subscription saved' : 'Budget saved')
      }
      onDone()
    } catch {
      setErrors({ form: 'Couldn’t save. Check your connection and try again.' })
    }
  }

  async function stop() {
    if (!editing) return
    try {
      await remove.mutateAsync(editing.id)
      toast(isSub ? 'Subscription removed' : 'Budget removed')
      setConfirmStop(false)
      onDone()
    } catch {
      setConfirmStop(false)
      setErrors({ form: 'Couldn’t remove it. Try again.' })
    }
  }

  const label = isSub ? 'subscription' : 'budget'

  return (
    <form noValidate onSubmit={(e) => { e.preventDefault(); void save() }} className="space-y-4 overflow-y-auto p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
      <Segmented
        label="Type"
        value={type}
        onChange={switchType}
        options={[{ value: 'spending', label: 'Spending limit' }, { value: 'subscription', label: 'Subscription' }]}
      />
      <p className="-mt-2 text-xs font-bold text-ink-2">
        {isSub
          ? group === 'giving'
            ? 'Required and permanent, like giving. It is set aside from your plan and marked Done, not used up.'
            : 'Required and permanent, like Netflix. It is set aside from your plan and marked Paid, not used up.'
          : 'Used up as you spend, like Food. It shows what is left.'}
      </p>

      {isSub ? (
        editing ? (
          <p className="font-display text-lg font-semibold text-ink">{categoryName ?? 'Subscription'}</p>
        ) : (
          <TextField
            label="Name"
            value={name}
            maxLength={40}
            autoComplete="off"
            placeholder="Claude, Netflix, Charity…"
            error={errors.name}
            helper="Creates a category with this name. What you log under it keeps its status up to date."
            onChange={(e) => setName(e.target.value)}
          />
        )
      ) : editing ? (
        <p className="font-display text-lg font-semibold text-ink">{categoryName ?? 'Category'}</p>
      ) : (
        <SelectField label="Category" value={categoryId} error={errors.category} onChange={(e) => setCategoryId(e.target.value)}>
          <option value="">Choose a category</option>
          {choices.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </SelectField>
      )}

      {isSub && (
        <>
          <LogoPicker name={displayName} group={group} value={iconChoice} onChange={setIconChoice} />
          <Segmented
            label="Group"
            value={group}
            onChange={setGroup}
            options={[{ value: 'subscription', label: 'Subscription' }, { value: 'giving', label: 'Giving' }]}
          />
        </>
      )}

      <div>
        <p className="mb-1.5 text-sm font-bold text-ink">Renews</p>
        <Segmented
          label="How often this renews"
          value={cadence}
          onChange={setCadence}
          options={cadences.map((c) => ({ value: c, label: CADENCE_LABEL[c] }))}
        />
        {startsOver && (
          <p className="mt-1.5 text-xs font-bold text-ink-2">Changing the type or how often it renews starts this {label} over with the amount below.</p>
        )}
      </div>

      <TextField
        label={`Amount ${PER[cadence]} (₱)`}
        inputMode="decimal"
        autoComplete="off"
        placeholder="0.00"
        value={amount}
        error={errors.amount}
        helper={
          editing && editing.amounts.length > 0 && !startsOver
            ? 'A new amount applies from today. Earlier days keep theirs.'
            : isSub ? 'What you pay each time, in pesos.'
            : cadence === 'daily' ? 'Spending is counted day by day.' : cadence === 'weekly' ? 'Spending is counted Monday to Sunday.' : 'Spending is counted over the whole month.'
        }
        onChange={(e) => setAmountText(sanitizeAmountInput(e.target.value))}
      />

      {isSub && (
        <SelectField label="Due day (optional)" value={dueDay} onChange={(e) => setDueDay(e.target.value)}>
          <option value="">No due day</option>
          {cadence === 'monthly'
            ? Array.from({ length: 31 }, (_, i) => i + 1).map((d) => <option key={d} value={d}>{ordinal(d)} of the month</option>)
            : Array.from({ length: 7 }, (_, i) => i + 1).map((d) => <option key={d} value={d}>Every {weekdayName(d)}</option>)}
        </SelectField>
      )}

      {!isSub && cadence === 'monthly' && (
        <label className="flex min-h-11 items-center gap-3 text-sm font-bold text-ink">
          <input type="checkbox" checked={rollover} onChange={(e) => setRollover(e.target.checked)} className="size-5 accent-[var(--avo)]" />
          Carry what is left (or over) into next month
        </label>
      )}

      {preview && cadence !== 'monthly' && (
        <p className="rounded-md bg-sunken px-3 py-2 text-sm font-bold text-ink-2">
          Counts as {formatMoney(preview.centavos)} of this month’s plan <span className="text-ink-3">({preview.working})</span>
        </p>
      )}

      {errors.form && <Banner>{errors.form}</Banner>}
      <Button type="submit" variant="primary" block loading={busy}>{busy ? 'Saving…' : editing ? 'Save changes' : isSub ? 'Add subscription' : 'Add budget'}</Button>
      {editing && (
        <Button type="button" variant="destructive" block disabled={busy} onClick={() => setConfirmStop(true)}>
          {isSub ? 'Remove' : 'Stop budgeting'} {categoryName ?? 'this'}
        </Button>
      )}
      <ConfirmDialog
        open={confirmStop}
        onOpenChange={setConfirmStop}
        title={isSub ? 'Remove this subscription?' : 'Stop budgeting this category?'}
        body={isSub ? 'Your payments stay as they are. Only this month’s subscription is removed.' : 'Your spending stays as it is. Only this month’s budget is removed.'}
        confirmLabel={isSub ? 'Remove subscription' : 'Remove budget'}
        loading={busy}
        onConfirm={() => void stop()}
      />
    </form>
  )
}

export function BudgetSheet({
  open, onOpenChange, target, period, budgetedIds,
}: {
  open: boolean
  onOpenChange: (o: boolean) => void
  target: BudgetSheetTarget | null
  period: DateSpan
  budgetedIds: Set<string>
}) {
  const title = target?.budget
    ? target.budget.type === 'subscription' ? 'Edit subscription' : 'Edit budget'
    : target?.type === 'subscription' ? 'New subscription' : 'New budget'
  return (
    <Sheet open={open && target !== null} onOpenChange={onOpenChange} title={title} description="Choose the type, how often it renews and how much it is.">
      {target && (
        <Form
          key={target.budget?.id ?? `new-${target.type ?? ''}-${target.categoryId ?? ''}-${target.cadence ?? ''}`}
          target={target}
          period={period}
          budgetedIds={budgetedIds}
          onDone={() => onOpenChange(false)}
        />
      )}
    </Sheet>
  )
}
