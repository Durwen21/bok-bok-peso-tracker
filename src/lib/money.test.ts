import { describe, expect, it } from 'vitest'
import { centavosToInput, formatMoney, moneyParts, parseAmountToCentavos, pressKey, sanitizeAmountInput, spokenMoney } from './money'

describe('parseAmountToCentavos (integer math only)', () => {
  it.each([
    ['1250.50', 125050],
    ['1250.5', 125050],
    ['1250', 125000],
    ['0.01', 1],
    ['0.1', 10],
    ['.5', 50],
    ['19.99', 1999], // classic float trap: 19.99 * 100 = 1998.9999999999998
    ['1,250.50', 125050],
    ['0.29', 29], // 0.29 * 100 = 28.999999999999996 in floats
  ])('%s -> %i', (input, expected) => {
    expect(parseAmountToCentavos(input)).toBe(expected)
  })

  it('returns null for empty, non-amounts and zero', () => {
    expect(parseAmountToCentavos('')).toBeNull()
    expect(parseAmountToCentavos('.')).toBeNull()
    expect(parseAmountToCentavos('abc')).toBeNull()
    expect(parseAmountToCentavos('0')).toBeNull()
    expect(parseAmountToCentavos('0.00')).toBeNull()
  })

  it('rejects amounts beyond the safe ceiling', () => {
    expect(parseAmountToCentavos('999999999999')).toBeNull()
  })
})

describe('sanitizeAmountInput', () => {
  it('limits to two decimals and one dot', () => {
    expect(sanitizeAmountInput('12.345')).toBe('12.34')
    expect(sanitizeAmountInput('1.2.3')).toBe('1.23')
  })
  it('strips letters, commas and leading zeros', () => {
    expect(sanitizeAmountInput('1,2a3')).toBe('123')
    expect(sanitizeAmountInput('007')).toBe('7')
    expect(sanitizeAmountInput('0')).toBe('0')
  })
  it('a leading dot becomes 0.', () => {
    expect(sanitizeAmountInput('.')).toBe('0.')
  })
})

describe('pressKey', () => {
  it('builds an amount key by key and backspaces', () => {
    let s = ''
    for (const k of ['1', '2', '.', '5']) s = pressKey(s, k)
    expect(s).toBe('12.5')
    s = pressKey(s, 'back')
    expect(s).toBe('12.')
    s = pressKey(s, 'back')
    expect(s).toBe('12')
  })
  it('ignores a third decimal digit', () => {
    let s = ''
    for (const k of ['1', '.', '2', '3', '4']) s = pressKey(s, k)
    expect(s).toBe('1.23')
  })
})

describe('centavosToInput round-trips through parseAmountToCentavos', () => {
  it.each([125050, 125000, 1, 10, 99, 1999, 100])('%i', (c) => {
    expect(parseAmountToCentavos(centavosToInput(c))).toBe(c)
  })
  it('renders without trailing zeros', () => {
    expect(centavosToInput(125050)).toBe('1250.5')
    expect(centavosToInput(125000)).toBe('1250')
    expect(centavosToInput(5)).toBe('0.05')
  })
})

describe('formatting', () => {
  it('splits peso and centavo with en-PH grouping', () => {
    expect(moneyParts(125050)).toEqual({ negative: false, peso: '1,250', centavo: '50' })
    expect(moneyParts(-5)).toEqual({ negative: true, peso: '0', centavo: '05' })
    expect(moneyParts(123456789).peso).toBe('1,234,567')
  })
  it('formats with the peso sign and true minus', () => {
    expect(formatMoney(125050)).toBe('₱1,250.50')
    expect(formatMoney(-125050)).toBe('−₱1,250.50')
    expect(formatMoney(125050, { sign: 'always' })).toBe('+₱1,250.50')
    expect(formatMoney(0, { sign: 'always' })).toBe('₱0.00')
    expect(formatMoney(-500, { sign: 'never' })).toBe('₱5.00')
  })
  it('speaks amounts for screen readers', () => {
    expect(spokenMoney(125050)).toBe('1,250 pesos and 50 centavos')
    expect(spokenMoney(100)).toBe('1 peso')
    expect(spokenMoney(101)).toBe('1 peso and 1 centavo')
    expect(spokenMoney(-24500)).toBe('245 pesos')
  })
})
