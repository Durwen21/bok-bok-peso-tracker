import { describe, expect, it } from 'vitest'
import { cleanName, greetingFor, greetingLine, NAME_MAX, profileOf } from './profile'

const at = (h: number) => new Date(2026, 10, 16, h, 0)

describe('cleanName', () => {
  it('trims and collapses whitespace', () => {
    expect(cleanName('  Ana   Marie ')).toBe('Ana Marie')
  })
  it('caps the length', () => {
    expect(cleanName('x'.repeat(100))).toHaveLength(NAME_MAX)
  })
  it('returns empty for blank input', () => {
    expect(cleanName('   ')).toBe('')
  })
})

describe('profileOf', () => {
  it('reads a name and counts it as onboarded', () => {
    expect(profileOf({ display_name: ' Ana ' })).toEqual({ name: 'Ana', onboarded: true })
  })
  it('treats a skip as onboarded with no name', () => {
    expect(profileOf({ onboarded: true })).toEqual({ name: '', onboarded: true })
  })
  it('a reset (onboarded false) keeps the name but is not onboarded', () => {
    expect(profileOf({ display_name: 'Ana', onboarded: false })).toEqual({ name: 'Ana', onboarded: false })
  })
  it('is not onboarded when metadata is empty or wrong-typed', () => {
    expect(profileOf(undefined)).toEqual({ name: '', onboarded: false })
    expect(profileOf({ display_name: 42 })).toEqual({ name: '', onboarded: false })
  })
})

describe('greeting', () => {
  it('follows the hour', () => {
    expect(greetingFor(at(3))).toBe('Hello')
    expect(greetingFor(at(9))).toBe('Good morning')
    expect(greetingFor(at(14))).toBe('Good afternoon')
    expect(greetingFor(at(20))).toBe('Good evening')
  })
  it('appends the name only when there is one', () => {
    expect(greetingLine('Ana', at(9))).toBe('Good morning, Ana')
    expect(greetingLine('', at(9))).toBe('Good morning')
  })
})
