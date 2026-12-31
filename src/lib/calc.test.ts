import { describe, expect, it } from 'vitest'
import { displayExpression, evaluate, expressionToCentavos, hasOperator, pressCalcKey } from './calc'

function press(keys: string[], start = ''): string {
  return keys.reduce((expr, k) => pressCalcKey(expr, k), start)
}

describe('evaluate (integer centavos)', () => {
  it.each([
    ['1250.50', 125050],
    ['10+5', 1500],
    ['10-4.5', 550],
    ['2+3*4', 1400], // * binds tighter than +
    ['10/4', 250],
    ['0.1+0.2', 30], // the float trap: exactly 0.30
    ['19.99*3', 5997],
    ['100/3', 3333], // rounds to the centavo
    ['200/3', 6667], // half away from zero
    ['12+', 1200], // a trailing operator is ignored
    ['12.', 1200],
  ])('%s -> %i', (expr, expected) => {
    expect(evaluate(expr)).toBe(expected)
  })

  it('percent: n% is n/100, but after + or - it is a percent of the running total', () => {
    expect(evaluate('50%')).toBe(50) // 0.50
    expect(evaluate('1500*10%')).toBe(15000) // 150.00
    expect(evaluate('1500+10%')).toBe(165000) // 1,650.00
    expect(evaluate('1500-10%')).toBe(135000) // 1,350.00
    expect(evaluate('100*2+10%')).toBe(22000) // 10% of 200
  })

  it('returns null for malformed input and division by zero', () => {
    expect(evaluate('')).toBeNull()
    expect(evaluate('+5')).toBeNull()
    expect(evaluate('5++5')).toBeNull()
    expect(evaluate('5/0')).toBeNull()
    expect(evaluate('.')).toBeNull()
    expect(evaluate('5%%')).toBeNull()
  })

  it('can go negative (the save check rejects it)', () => {
    expect(evaluate('5-10')).toBe(-500)
  })
})

describe('expressionToCentavos', () => {
  it('accepts plain amounts and expressions', () => {
    expect(expressionToCentavos('1250.5')).toBe(125050)
    expect(expressionToCentavos('450+120.5')).toBe(57050)
    expect(expressionToCentavos('900/3')).toBe(30000)
  })
  it('rejects zero, negative, empty and oversized results', () => {
    expect(expressionToCentavos('')).toBeNull()
    expect(expressionToCentavos('0')).toBeNull()
    expect(expressionToCentavos('5-5')).toBeNull()
    expect(expressionToCentavos('5-10')).toBeNull()
    expect(expressionToCentavos('99999999999*99999999999')).toBeNull()
  })
})

describe('pressCalcKey', () => {
  it('builds digits like the plain keypad', () => {
    expect(press(['1', '2', '.', '5'])).toBe('12.5')
    expect(press(['1', '2', '.', '5', '7'])).toBe('12.57') // sanitized to two decimals
    expect(press(['1', '.', '2', '3', '4'])).toBe('1.23')
    expect(press(['.'])).toBe('0.')
    expect(press(['0', '5'])).toBe('5')
    expect(press(['00'])).toBe('0')
    expect(press(['5', '00'])).toBe('500')
  })

  it('one decimal point per number, not per expression', () => {
    expect(press(['1', '.', '5', '+', '2', '.', '5'])).toBe('1.5+2.5')
    expect(press(['1', '.', '5', '.'])).toBe('1.5')
  })

  it('operators replace each other, never lead, never stack', () => {
    expect(press(['+'])).toBe('')
    expect(press(['5', '+', '-'])).toBe('5-')
    expect(press(['5', '*', '/'])).toBe('5/')
  })

  it('percent only straight after a number, and numbers cannot follow it', () => {
    expect(press(['%'])).toBe('')
    expect(press(['5', '+', '%'])).toBe('5+')
    expect(press(['1', '0', '%', '%'])).toBe('10%')
    expect(press(['1', '0', '%', '5'])).toBe('10%')
    expect(press(['1', '0', '%', '+', '5'])).toBe('10%+5')
  })

  it('= collapses to the result, or leaves an invalid expression alone', () => {
    expect(press(['1', '0', '+', '5', '='])).toBe('15')
    expect(press(['1', '0', '0', '/', '3', '='])).toBe('33.33')
    expect(press(['5', '/', '0', '='])).toBe('5/0')
    expect(press(['5', '-', '1', '0', '='])).toBe('5-10')
    expect(press(['5', '='])).toBe('5')
  })

  it('back and AC', () => {
    expect(press(['1', '2', '+', '3', 'back'])).toBe('12+')
    expect(press(['1', '2', '+', '3', 'AC'])).toBe('')
  })

  it('stops at the ceiling instead of growing forever', () => {
    expect(press(Array(14).fill('9'))).toHaveLength(11)
  })
})

describe('display helpers', () => {
  it('shows real operator glyphs', () => {
    expect(displayExpression('12.5*3-1/2')).toBe('12.5 × 3 − 1 ÷ 2')
    expect(displayExpression('1500+10%')).toBe('1500 + 10%')
  })
  it('hasOperator', () => {
    expect(hasOperator('12.5')).toBe(false)
    expect(hasOperator('12+')).toBe(true)
    expect(hasOperator('10%')).toBe(true)
  })
})
