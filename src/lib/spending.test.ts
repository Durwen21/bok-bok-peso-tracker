import { describe, expect, it } from 'vitest'
import { categorySplit, dailyTotals, dayFlows, peakDay, type TxRow } from './spending'

const tx = (occurred_on: string, category_id: string, amount_centavos: number, kind: TxRow['kind'] = 'expense'): TxRow => ({
  occurred_on, category_id, kind, amount_centavos,
})
const name = (id: string) => ({ food: 'Food', bus: 'Transport', fees: 'Fees & Charges' } as Record<string, string>)[id] ?? id.toUpperCase()

describe('dailyTotals', () => {
  const rows = [tx('2026-11-16', 'food', 20000), tx('2026-11-16', 'bus', 5050), tx('2026-11-18', 'food', 100), tx('2026-11-16', 'sal', 9_000_000, 'income')]
  it('sums one kind per day and fills empty days with zero', () => {
    expect(dailyTotals(rows, 'expense', '2026-11-15', '2026-11-18')).toEqual([
      { date: '2026-11-15', centavos: 0 },
      { date: '2026-11-16', centavos: 25050 },
      { date: '2026-11-17', centavos: 0 },
      { date: '2026-11-18', centavos: 100 },
    ])
  })
  it('keeps income out of an expense series and the other way round', () => {
    expect(dailyTotals(rows, 'income', '2026-11-16', '2026-11-16')[0]!.centavos).toBe(9_000_000)
  })
  it('stays exact for amounts that floats would drift on', () => {
    const many = Array.from({ length: 10 }, () => tx('2026-11-16', 'food', 10)) // 10 x 0.10
    expect(dailyTotals(many, 'expense', '2026-11-16', '2026-11-16')[0]!.centavos).toBe(100)
  })
  it('a range that crosses a month end lists every date once', () => {
    expect(dailyTotals([], 'expense', '2026-11-29', '2026-12-02').map((d) => d.date)).toEqual(['2026-11-29', '2026-11-30', '2026-12-01', '2026-12-02'])
  })
})

describe('dayFlows (calendar)', () => {
  it('collects spent and earned per day and skips empty days', () => {
    const flows = dayFlows([tx('2026-11-16', 'food', 200), tx('2026-11-16', 'sal', 500, 'income'), tx('2026-11-17', 'food', 50)])
    expect(flows.get('2026-11-16')).toEqual({ spent: 200, earned: 500 })
    expect(flows.get('2026-11-17')).toEqual({ spent: 50, earned: 0 })
    expect(flows.has('2026-11-18')).toBe(false)
  })
})

describe('categorySplit', () => {
  it('returns null with nothing to split', () => {
    expect(categorySplit([], 'expense', '2026-11-01', '2026-11-30', name)).toBeNull()
    expect(categorySplit([tx('2026-12-01', 'food', 100)], 'expense', '2026-11-01', '2026-11-30', name)).toBeNull()
  })
  it('orders largest first, ties by name, and only counts the range', () => {
    const rows = [tx('2026-11-02', 'bus', 300), tx('2026-11-03', 'food', 300), tx('2026-11-04', 'food', 700), tx('2026-10-31', 'bus', 99999)]
    const s = categorySplit(rows, 'expense', '2026-11-01', '2026-11-30', name)!
    expect(s.total).toBe(1300)
    expect(s.parts.map((p) => [p.label, p.centavos])).toEqual([['Food', 1000], ['Transport', 300]])
    expect(s.parts.map((p) => p.percent)).toEqual([77, 23])
  })
  it('parts add up to the total', () => {
    const rows = ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((c, i) => tx('2026-11-05', c, (i + 1) * 111))
    const s = categorySplit(rows, 'expense', '2026-11-01', '2026-11-30', name)!
    expect(s.parts.reduce((t, p) => t + p.centavos, 0)).toBe(s.total)
  })
  it('folds everything past the fifth category into Others', () => {
    const rows = ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((c, i) => tx('2026-11-05', c, (i + 1) * 100))
    const s = categorySplit(rows, 'expense', '2026-11-01', '2026-11-30', name)!
    expect(s.parts).toHaveLength(6)
    const others = s.parts[5]!
    expect(others).toMatchObject({ label: 'Others', others: true, centavos: 100 + 200 })
    expect(others.categoryIds).toEqual(['b', 'a'])
    expect(s.parts[0]!.label).toBe('G')
  })
  it('five categories are all named, no Others', () => {
    const rows = ['a', 'b', 'c', 'd', 'e'].map((c) => tx('2026-11-05', c, 100))
    expect(categorySplit(rows, 'expense', '2026-11-01', '2026-11-30', name)!.parts.some((p) => p.others)).toBe(false)
  })
  it('a part under half a percent reads 0 so the UI can say "<1%"', () => {
    const s = categorySplit([tx('2026-11-05', 'food', 100_000), tx('2026-11-05', 'bus', 1)], 'expense', '2026-11-01', '2026-11-30', name)!
    expect(s.parts[1]).toMatchObject({ centavos: 1, percent: 0 })
  })
})

describe('peakDay', () => {
  it('finds the largest day, earliest on a tie, and null when all zero', () => {
    expect(peakDay([{ date: 'a', centavos: 5 }, { date: 'b', centavos: 9 }, { date: 'c', centavos: 9 }])?.date).toBe('b')
    expect(peakDay([{ date: 'a', centavos: 0 }])).toBeNull()
  })
})
