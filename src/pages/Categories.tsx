import { ChevronLeft, Plus } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useFeedback } from '@/components/feedback'
import { CategoryIcon, PICKABLE_ICONS } from '@/components/icons'
import { Sheet } from '@/components/Sheet'
import { Banner, Button, PageTitle, Segmented, SelectField, Skeleton, TextField } from '@/components/ui'
import { useCategories, useCategoryTransactionCount, useCreateCategory, useDeleteCategory, useUpdateCategory } from '@/data/hooks'
import type { Category, CategoryKind } from '@/data/types'

function CategoryForm({ category, nextPosition, onDone }: { category: Category | null; nextPosition: number; onDone: () => void }) {
  const { toast } = useFeedback()
  const create = useCreateCategory()
  const update = useUpdateCategory()
  const [name, setName] = useState(category?.name ?? '')
  const [kind, setKind] = useState<CategoryKind>(category?.kind ?? 'expense')
  const [icon, setIcon] = useState(category?.icon ?? 'tag')
  const [error, setError] = useState<{ name?: string; form?: string }>({})
  const busy = create.isPending || update.isPending

  async function save() {
    if (!name.trim()) return setError({ name: 'Enter a name for this category' })
    setError({})
    try {
      if (category) {
        await update.mutateAsync({ id: category.id, patch: { name: name.trim(), icon } })
        toast('Category saved')
      } else {
        await create.mutateAsync({ name: name.trim(), kind, icon, position: nextPosition })
        toast('Category added')
      }
      onDone()
    } catch {
      setError({ form: 'Couldn’t save. Check your connection and try again.' })
    }
  }

  async function toggleArchive() {
    if (!category) return
    try {
      await update.mutateAsync({ id: category.id, patch: { archived_at: category.archived_at ? null : new Date().toISOString() } })
      toast(category.archived_at ? 'Category restored' : 'Category archived')
      onDone()
    } catch {
      setError({ form: 'Couldn’t update the category. Try again.' })
    }
  }

  // Delete (ADR-0007): Categories the app itself uses (Fees & Charges, Other income) have a slug and stay.
  const [deleting, setDeleting] = useState(false)
  const [moveTo, setMoveTo] = useState('')
  const all = useCategories().data ?? []
  const remove = useDeleteCategory()
  const usage = useCategoryTransactionCount(deleting && category ? category.id : null)
  const used = usage.data ?? 0
  const targets = all.filter((c) => category && c.id !== category.id && c.kind === category.kind && !c.archived_at)

  async function confirmDelete() {
    if (!category) return
    if (used > 0 && !moveTo) return setError({ form: 'Choose a category to move these transactions to.' })
    try {
      await remove.mutateAsync({ id: category.id, moveTo: used > 0 ? moveTo : null })
      toast(used > 0 ? `Category deleted. ${used} ${used === 1 ? 'transaction' : 'transactions'} moved.` : 'Category deleted')
      onDone()
    } catch {
      setError({ form: 'Couldn’t delete it. Check your connection and try again.' })
    }
  }

  if (category && deleting) {
    return (
      <div className="space-y-4 overflow-y-auto p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
        <p className="font-display text-lg font-semibold text-ink">Delete “{category.name}”?</p>
        {usage.isLoading ? (
          <p className="text-sm font-bold text-ink-2">Checking what uses it…</p>
        ) : usage.isError ? (
          <Banner>Couldn’t check what uses it. Try again.</Banner>
        ) : used > 0 ? (
          <>
            <p className="text-sm font-bold text-ink-2">
              {used} {used === 1 ? 'transaction is' : 'transactions are'} on it. They move to the category you choose, so your history and totals stay complete.
            </p>
            <SelectField label={`Move ${used === 1 ? 'it' : `these ${used}`} to`} value={moveTo} onChange={(e) => { setMoveTo(e.target.value); setError({}) }}>
              <option value="">Choose a category</option>
              {targets.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </SelectField>
          </>
        ) : (
          <p className="text-sm font-bold text-ink-2">Nothing has been logged on it.</p>
        )}
        <p className="text-sm font-bold text-ink-2">Its budgets and subscriptions are removed too. This can’t be undone.</p>
        {error.form && <Banner>{error.form}</Banner>}
        <Button type="button" variant="destructive-solid" block loading={remove.isPending} disabled={usage.isLoading || usage.isError} onClick={() => void confirmDelete()}>
          {used > 0 ? 'Move and delete' : 'Delete category'}
        </Button>
        <Button type="button" variant="secondary" block disabled={remove.isPending} onClick={() => { setDeleting(false); setError({}) }}>Cancel</Button>
      </div>
    )
  }

  return (
    <form noValidate onSubmit={(e) => { e.preventDefault(); void save() }} className="space-y-4 overflow-y-auto p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
      {!category && (
        <Segmented label="Kind" value={kind} onChange={setKind} options={[{ value: 'expense', label: 'Expense' }, { value: 'income', label: 'Income' }]} />
      )}
      <TextField label="Name" value={name} maxLength={40} autoComplete="off" error={error.name} onChange={(e) => setName(e.target.value)} />
      <fieldset>
        <legend className="mb-2 text-sm font-bold text-ink">Icon</legend>
        <div className="grid grid-cols-5 gap-2">
          {PICKABLE_ICONS.map((i) => (
            <button
              key={i}
              type="button"
              aria-pressed={icon === i}
              aria-label={i.replace('-', ' ')}
              onClick={() => setIcon(i)}
              className="tile flex min-h-12 items-center justify-center rounded-sm"
            >
              <CategoryIcon name={i} />
            </button>
          ))}
        </div>
      </fieldset>
      {error.form && <Banner>{error.form}</Banner>}
      <Button type="submit" variant="primary" block loading={busy}>{busy ? 'Saving…' : category ? 'Save changes' : 'Add category'}</Button>
      {category && (
        <Button type="button" variant="secondary" block disabled={busy} onClick={() => void toggleArchive()}>
          {category.archived_at ? 'Restore category' : 'Archive category'}
        </Button>
      )}
      {category && category.slug === null && (
        <Button type="button" variant="destructive" block disabled={busy} onClick={() => { setDeleting(true); setError({}) }}>Delete category</Button>
      )}
    </form>
  )
}

export function Categories() {
  const q = useCategories()
  const [editing, setEditing] = useState<Category | null>(null)
  const [open, setOpen] = useState(false)
  const all = q.data ?? []
  const nextPosition = all.reduce((m, c) => Math.max(m, c.position), 0) + 1

  const group = (kind: CategoryKind, title: string) => {
    const rows = all.filter((c) => c.kind === kind)
    return (
      <section className="panel mt-5" aria-label={title}>
        <h2 className="mb-3 font-display text-lg font-semibold text-ink">{title}</h2>
        <ul className="space-y-2">
          {rows.map((c) => (
            <li key={c.id}>
              <button
                type="button"
                onClick={() => { setEditing(c); setOpen(true) }}
                className={`tx-row flex min-h-14 w-full items-center gap-3 px-3 text-left ${c.archived_at ? 'text-ink-3' : 'text-ink'}`}
              >
                <CategoryIcon name={c.icon} />
                <span className="text-[15px] font-bold">{c.name}</span>
                {c.archived_at && <span className="tx-fee font-bold">Archived</span>}
              </button>
            </li>
          ))}
        </ul>
      </section>
    )
  }

  return (
    <div className="rise lg:max-w-xl">
      <Link to="/settings" className="-ml-2 flex min-h-12 items-center gap-1 px-2 text-sm font-bold text-avo hover:underline">
        <ChevronLeft size={18} strokeWidth={2} aria-hidden="true" /> Settings
      </Link>
      <PageTitle action={<Button variant="secondary" onClick={() => { setEditing(null); setOpen(true) }}><Plus size={18} strokeWidth={2.25} aria-hidden="true" /> Add category</Button>}>
        Categories
      </PageTitle>
      {q.isError ? (
        <Banner>Couldn&rsquo;t load categories. Check your connection and try again.</Banner>
      ) : q.isLoading ? (
        <Skeleton className="h-48 w-full" />
      ) : (
        <>
          {group('expense', 'Expense')}
          {group('income', 'Income')}
        </>
      )}
      <Sheet open={open} onOpenChange={setOpen} title={editing ? 'Edit category' : 'New category'} description="Name and icon of a category.">
        <CategoryForm key={editing?.id ?? 'new'} category={editing} nextPosition={nextPosition} onDone={() => setOpen(false)} />
      </Sheet>
    </div>
  )
}
