import {
  Baby, Banknote, Book, Briefcase, Bus, Car, Coffee, Coins, CreditCard, Dumbbell, Ellipsis, Film, Gift,
  GraduationCap, HandHeart, HeartPulse, House, Landmark, Laptop, PawPrint, Plane, Receipt, ShoppingBag, ShoppingBasket,
  Smartphone, Tag, Utensils, Wifi, Wrench, type LucideIcon,
} from 'lucide-react'
import type { AccountType } from '@/data/types'
import { institutionInitials, resolveInstitution, type Institution } from '@/lib/institutions'
import { serviceLogoUrl, serviceOfIcon } from '@/lib/services'

// One outline set, one stroke width. Categories store the icon name.
export const CATEGORY_ICONS: Record<string, LucideIcon> = {
  utensils: Utensils,
  'shopping-basket': ShoppingBasket,
  bus: Bus,
  receipt: Receipt,
  'heart-pulse': HeartPulse,
  'shopping-bag': ShoppingBag,
  film: Film,
  'graduation-cap': GraduationCap,
  landmark: Landmark,
  ellipsis: Ellipsis,
  briefcase: Briefcase,
  laptop: Laptop,
  coins: Coins,
  tag: Tag,
  house: House,
  car: Car,
  gift: Gift,
  plane: Plane,
  coffee: Coffee,
  baby: Baby,
  dumbbell: Dumbbell,
  book: Book,
  'paw-print': PawPrint,
  wrench: Wrench,
  wifi: Wifi,
  'hand-heart': HandHeart,
}

export const PICKABLE_ICONS = Object.keys(CATEGORY_ICONS)

export const ACCOUNT_ICONS: Record<AccountType, LucideIcon> = {
  cash: Banknote,
  ewallet: Smartphone,
  bank: Landmark,
  credit_card: CreditCard,
}

/** A service's brand logo on a white tile, so a dark mark reads in either theme (ADR-0007). Decorative. */
export function ServiceLogo({ id, size = 24 }: { id: string; size?: number }) {
  return (
    <span
      className="inline-flex shrink-0 items-center justify-center rounded-md bg-white ring-1 ring-black/10"
      style={{ width: size, height: size, padding: Math.max(2, Math.round(size * 0.14)) }}
    >
      <img src={serviceLogoUrl(id)} alt="" loading="lazy" draggable={false} className="size-full object-contain" />
    </span>
  )
}

export function CategoryIcon({ name, size = 24 }: { name: string; size?: number }) {
  const svc = serviceOfIcon(name)
  if (svc) return <ServiceLogo id={svc.id} size={size} />
  const Icon = CATEGORY_ICONS[name] ?? Tag
  return <Icon size={size} strokeWidth={1.5} aria-hidden="true" />
}

/** A bank or e-wallet as its initials. Decorative: the name is always printed next to it. */
export function InstitutionTile({ inst, size = 36 }: { inst: Institution; size?: number }) {
  const text = institutionInitials(inst)
  return (
    <span className="logo-tile" aria-hidden="true" style={{ width: size, height: size, fontSize: size * (text.length > 3 ? 0.27 : text.length > 2 ? 0.33 : 0.4) }}>
      {text}
    </span>
  )
}

/**
 * An Account's picture: the bank / e-wallet initials when its name matches one (see lib/institutions.ts),
 * otherwise its type icon. Decorative: the Account's name is always printed next to it.
 */
export function AccountAvatar({ name, type, institution = null, size = 36 }: { name: string; type: AccountType; institution?: string | null; size?: number }) {
  const inst = resolveInstitution({ name, type, institution })
  const box = { width: size, height: size }
  if (inst) {
    return <InstitutionTile inst={inst} size={size} />
  }
  return (
    <span className="flex shrink-0 items-center justify-center rounded-full bg-avo-tint text-avo" style={box}>
      <AccountIcon type={type} size={Math.round(size * 0.55)} />
    </span>
  )
}

export function AccountIcon({ type, size = 20 }: { type: AccountType; size?: number }) {
  const Icon = ACCOUNT_ICONS[type]
  return <Icon size={size} strokeWidth={1.5} aria-hidden="true" />
}
