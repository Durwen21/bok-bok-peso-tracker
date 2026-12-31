import { Check, ChevronDown } from 'lucide-react'
import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import { ACCOUNT_TYPE_LABEL, type AccountWithBalance } from '@/data/types'
import { FieldError } from './ui'
import { AccountAvatar } from './icons'
import { Money } from './Money'

interface AccountPickerProps {
  label: string
  accounts: AccountWithBalance[]
  value: string
  onChange: (id: string) => void
  error?: string | null
  /** An account that can't be chosen here (e.g. the From account when picking To). */
  disabledId?: string
  disabledHint?: string
}

/**
 * Account chooser with logos and balances. Replaces the native <select>, whose option list is drawn by
 * the OS in its own colours (unreadable in dark mode) and can't show a logo. The list opens in the
 * page flow, not a floating layer, so it works inside the Quick-add sheet's scroll area and focus trap.
 */
export function AccountPicker({ label, accounts, value, onChange, error, disabledId, disabledHint }: AccountPickerProps) {
  const [open, setOpen] = useState(false)
  const id = useId()
  const triggerRef = useRef<HTMLButtonElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const selected = accounts.find((a) => a.id === value)

  function focusOption(index: number) {
    const opts = listRef.current?.querySelectorAll<HTMLElement>('[role="option"]:not([aria-disabled="true"])')
    if (!opts || opts.length === 0) return
    opts[(index + opts.length) % opts.length]?.focus()
  }

  function close(refocus: boolean) {
    setOpen(false)
    if (refocus) triggerRef.current?.focus()
  }

  function toggle() {
    const next = !open
    setOpen(next)
    if (next) {
      // wait for the list to mount, then land on the current choice
      requestAnimationFrame(() => listRef.current?.querySelector<HTMLElement>('[aria-selected="true"]')?.focus())
    }
  }

  function onListKey(e: KeyboardEvent<HTMLDivElement>) {
    const opts = Array.from(listRef.current?.querySelectorAll<HTMLElement>('[role="option"]:not([aria-disabled="true"])') ?? [])
    const at = opts.indexOf(document.activeElement as HTMLElement)
    if (e.key === 'ArrowDown') { e.preventDefault(); focusOption(at + 1) }
    else if (e.key === 'ArrowUp') { e.preventDefault(); focusOption(at - 1) }
    else if (e.key === 'Home') { e.preventDefault(); focusOption(0) }
    else if (e.key === 'End') { e.preventDefault(); focusOption(opts.length - 1) }
    else if (e.key === 'Tab') setOpen(false)
  }

  // Escape closes the list only; the surrounding sheet must stay open. Radix Dialog listens for Escape
  // on `document` in the capture phase, so a React handler is too late: intercept on `window` first.
  useEffect(() => {
    if (!open) return
    const onEsc = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.stopPropagation()
      e.preventDefault()
      setOpen(false)
      triggerRef.current?.focus()
    }
    window.addEventListener('keydown', onEsc, true)
    return () => window.removeEventListener('keydown', onEsc, true)
  }, [open])

  return (
    <div>
      <span id={`${id}-label`} className="mb-1.5 block text-sm font-bold text-ink">{label}</span>
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-labelledby={`${id}-label ${id}-value`}
        aria-invalid={error ? true : undefined}
        onClick={toggle}
        className="field flex items-center gap-3 py-1.5 text-left"
      >
        {selected ? (
          <AccountAvatar name={selected.name} type={selected.type} institution={selected.institution} size={32} />
        ) : null}
        <span id={`${id}-value`} className="min-w-0 flex-1 truncate">{selected?.name ?? 'Choose an account'}</span>
        <ChevronDown size={18} strokeWidth={2} aria-hidden="true" className={`shrink-0 text-ink-2 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div
          ref={listRef}
          role="listbox"
          aria-labelledby={`${id}-label`}
          onKeyDown={onListKey}
          className="mt-2 max-h-64 overflow-y-auto rounded-md border-2 border-[var(--edge)] bg-raised p-1.5 shadow-[var(--soft)]"
        >
          {accounts.map((a) => {
            const isSelected = a.id === value
            const isDisabled = a.id === disabledId
            return (
              <div
                key={a.id}
                role="option"
                tabIndex={-1}
                aria-selected={isSelected}
                aria-disabled={isDisabled || undefined}
                onClick={() => { if (!isDisabled) { onChange(a.id); close(true) } }}
                onKeyDown={(e) => {
                  if ((e.key === 'Enter' || e.key === ' ') && !isDisabled) { e.preventDefault(); onChange(a.id); close(true) }
                }}
                className={`flex min-h-12 items-center gap-3 rounded-sm px-2 py-1.5 outline-none
                  ${isDisabled ? 'cursor-not-allowed opacity-50' : 'cursor-pointer hover:bg-sunken focus-visible:bg-sunken focus-visible:ring-2 focus-visible:ring-[var(--avo)]'}
                  ${isSelected ? 'bg-avo-tint' : ''}`}
              >
                <AccountAvatar name={a.name} type={a.type} institution={a.institution} size={34} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-bold text-ink">{a.name}</span>
                  <span className="block text-xs font-bold text-ink-2">
                    {isDisabled && disabledHint ? disabledHint : ACCOUNT_TYPE_LABEL[a.type]}
                  </span>
                </span>
                <Money centavos={a.balance_centavos} size="sm" />
                <span className="flex size-5 shrink-0 items-center justify-center">
                  {isSelected && <Check size={16} strokeWidth={3} aria-hidden="true" className="text-avo" />}
                </span>
              </div>
            )
          })}
        </div>
      )}
      {error && <FieldError>{error}</FieldError>}
    </div>
  )
}
