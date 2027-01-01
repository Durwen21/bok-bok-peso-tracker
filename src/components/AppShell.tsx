import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight, CalendarDays, Home, PiggyBank, Plus, Repeat, Settings, Wallet, type LucideIcon } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { QuickAddProvider, useQuickAdd, type Mode } from '@/features/quickadd/QuickAdd'

// `short` is the phone bar's label: six slots leave about 62px each, so Subscriptions reads "Subs" there.
interface NavItem { to: string; label: string; short?: string; icon: LucideIcon; end: boolean }
const ITEMS: NavItem[] = [
  { to: '/', label: 'Home', icon: Home, end: true },
  { to: '/activity', label: 'History', icon: CalendarDays, end: false },
  { to: '/budget', label: 'Budget', icon: PiggyBank, end: false },
  { to: '/subscriptions', label: 'Subscriptions', short: 'Subs', icon: Repeat, end: false },
  { to: '/accounts', label: 'Accounts', icon: Wallet, end: false },
]

// Nearest the button last, so the most common choice is the shortest reach.
const ADD_CHOICES: { mode: Mode; label: string; hint: string; icon: LucideIcon; tone: string }[] = [
  { mode: 'transfer', label: 'Transfer', hint: 'Between your accounts', icon: ArrowLeftRight, tone: 'bg-sunken text-ink-2' },
  { mode: 'income', label: 'Income', hint: 'Money coming in', icon: ArrowDownLeft, tone: 'bg-leaf-tint text-leaf' },
  { mode: 'expense', label: 'Expense', hint: 'Money going out', icon: ArrowUpRight, tone: 'bg-danger-tint text-danger' },
]

/**
 * The phone's Add button. It opens a small menu (Transfer, Income, Expense) instead of going straight
 * to the form, so Income and Transfer are one tap away rather than hidden behind the tab switch.
 */
function AddMenu() {
  const { openAdd } = useQuickAdd()
  const [open, setOpen] = useState(false)
  const fabRef = useRef<HTMLButtonElement>(null)
  const items = useRef<(HTMLButtonElement | null)[]>([])
  const { pathname } = useLocation()

  // Leaving the screen with the menu open (browser back) should not leave a scrim behind.
  useEffect(() => setOpen(false), [pathname])

  // Land on Expense, the choice used most.
  useEffect(() => {
    if (open) items.current[ADD_CHOICES.length - 1]?.focus()
  }, [open])

  function close(refocus = true) {
    setOpen(false)
    if (refocus) fabRef.current?.focus()
  }

  function choose(mode: Mode) {
    setOpen(false)
    openAdd(mode)
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === 'Escape') {
      e.preventDefault()
      close()
      return
    }
    const here = items.current.findIndex((el) => el === document.activeElement)
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault()
      const next = (here + (e.key === 'ArrowUp' ? -1 : 1) + ADD_CHOICES.length) % ADD_CHOICES.length
      items.current[next]?.focus()
    }
  }

  return (
    <div className="relative flex flex-1 items-start justify-center" onKeyDown={open ? onKeyDown : undefined}>
      {open &&
        // Dims the page, not the bar: the scrim is portalled to <body> at z-30, under the bar (z-40).
        createPortal(
          <button type="button" tabIndex={-1} aria-label="Close menu" onClick={() => close(false)} className="anim-scrim fixed inset-0 z-30 bg-[var(--scrim)]" />,
          document.body,
        )}

      {open && (
        <div
          role="menu"
          aria-label="Add"
          // Anchored to the screen edge, above the bar and the raised button.
          className="anim-menu fixed bottom-[calc(6.25rem+env(safe-area-inset-bottom))] right-4 w-[min(18rem,calc(100vw-2rem))] rounded-lg border-2 border-raised bg-surface p-2 shadow-[var(--clay)]"
        >
          {ADD_CHOICES.map((c, i) => (
            <button
              key={c.mode}
              ref={(el) => { items.current[i] = el }}
              type="button"
              role="menuitem"
              onClick={() => choose(c.mode)}
              className="flex min-h-14 w-full items-center gap-3 rounded-md px-3 text-left hover:bg-sunken focus-visible:bg-sunken"
            >
              <span className={`flex size-10 shrink-0 items-center justify-center rounded-full ${c.tone}`}>
                <c.icon size={20} strokeWidth={2.25} aria-hidden="true" />
              </span>
              <span className="min-w-0">
                <span className="block font-display text-[17px] font-semibold leading-5 text-ink">{c.label}</span>
                <span className="block text-xs font-bold text-ink-2">{c.hint}</span>
              </span>
            </button>
          ))}
        </div>
      )}

      <button
        ref={fabRef}
        type="button"
        aria-label="Add transaction"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="fab -mt-5"
      >
        <Plus size={26} strokeWidth={2.5} aria-hidden="true" className={`transition-transform ${open ? 'rotate-45' : ''}`} />
      </button>
    </div>
  )
}

