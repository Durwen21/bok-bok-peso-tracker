import { Pencil } from 'lucide-react'
import { useState } from 'react'
import { useFeedback } from '@/components/feedback'
import { Money } from '@/components/Money'
import { Sheet } from '@/components/Sheet'
import { Banner, Button, TextField } from '@/components/ui'
import { useSetExpectedIncome } from '@/data/hooks'
import type { Board } from '@/lib/budgetBoard'
import { centavosToInput, formatMoney, parseAmountToCentavos, sanitizeAmountInput } from '@/lib/money'

function IncomeForm({ period, current, onDone }: { period: string; current: number | null; onDone: () => void }) {
  const { toast } = useFeedback()
  const set = useSetExpectedIncome()
  const [text, setText] = useState(current === null ? '' : centavosToInput(current))
  const [error, setError] = useState<string | null>(null)

  async function save(centavos: number | null) {
    try {
      await set.mutateAsync({ period, centavos })
      toast(centavos === null ? 'Expected income cleared' : 'Expected income saved')
      onDone()
    } catch {
      setError('Couldn’t save. Check your connection and try again.')
    }
  }

  return (
    <form
      noValidate
      className="space-y-4 p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]"
      onSubmit={(e) => {
        e.preventDefault()
        const cents = parseAmountToCentavos(text)
        if (cents === null) return setError('Enter an amount greater than ₱0.00, or clear it')
        void save(cents)
      }}
    >
      <TextField
        label="Expected income (₱)"
        inputMode="decimal"
        autoComplete="off"
        placeholder="0.00"
        value={text}
        helper="What you expect to earn this month. Your budgets are planned against it."
        onChange={(e) => { setText(sanitizeAmountInput(e.target.value)); setError(null) }}
      />
      {error && <Banner>{error}</Banner>}
      <Button type="submit" variant="primary" block loading={set.isPending}>Save</Button>
      {current !== null && (
        <Button type="button" variant="secondary" block disabled={set.isPending} onClick={() => void save(null)}>Clear expected income</Button>
      )}
    </form>
  )
}

/**
 * The Allocation summary in ledger form: expected income, allocated, unallocated.
 * Daily and weekly Budgets count at their monthly equivalent (ADR-0006), and the working is one tap away.
 */
export function AllocationCard({
  board, period, label, editable,
}: {
  board: Board
  period: string
  label: string
  editable: boolean
}) {
  const [editing, setEditing] = useState(false)
  const [working, setWorking] = useState(false)
  const unalloc = board.unallocated
  const withWorking = [...board.subscriptions, ...board.all].filter((r) => r.equivalent.working !== '')

  return (
    <section aria-labelledby="alloc-h" className="hero">
      <h2 id="alloc-h" className="font-display text-[15px] font-medium">Plan for {label}</h2>

      <dl className="mt-3 space-y-2">
        <div className="hero-chip flex items-center justify-between gap-3">
          <dt className="font-display text-[14px] font-medium">Expected income</dt>
          <dd className="flex items-center gap-2">
            {board.expectedIncome === null ? (
              <span className="text-sm font-bold">Not set</span>
            ) : (
              <Money centavos={board.expectedIncome} size="lg" onHero />
            )}
            {editable && (
              <button type="button" onClick={() => setEditing(true)} aria-label="Edit expected income" className="flex size-11 items-center justify-center rounded-full hover:bg-black/10">
                <Pencil size={18} strokeWidth={2} aria-hidden="true" />
              </button>
            )}
          </dd>
        </div>
        <div className="hero-chip">
          <div className="flex items-center justify-between gap-3">
            <dt className="font-display text-[14px] font-medium">Subscriptions</dt>
            <dd><Money centavos={board.committed} size="lg" onHero /></dd>
          </div>
          {board.committed > 0 && (
            <p className="mt-0.5 text-sm font-bold">
              {board.stillToPay > 0 ? `Still to go ${formatMoney(board.stillToPay)}` : 'All done'}
            </p>
          )}
        </div>
        <div className="hero-chip flex items-center justify-between gap-3">
          <dt className="font-display text-[14px] font-medium">Spending limits</dt>
          <dd><Money centavos={board.spendingAllocated} size="lg" onHero /></dd>
        </div>
        <div className="flex items-center justify-between gap-3 border-t border-current border-b-[3px] border-double px-3 py-3">
          <dt className="font-display text-[14px] font-medium">{unalloc !== null && unalloc < 0 ? 'Over expected income' : 'Unallocated'}</dt>
          <dd>{unalloc === null ? <span className="text-sm font-bold">Set expected income</span> : <Money centavos={Math.abs(unalloc)} size="lg" onHero />}</dd>
        </div>
      </dl>

      {withWorking.length > 0 && (
        <div className="mt-3">
          <button type="button" aria-expanded={working} onClick={() => setWorking((v) => !v)} className="text-sm font-bold underline underline-offset-2">
            {working ? 'Hide the working' : 'Show the working'}
          </button>
          {working && (
            <ul className="mt-2 space-y-1 text-sm font-bold">
              {withWorking.map((r) => (
                <li key={r.budget.id} className="flex justify-between gap-3">
                  <span className="min-w-0">{r.category?.name ?? 'Category'}: {r.equivalent.working}</span>
                  <span className="shrink-0"><Money centavos={r.equivalent.centavos} size="sm" onHero /></span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      <Sheet open={editing} onOpenChange={setEditing} title="Expected income" description="How much you expect to earn this month.">
        <IncomeForm key={`${period}-${board.expectedIncome}`} period={period} current={board.expectedIncome} onDone={() => setEditing(false)} />
      </Sheet>
    </section>
  )
}
