import { useState } from 'react'
import { CategoryIcon, ServiceLogo } from '@/components/icons'
import { SERVICES, SERVICE_GROUP_LABEL, GIVING_ICONS, defaultSubscriptionIcon, serviceIcon, serviceOfIcon, type Service } from '@/lib/services'
import type { SubGroup } from '@/lib/budget'

/** A few generic icons for a service with no logo, in the app's own outline set. */
const GENERIC = ['receipt', 'tag', 'wifi', 'film', 'book', 'laptop', 'gift', 'coins']

/**
 * Logo choice for a Subscription (ADR-0007). By default it follows the name ("Netflix" shows Netflix); picking a
 * tile overrides that, and "Match the name" hands it back. giving is offered the giving icons first.
 * `value` is the Category icon string: 'svc:<id>' or an outline icon name.
 */
export function LogoPicker({
  name, group, value, onChange,
}: {
  name: string
  group: SubGroup
  /** null = follow the name */
  value: string | null
  onChange: (icon: string | null) => void
}) {
  const [open, setOpen] = useState(false)
  const shown = value ?? defaultSubscriptionIcon(name, group)
  const matched = serviceOfIcon(shown)
  const label = matched ? matched.name : 'Generic icon'

  const byGroup = new Map<Service['group'], Service[]>()
  for (const s of SERVICES) byGroup.set(s.group, [...(byGroup.get(s.group) ?? []), s])

  const tile = (icon: string, aria: string, children: React.ReactNode) => (
    <button
      key={icon}
      type="button"
      aria-pressed={shown === icon}
      aria-label={aria}
      onClick={() => { onChange(icon); setOpen(false) }}
      className="tile flex min-h-12 items-center justify-center rounded-sm"
    >
      {children}
    </button>
  )

  return (
    <fieldset>
      <legend className="mb-1.5 text-sm font-bold text-ink">Logo</legend>
      <div className="flex items-center gap-3">
        <CategoryIcon name={shown} size={44} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-[15px] font-bold text-ink">{label}</p>
          <p className="text-xs font-bold text-ink-2">{value === null ? 'Matched from the name' : 'Chosen by you'}</p>
        </div>
        <button type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)} className="btn btn-text">
          {open ? 'Done' : 'Change'}
        </button>
      </div>

      {open && (
        <div className="mt-3 space-y-3 rounded-md bg-sunken p-3">
          {value !== null && (
            <button type="button" onClick={() => { onChange(null); setOpen(false) }} className="btn btn-text">Match the name</button>
          )}
          <div>
            <p className="mb-1.5 text-xs font-bold text-ink-2">Icons</p>
            <div className="grid grid-cols-5 gap-2">
              {(group === 'giving' ? [...GIVING_ICONS, ...GENERIC.filter((g) => !GIVING_ICONS.includes(g))] : GENERIC).map((i) =>
                tile(i, i.replace('-', ' '), <CategoryIcon name={i} />),
              )}
            </div>
          </div>
          {[...byGroup.entries()].map(([g, list]) => (
            <div key={g}>
              <p className="mb-1.5 text-xs font-bold text-ink-2">{SERVICE_GROUP_LABEL[g]}</p>
              <div className="grid grid-cols-5 gap-2">
                {list.map((s) => tile(serviceIcon(s.id), s.name, <ServiceLogo id={s.id} size={34} />))}
              </div>
            </div>
          ))}
        </div>
      )}
    </fieldset>
  )
}