function Shell() {
  const { openAdd } = useQuickAdd()
  const [home, activity, budget, subs, accounts] = ITEMS as [NavItem, NavItem, NavItem, NavItem, NavItem]

  const bottomItem = (it: NavItem) => (
    <NavLink
      key={it.to}
      to={it.to}
      end={it.end}
      className={({ isActive }) =>
        `relative flex min-h-12 flex-1 flex-col items-center justify-center gap-0.5 pt-1 text-xs font-bold ${isActive ? 'text-avo' : 'text-ink-2'}`
      }
    >
      {({ isActive }) => (
        <>
          <it.icon size={22} strokeWidth={2} aria-hidden="true" />
          {it.short ?? it.label}
          {isActive && <span className="absolute bottom-0.5 h-1 w-6 rounded-full bg-avo" aria-hidden="true" />}
        </>
      )}
    </NavLink>
  )

  return (
    <div className="lg:grid lg:grid-cols-[248px_1fr]">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-[90] focus:rounded-md focus:bg-avo focus:px-3 focus:py-2 focus:text-on-avo">
        Skip to content
      </a>

      {/* Desktop sidebar (>= 1024px): a direct button, no menu; the sheet's own tabs switch the kind */}
      <aside className="sticky top-0 hidden h-dvh p-4 pl-0 lg:block" aria-label="Primary">
        <div className="panel flex h-full flex-col rounded-l-none rounded-r-lg p-4">
          <div className="mb-5 flex items-center gap-3 px-1">
            <img className="brand-mark" src="/images/avocado-think.png" alt="" />
            <span className="font-display text-[19px] font-semibold leading-tight text-ink">Bok-Bok<br />Peso Tracker</span>
          </div>
          <button type="button" onClick={() => openAdd()} className="btn btn-accent mb-6 w-full">
            <Plus size={20} strokeWidth={2.25} aria-hidden="true" /> Add transaction
          </button>
          <nav className="flex flex-1 flex-col gap-1">
            {[...ITEMS, { to: '/settings', label: 'Settings', icon: Settings, end: false }].map((it) => (
              <NavLink
                key={it.to}
                to={it.to}
                end={it.end}
                className={({ isActive }) =>
                  `flex min-h-11 items-center gap-3 rounded-full px-4 text-[15px] font-bold ${
                    isActive ? 'bg-avo-tint text-avo' : 'text-ink-2 hover:bg-sunken'
                  } ${it.to === '/settings' ? 'mt-auto' : ''}`
                }
              >
                <it.icon size={20} strokeWidth={2} aria-hidden="true" />
                {it.label}
              </NavLink>
            ))}
          </nav>
        </div>
      </aside>

      <main id="main" tabIndex={-1} className="mx-auto w-full max-w-[640px] px-4 pb-[calc(7rem+env(safe-area-inset-bottom))] pt-[calc(1rem+env(safe-area-inset-top))] outline-none md:px-6 lg:max-w-[1180px] lg:px-8 lg:pb-12 lg:pt-8">
        <Outlet />
      </main>

      {/* Mobile bottom bar (< 1024px). */}
      <nav
        aria-label="Primary"
        className="nav-bar fixed inset-x-0 bottom-0 z-40 flex h-16 items-stretch pb-[env(safe-area-inset-bottom)] box-content lg:hidden"
      >
        {bottomItem(home)}
        {bottomItem(activity)}
        {bottomItem(budget)}
        <AddMenu />
        {bottomItem(subs)}
        {bottomItem(accounts)}
      </nav>
    </div>
  )
}

export function AppShell() {
  return (
    <QuickAddProvider>
      <Shell />
    </QuickAddProvider>
  )
}
