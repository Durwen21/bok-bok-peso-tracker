// Quick-add calculator. Integer centavos only: every number is parsed to
// centavos, every operation is BigInt math, and each result rounds half away from zero to a centavo.
// The expression is stored as plain ASCII: digits, '.', '+', '-', '*', '/', '%'.

import { centavosToInput, MAX_CENTAVOS, sanitizeAmountInput } from './money'

const OPS = '+-*/'
const MAX_EXPR_LENGTH = 48
const MAX_INT_DIGITS = 11 // ₱99,999,999,999.99 is the ceiling (MAX_CENTAVOS)

export type CalcKey =
  | '0' | '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9'
  | '00' | '.' | 'back' | 'AC' | '=' | '+' | '-' | '*' | '/' | '%'

type Tok = { k: 'num'; v: bigint; pct: boolean } | { k: 'op'; v: string }

/** True when the text holds an operator, i.e. it needs evaluating instead of plain parsing. */
export function hasOperator(expr: string): boolean {
  return /[+\-*/%]/.test(expr)
}

/** "12.5" -> 1250n. Accepts "12." and ".5". No more than two decimals (the keypad guarantees it). */
function looseCentavos(text: string): bigint | null {
  const parts = text.split('.')
  if (parts.length > 2) return null
  const pesos = parts[0] ?? ''
  const frac = parts[1] ?? ''
  if (pesos === '' && frac === '') return null
  if (frac.length > 2) return null
  return BigInt(pesos || '0') * 100n + BigInt(frac.padEnd(2, '0') || '0')
}

function tokenize(expr: string): Tok[] | null {
  const toks: Tok[] = []
  let i = 0
  while (i < expr.length) {
    const ch = expr[i]!
    if ((ch >= '0' && ch <= '9') || ch === '.') {
      let j = i
      while (j < expr.length && ((expr[j]! >= '0' && expr[j]! <= '9') || expr[j] === '.')) j++
      const v = looseCentavos(expr.slice(i, j))
      if (v === null) return null
      const pct = expr[j] === '%'
      toks.push({ k: 'num', v, pct })
      i = pct ? j + 1 : j
    } else if (OPS.includes(ch)) {
      toks.push({ k: 'op', v: ch })
      i++
    } else {
      return null
    }
  }
  return toks
}

/** a / b rounded half away from zero. b must not be 0. */
function roundDiv(a: bigint, b: bigint): bigint {
  const neg = a < 0n !== b < 0n
  const aa = a < 0n ? -a : a
  const bb = b < 0n ? -b : b
  const q = (2n * aa + bb) / (2n * bb)
  return neg ? -q : q
}

/**
 * Evaluates an expression to signed integer centavos, or null when it is malformed, divides by
 * zero, or leaves the safe range. A trailing operator is ignored ("12+" is 12).
 *
 *   x and / bind tighter than + and -.
 *   n%  is n / 100, except directly after + or -, where it is n percent of the running total
 *       to its left ("1500+10%" is 1,650).
 */
export function evaluate(expr: string): number | null {
  const toks = tokenize(expr)
  if (!toks) return null
  while (toks.length > 0 && toks[toks.length - 1]!.k === 'op') toks.pop()
  if (toks.length === 0) return null

  // Must alternate num op num op ... num.
  for (let i = 0; i < toks.length; i++) if (toks[i]!.k !== (i % 2 === 0 ? 'num' : 'op')) return null

  // Split into additive terms; each term is a chain of factors joined by * and /.
  type Term = { sign: bigint; first: Extract<Tok, { k: 'num' }>; rest: { op: string; n: Extract<Tok, { k: 'num' }> }[] }
  const terms: Term[] = []
  let sign = 1n
  let current: Term | null = null
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i]!
    if (t.k === 'num') {
      if (current === null) {
        current = { sign, first: t, rest: [] }
        terms.push(current)
      }
    } else if (t.v === '+' || t.v === '-') {
      sign = t.v === '+' ? 1n : -1n
      current = null
    } else {
      const next = toks[i + 1]
      if (!current || !next || next.k !== 'num') return null
      current.rest.push({ op: t.v, n: next })
      i++
    }
  }

  let total = 0n
  for (let idx = 0; idx < terms.length; idx++) {
    const term = terms[idx]!
    let value: bigint
    if (idx > 0 && term.rest.length === 0 && term.first.pct) {
      // "+ 10%": 10 percent of everything to the left. 10% is 1000 here (10.00 in centavos).
      value = roundDiv(total * term.first.v, 10000n)
    } else {
      value = term.first.pct ? roundDiv(term.first.v, 100n) : term.first.v
      for (const { op, n } of term.rest) {
        const b = n.pct ? roundDiv(n.v, 100n) : n.v
        if (op === '*') value = roundDiv(value * b, 100n)
        else {
          if (b === 0n) return null
          value = roundDiv(value * 100n, b)
        }
      }
    }
    total += term.sign * value
  }

  const out = Number(total)
  return Number.isSafeInteger(out) ? out : null
}

/** The amount a quick-add save would record: a plain amount or an expression's result. > 0 and within the ceiling. */
export function expressionToCentavos(expr: string): number | null {
  const v = evaluate(expr)
  return v !== null && v > 0 && v <= MAX_CENTAVOS ? v : null
}

/** Typed expression -> what the amount field shows: real operator glyphs with spaces. */
export function displayExpression(expr: string): string {
  return expr.replace(/[+\-*/]/g, (op) => ` ${op === '*' ? '×' : op === '/' ? '÷' : op === '-' ? '−' : '+'} `)
}

/** One keypad press -> next expression. Impossible presses return the expression unchanged. */
export function pressCalcKey(expr: string, key: string): string {
  if (key === 'AC') return ''
  if (key === 'back') return expr.slice(0, -1)

  if (key === '=') {
    if (!hasOperator(expr)) return expr
    const v = evaluate(expr)
    return v !== null && v > 0 && v <= MAX_CENTAVOS ? centavosToInput(v) : expr
  }

  if (OPS.includes(key)) {
    if (expr === '') return expr
    const last = expr[expr.length - 1]!
    if (OPS.includes(last)) return expr.slice(0, -1) + key // replace, don't stack
    return expr.length + 1 > MAX_EXPR_LENGTH ? expr : expr + key
  }

  if (key === '%') {
    // Only straight after a number, and once per number.
    return /[0-9.]$/.test(expr) && expr.length + 1 <= MAX_EXPR_LENGTH ? expr + key : expr
  }

  // digits, '00', '.'
  const seg = /[0-9.]*$/.exec(expr)![0]
  const head = expr.slice(0, expr.length - seg.length)
  if (head.endsWith('%')) return expr // a number cannot follow % directly
  const next = sanitizeAmountInput(seg + key)
  if ((next.split('.')[0] ?? '').length > MAX_INT_DIGITS) return expr
  const out = head + next
  return out.length > MAX_EXPR_LENGTH ? expr : out
}
