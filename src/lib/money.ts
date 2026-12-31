// Money is always integer centavos. No floats anywhere in this file.

export const MAX_CENTAVOS = 99_999_999_999_99 // ₱99,999,999,999.99, well inside Number.MAX_SAFE_INTEGER

/** Sanitize free text typed into an amount field: digits and one '.', max 2 decimals. */
export function sanitizeAmountInput(raw: string): string {
  let out = ''
  let seenDot = false
  let decimals = 0
  for (const ch of raw.replace(/,/g, '')) {
    if (ch >= '0' && ch <= '9') {
      if (seenDot) {
        if (decimals >= 2) continue
        decimals++
      }
      out += ch
    } else if (ch === '.' && !seenDot) {
      seenDot = true
      out += out === '' ? '0.' : '.'
    }
  }
  // collapse leading zeros: "007" -> "7", but keep "0." and "0"
  return out.replace(/^0+(?=\d)/, '')
}

/** Keypad press -> next input string. Keys: '0'-'9', '.', 'back'. */
export function pressKey(current: string, key: string): string {
  if (key === 'back') return current.slice(0, -1)
  return sanitizeAmountInput(current + key)
}

/**
 * "1250.5" -> 125050. Returns null for empty, unparseable, zero or oversized input
 * (a transaction amount must be > 0). Integer math only.
 */
export function parseAmountToCentavos(input: string): number | null {
  const s = sanitizeAmountInput(input)
  if (s === '' || s === '.') return null
  const [pesos = '0', frac = ''] = s.split('.')
  const centavos = Number(pesos) * 100 + Number(frac.padEnd(2, '0') || '0')
  if (!Number.isSafeInteger(centavos) || centavos <= 0 || centavos > MAX_CENTAVOS) return null
  return centavos
}

/** 125050 -> "1250.5", 125000 -> "1250". For pre-filling an amount field when editing. */
export function centavosToInput(centavos: number): string {
  const abs = Math.abs(Math.trunc(centavos))
  const pesos = Math.floor(abs / 100)
  const cents = abs % 100
  if (cents === 0) return String(pesos)
  return `${pesos}.${String(cents).padStart(2, '0').replace(/0$/, '')}`
}

export interface MoneyParts {
  negative: boolean
  /** whole pesos with en-PH grouping, e.g. "1,250" */
  peso: string
  /** always two digits, e.g. "50" */
  centavo: string
}

const pesoFormat = new Intl.NumberFormat('en-PH', { maximumFractionDigits: 0, useGrouping: true })

export function moneyParts(centavos: number): MoneyParts {
  const abs = Math.abs(Math.trunc(centavos))
  const pesos = Math.floor(abs / 100)
  const cents = abs % 100
  return {
    negative: centavos < 0,
    peso: pesoFormat.format(pesos),
    centavo: String(cents).padStart(2, '0'),
  }
}

/** Plain-text amount, e.g. "−₱1,250.50". Uses the true minus sign (U+2212). */
export function formatMoney(centavos: number, opts: { sign?: 'auto' | 'always' | 'never' } = {}): string {
  const { negative, peso, centavo } = moneyParts(centavos)
  const mode = opts.sign ?? 'auto'
  const prefix = negative && mode !== 'never' ? '−' : !negative && mode === 'always' && centavos !== 0 ? '+' : ''
  return `${prefix}₱${peso}.${centavo}`
}

/** Spoken form for screen readers, e.g. "1,250 pesos and 50 centavos". */
export function spokenMoney(centavos: number): string {
  const { peso, centavo } = moneyParts(centavos)
  const c = Number(centavo)
  const pesoNum = Number(peso.replace(/,/g, ''))
  const pesoWord = pesoNum === 1 ? 'peso' : 'pesos'
  if (c === 0) return `${peso} ${pesoWord}`
  return `${peso} ${pesoWord} and ${c} ${c === 1 ? 'centavo' : 'centavos'}`
}
