import { describe, expect, it } from 'vitest'
import { INSTITUTIONS, NO_LOGO, institutionFor, institutionInitials, resolveInstitution } from './institutions'

describe('institutionFor', () => {
  it('recognises banks and e-wallets by name', () => {
    expect(institutionFor('BDO Savings', 'bank')?.id).toBe('bdo')
    expect(institutionFor('GCash', 'ewallet')?.id).toBe('gcash')
    expect(institutionFor('my maya wallet', 'ewallet')?.id).toBe('maya')
    expect(institutionFor('Security Bank — Payroll', 'bank')?.id).toBe('securitybank')
    expect(institutionFor('BPI Credit Card', 'credit_card')?.id).toBe('bpi')
    expect(institutionFor('Wise', 'ewallet')?.id).toBe('wise')
    expect(institutionFor('Wise USD balance', 'bank')?.id).toBe('wise')
  })

  it('matches whole words only, never substrings', () => {
    expect(institutionFor('Bdoctor fund', 'bank')).toBeNull()
    expect(institutionFor('Mayaman savings', 'ewallet')).toBeNull()
  })

  it('is gated by account type', () => {
    expect(institutionFor('BDO cash on hand', 'cash')).toBeNull()
    expect(institutionFor('BDO', 'ewallet')).toBeNull()
    expect(institutionFor('GCash', 'bank')?.id).toBe('gcash')
  })

  it('returns null when nothing matches', () => {
    expect(institutionFor('Cash', 'cash')).toBeNull()
    expect(institutionFor('Savings', 'bank')).toBeNull()
  })

  it('has a unique id and at least one alias for every institution', () => {
    const ids = INSTITUTIONS.map((i) => i.id)
    expect(new Set(ids).size).toBe(ids.length)
    for (const i of INSTITUTIONS) expect(i.aliases.length).toBeGreaterThan(0)
  })

  it('has one to four initials for every institution', () => {
    for (const i of INSTITUTIONS) expect(institutionInitials(i)).toMatch(/^[A-Z]{1,4}$/)
  })

  it('has a picker group for every institution', () => {
    for (const i of INSTITUTIONS) expect(['ewallet', 'bank']).toContain(i.group)
  })
})

describe('resolveInstitution', () => {
  const base = { name: 'Savings', type: 'bank' as const }

  it("uses the owner's pick over the name", () => {
    expect(resolveInstitution({ ...base, name: 'GCash', type: 'ewallet', institution: 'maya' })?.id).toBe('maya')
  })

  it('lets a pick apply to any account type', () => {
    expect(resolveInstitution({ name: 'Wallet', type: 'cash', institution: 'gcash' })?.id).toBe('gcash')
  })

  it("shows no logo for 'none', even when the name matches", () => {
    expect(resolveInstitution({ name: 'BDO Savings', type: 'bank', institution: NO_LOGO })).toBeNull()
  })

  it('falls back to the name when nothing is picked or the id is unknown', () => {
    expect(resolveInstitution({ name: 'BDO Savings', type: 'bank', institution: null })?.id).toBe('bdo')
    expect(resolveInstitution({ name: 'BDO Savings', type: 'bank', institution: 'retired-bank' })?.id).toBe('bdo')
    expect(resolveInstitution({ ...base, institution: null })).toBeNull()
  })
})
