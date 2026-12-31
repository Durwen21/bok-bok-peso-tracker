import { AccountAvatar, InstitutionTile } from '@/components/icons'
import type { AccountType } from '@/data/types'
import { INSTITUTIONS, NO_LOGO, institutionFor, type Institution } from '@/lib/institutions'

interface Props {
  /** Current account name and type: they decide what "Automatic" shows. */
  name: string
  type: AccountType
  /** null = automatic, 'none', or a logo id */
  value: string | null
  onChange: (v: string | null) => void
}

function Tile({ selected, label, onClick, children }: { selected: boolean; label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className="tile relative flex min-h-[78px] flex-col items-center justify-center gap-1.5 px-1 py-2 text-center text-[11px] font-bold leading-tight"
    >
      {children}
      <span className="w-full truncate">{label}</span>
    </button>
  )
}

function Group({ title, items, value, onChange }: { title: string; items: Institution[]; value: string | null; onChange: (v: string | null) => void }) {
  return (
    <div>
      <h3 className="mb-2 font-display text-[13px] font-medium text-ink-2">{title}</h3>
      <div className="grid grid-cols-4 gap-2">
        {items.map((i) => (
          <Tile key={i.id} selected={value === i.id} label={i.name} onClick={() => onChange(i.id)}>
            <InstitutionTile inst={i} />
          </Tile>
        ))}
      </div>
    </div>
  )
}

/**
 * Explicit logo choice for an Account. "Automatic" keeps matching the logo from
 * the name; "No logo" always shows the type icon; any other tile pins that institution's logo.
 */
export function LogoPicker({ name, type, value, onChange }: Props) {
  const auto = institutionFor(name, type)
  return (
    <fieldset className="space-y-3">
      <legend className="mb-2 text-sm font-bold text-ink">Logo</legend>
      <div className="grid grid-cols-4 gap-2">
        <Tile selected={value === null} label="Automatic" onClick={() => onChange(null)}>
          <AccountAvatar name={name} type={type} institution={null} size={36} />
        </Tile>
        <Tile selected={value === NO_LOGO} label="No logo" onClick={() => onChange(NO_LOGO)}>
          <AccountAvatar name="" type={type} institution={NO_LOGO} size={36} />
        </Tile>
      </div>
      <p className="text-xs font-bold text-ink-2">
        {value === null
          ? auto ? `Matched “${name.trim()}” to ${auto.name}.` : 'Matches the logo to the name (GCash, Maya, BDO…). Pick one below to choose it yourself.'
          : value === NO_LOGO ? 'This account shows its type icon.' : null}
      </p>
      <Group title="E-wallets" items={INSTITUTIONS.filter((i) => i.group === 'ewallet')} value={value} onChange={onChange} />
      <Group title="Banks" items={INSTITUTIONS.filter((i) => i.group === 'bank')} value={value} onChange={onChange} />
    </fieldset>
  )
}
