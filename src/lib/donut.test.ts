import { describe, expect, it } from 'vitest'
import { arcPath, donutArcs } from './donut'

const deg = (rad: number) => (rad * 180) / Math.PI

describe('donutArcs', () => {
  it('splits the circle in proportion, leaving a 2px gap between parts', () => {
    const r = 76
    const arcs = donutArcs([50, 50], r)
    expect(arcs).toHaveLength(2)
    // each part spans 180 degrees minus the gap; the gap between them is 2px of arc at radius r
    const gapBetween = (arcs[1]!.start - arcs[0]!.end) * r
    expect(gapBetween).toBeCloseTo(2, 6)
    const wrapGap = (arcs[0]!.start + 2 * Math.PI - arcs[1]!.end) * r
    expect(wrapGap).toBeCloseTo(2, 6)
  })

  it('runs clockwise from 12 o\'clock, in the order given', () => {
    const arcs = donutArcs([75, 25], 76)
    expect(deg(arcs[0]!.start)).toBeGreaterThan(0)
    expect(deg(arcs[0]!.end)).toBeLessThan(270)
    expect(deg(arcs[1]!.start)).toBeGreaterThan(270)
    expect(deg(arcs[1]!.end)).toBeLessThan(360)
  })

  it('keeps a tiny part visible at the 2 degree minimum', () => {
    const arcs = donutArcs([99900, 5000000, 1], 76)
    const tiny = arcs[2]!
    expect(deg(tiny.end - tiny.start)).toBeCloseTo(2, 6)
  })

  it('returns nothing when there is nothing to split', () => {
    expect(donutArcs([], 76)).toEqual([])
    expect(donutArcs([0, 0], 76)).toEqual([])
  })
})

describe('arcPath', () => {
  it('starts at 12 o\'clock and sweeps clockwise', () => {
    expect(arcPath(88, 88, 76, { start: 0, end: Math.PI / 2 })).toBe('M 88.00 12.00 A 76 76 0 0 1 164.00 88.00')
  })
  it('uses the large-arc flag past half a turn', () => {
    expect(arcPath(88, 88, 76, { start: 0, end: Math.PI * 1.5 })).toContain('0 1 1')
  })
})
