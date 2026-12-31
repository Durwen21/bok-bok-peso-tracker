import * as Dialog from '@radix-ui/react-dialog'
import { X } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'

export function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(() => (typeof window === 'undefined' ? false : window.matchMedia(query).matches))
  useEffect(() => {
    const mq = window.matchMedia(query)
    const on = () => setMatches(mq.matches)
    on()
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [query])
  return matches
}

export const useIsDesktop = () => useMediaQuery('(min-width: 1024px)')

interface SheetProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  description?: string
  /** 'full': full-height on phones (Quick-add). 'auto': content height, capped. */
  size?: 'full' | 'auto'
  children: ReactNode
}

/**
 * Bottom sheet on phones, right-hand panel on desktop.
 * Radix Dialog provides focus trap, Escape, scroll lock and aria wiring.
 */
export function Sheet({ open, onOpenChange, title, description, size = 'auto', children }: SheetProps) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="anim-scrim fixed inset-0 z-[60] bg-[var(--scrim)]" />
        <Dialog.Content
          className={`anim-sheet fixed z-[60] flex flex-col bg-surface text-ink shadow-[0_-8px_28px_rgba(40,60,20,0.2)] outline-none
            inset-x-0 bottom-0 rounded-t-lg
            ${size === 'full' ? 'h-[100dvh] rounded-t-none' : 'max-h-[92dvh]'}
            lg:inset-y-0 lg:left-auto lg:right-0 lg:h-auto lg:max-h-none lg:w-[480px] lg:rounded-l-lg lg:rounded-r-none`}
        >
          <div className="flex min-h-14 shrink-0 items-center justify-between gap-2 pl-5 pr-2 pt-[env(safe-area-inset-top)] lg:pt-0">
            <Dialog.Title className="font-display text-xl font-semibold text-ink">{title}</Dialog.Title>
            <Dialog.Close
              aria-label="Close"
              className="flex size-12 items-center justify-center rounded-full text-ink-2 hover:bg-sunken"
            >
              <X size={20} strokeWidth={2} aria-hidden="true" />
            </Dialog.Close>
          </div>
          {description ? (
            <Dialog.Description className="sr-only">{description}</Dialog.Description>
          ) : (
            <Dialog.Description className="sr-only">{title}</Dialog.Description>
          )}
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

/** Simple confirm dialog for destructive actions; focus lands on Cancel. */
export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  body,
  confirmLabel,
  onConfirm,
  loading,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  body: string
  confirmLabel: string
  onConfirm: () => void
  loading?: boolean
}) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="anim-scrim fixed inset-0 z-[70] bg-[var(--scrim)]" />
        <Dialog.Content className="anim-scrim fixed left-1/2 top-1/2 z-[70] w-[calc(100%-2rem)] max-w-sm -translate-x-1/2 -translate-y-1/2 rounded-lg border-2 border-raised bg-surface p-6 text-ink shadow-[var(--clay)]">
          <Dialog.Title className="font-display text-xl font-semibold">{title}</Dialog.Title>
          <Dialog.Description className="mt-2 text-sm font-bold text-ink-2">{body}</Dialog.Description>
          <div className="mt-6 flex justify-end gap-3">
            <Dialog.Close autoFocus className="btn btn-secondary">
              Cancel
            </Dialog.Close>
            <button type="button" disabled={loading} onClick={onConfirm} className="btn btn-danger-solid">
              {confirmLabel}
            </button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
