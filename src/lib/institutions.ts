import type { AccountType } from '@/data/types'

/**
 * Philippine banks and e-wallets whose logo can decorate an Account.
 *
 * An Account's logo is whatever the owner picked (accounts.institution: a logo id, or 'none').
 * With no pick (null) it is matched from the Account's name and type: "BDO Savings" shows BDO,
 * "GCash" shows GCash. No match keeps the type icon. Drawn as initials: bank logos belong to the banks.
 */
export interface Institution {
  id: string
  name: string
  /** Which section of the logo picker it appears under. */
  group: 'ewallet' | 'bank'
  /** Account types this institution's logo may appear on. */
  types: AccountType[]
  /** Lower-case names the Account might be called. Whole words only (see `institutionFor`). */
  aliases: string[]
}

const BANK: AccountType[] = ['bank', 'credit_card']
const WALLET: AccountType[] = ['ewallet']

export const INSTITUTIONS: Institution[] = [
  // e-wallets
  { id: 'gcash', group: 'ewallet', name: 'GCash', types: [...WALLET, 'bank'], aliases: ['gcash', 'g cash'] },
  { id: 'maya', group: 'ewallet', name: 'Maya', types: [...WALLET, ...BANK], aliases: ['maya', 'paymaya'] },
  { id: 'shopeepay', group: 'ewallet', name: 'ShopeePay', types: WALLET, aliases: ['shopeepay', 'shopee pay', 'spaylater'] },
  { id: 'grabpay', group: 'ewallet', name: 'GrabPay', types: WALLET, aliases: ['grabpay', 'grab pay'] },
  { id: 'paypal', group: 'ewallet', name: 'PayPal', types: WALLET, aliases: ['paypal'] },
  { id: 'wise', group: 'ewallet', name: 'Wise', types: [...WALLET, 'bank'], aliases: ['wise', 'transferwise'] },
  // banks
  { id: 'bdo', group: 'bank', name: 'BDO', types: BANK, aliases: ['bdo', 'banco de oro'] },
  { id: 'bpi', group: 'bank', name: 'BPI', types: BANK, aliases: ['bpi', 'bank of the philippine islands'] },
  { id: 'metrobank', group: 'bank', name: 'Metrobank', types: BANK, aliases: ['metrobank', 'metro bank'] },
  { id: 'landbank', group: 'bank', name: 'Landbank', types: BANK, aliases: ['landbank', 'land bank', 'lbp'] },
  { id: 'pnb', group: 'bank', name: 'PNB', types: BANK, aliases: ['pnb', 'philippine national bank'] },
  { id: 'securitybank', group: 'bank', name: 'Security Bank', types: BANK, aliases: ['security bank', 'securitybank', 'secbank'] },
  { id: 'unionbank', group: 'bank', name: 'UnionBank', types: BANK, aliases: ['unionbank', 'union bank'] },
  { id: 'rcbc', group: 'bank', name: 'RCBC', types: BANK, aliases: ['rcbc'] },
  { id: 'eastwest', group: 'bank', name: 'EastWest', types: BANK, aliases: ['eastwest', 'east west', 'eastwestbank'] },
  { id: 'dbp', group: 'bank', name: 'DBP', types: BANK, aliases: ['dbp', 'development bank of the philippines'] },
  { id: 'gotyme', group: 'bank', name: 'GoTyme', types: BANK, aliases: ['gotyme', 'go tyme', 'tyme'] },
  { id: 'seabank', group: 'bank', name: 'SeaBank', types: BANK, aliases: ['seabank', 'sea bank'] },
  { id: 'cimb', group: 'bank', name: 'CIMB', types: BANK, aliases: ['cimb'] },
  { id: 'tonik', group: 'bank', name: 'Tonik', types: BANK, aliases: ['tonik'] },
]

const tokens = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, ' ').trim()

/** Institution whose logo fits this Account, or null. Matches whole words/phrases, never substrings. */
export function institutionFor(name: string, type: AccountType): Institution | null {
  const hay = ` ${tokens(name)} `
  for (const inst of INSTITUTIONS) {
    if (!inst.types.includes(type)) continue
    if (inst.aliases.some((a) => hay.includes(` ${tokens(a)} `))) return inst
  }
  return null
}

/** An Account's logo choice, as stored: null = automatic, 'none', or a logo id. */
export const NO_LOGO = 'none'

/**
 * The logo to show for an Account. An explicit choice wins ('none' means no logo); an unknown or
 * empty choice falls back to matching the name, so a stale id can never break a screen.
 */
export function resolveInstitution(a: { name: string; type: AccountType; institution?: string | null }): Institution | null {
  if (a.institution === NO_LOGO) return null
  const chosen = a.institution ? INSTITUTIONS.find((i) => i.id === a.institution) : undefined
  return chosen ?? institutionFor(a.name, a.type)
}

/** What the tile prints: the capitals of the name (BDO, GC, SB). The full name is always shown beside it. */
export const institutionInitials = (inst: Institution) => inst.name.replace(/[^A-Z]/g, '').slice(0, 4)
