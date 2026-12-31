import { describe, expect, it } from 'vitest'
import { addDays, addMonths, calendarWeeks, chartWindow, eachDay, formatDayHeading, monthOf, parseISODate, periodOf, rangeOf, todayISO, toISODate } from './dates'

describe('chartWindow (Home charts)', () => {
  it('Today draws the last seven days ending today', () => {
    expect(chartWindow('day', new Date(2026, 10, 16))).toEqual({ from: '2026-11-10', to: '2026-11-16', label: 'Last 7 days' })
  })
  it('Week and Month draw the whole range', () => {
    expect(chartWindow('week', new Date(2026, 10, 18))).toMatchObject({ from: '2026-11-16', to: '2026-11-22' })
    expect(chartWindow('month', new Date(2026, 10, 18))).toMatchObject({ from: '2026-11-01', to: '2026-11-30' })
  })
  it('the last seven days can cross a month boundary', () => {
    expect(chartWindow('day', new Date(2026, 11, 2)).from).toBe('2026-11-26')
  })
})

describe('day and month helpers', () => {
  it('addDays crosses months and years', () => {
    expect(addDays('2026-11-30', 1)).toBe('2026-12-01')
    expect(addDays('2026-01-01', -1)).toBe('2025-12-31')
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29')
  })
  it('eachDay is inclusive and empty when reversed', () => {
    expect(eachDay('2026-11-16', '2026-11-18')).toEqual(['2026-11-16', '2026-11-17', '2026-11-18'])
    expect(eachDay('2026-11-16', '2026-11-16')).toEqual(['2026-11-16'])
    expect(eachDay('2026-11-17', '2026-11-16')).toEqual([])
  })
  it('addMonths lands on the first of the month, across a year end', () => {
    expect(addMonths('2026-11-16', 1)).toBe('2026-12-01')
    expect(addMonths('2026-12-31', 1)).toBe('2027-01-01')
    expect(addMonths('2026-01-31', -1)).toBe('2025-12-01')
    expect(addMonths('2026-03-31', 1)).toBe('2026-04-01') // 31 -> April has no 31st, still April
    expect(monthOf('2026-02-10')).toMatchObject({ from: '2026-02-01', to: '2026-02-28' })
  })
})

describe('calendarWeeks (History calendar)', () => {
  it('starts on Monday and pads with null', () => {
    // Nov 2026: the 1st is a Sunday, so six padding cells come before it.
    const weeks = calendarWeeks('2026-11-16')
    expect(weeks[0]).toEqual([null, null, null, null, null, null, '2026-11-01'])
    expect(weeks.every((w) => w.length === 7)).toBe(true)
    expect(weeks.flat().filter(Boolean)).toHaveLength(30)
    expect(weeks.at(-1)!.at(-1)).toBeNull() // Nov 30 is a Monday
  })
  it('a month starting on Monday has no leading padding', () => {
    // 2026-06-01 is a Monday
    expect(calendarWeeks('2026-06-10')[0]![0]).toBe('2026-06-01')
  })
})

describe('rangeOf (Home Today / This week / This month)', () => {
  it('day is just that date', () => {
    expect(rangeOf('day', new Date(2026, 10, 16, 23, 59))).toEqual({ from: '2026-11-16', to: '2026-11-16', label: 'Today' })
  })
  it('month is the calendar month', () => {
    expect(rangeOf('month', new Date(2026, 10, 16))).toEqual({ from: '2026-11-01', to: '2026-11-30', label: 'This month' })
  })
  it('week runs Monday to Sunday', () => {
    // 2026-11-16 is a Monday
    expect(rangeOf('week', new Date(2026, 10, 16))).toMatchObject({ from: '2026-11-16', to: '2026-11-22' })
    expect(rangeOf('week', new Date(2026, 10, 22))).toMatchObject({ from: '2026-11-16', to: '2026-11-22' }) // Sunday stays in the week
    expect(rangeOf('week', new Date(2026, 10, 14))).toMatchObject({ from: '2026-11-09', to: '2026-11-15' }) // Saturday before
  })
  it('a week can cross a month and a year boundary', () => {
    expect(rangeOf('week', new Date(2026, 11, 2))).toMatchObject({ from: '2026-11-30', to: '2026-12-06' })
    expect(rangeOf('week', new Date(2027, 0, 1))).toMatchObject({ from: '2026-12-28', to: '2027-01-03' })
    expect(rangeOf('week', new Date(2026, 10, 16)).label).toBe('This week')
  })
})

describe('periodOf (calendar month)', () => {
  it('spans the 1st to the last day', () => {
    expect(periodOf(new Date(2026, 10, 16))).toMatchObject({ from: '2026-11-01', to: '2026-11-30', label: 'November 2026' })
  })
  it('handles leap-year February and 31-day months', () => {
    expect(periodOf(new Date(2028, 1, 10)).to).toBe('2028-02-29')
    expect(periodOf(new Date(2026, 0, 31)).to).toBe('2026-01-31')
  })
})

describe('local dates', () => {
  it('does not shift across the UTC boundary', () => {
    // 11:30pm local on Nov 30 must stay Nov 30
    expect(todayISO(new Date(2026, 10, 30, 23, 30))).toBe('2026-11-30')
    expect(toISODate(parseISODate('2026-11-01'))).toBe('2026-11-01')
  })
  it('labels today and yesterday', () => {
    expect(formatDayHeading('2026-11-16', '2026-11-16')).toMatch(/^Today,/)
    expect(formatDayHeading('2026-11-15', '2026-11-16')).toMatch(/^Yesterday,/)
    expect(formatDayHeading('2026-11-10', '2026-11-16')).not.toMatch(/^(Today|Yesterday)/)
  })
})
