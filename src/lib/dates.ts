// Dates are plain calendar dates ('YYYY-MM-DD'), never UTC-shifted timestamps.
// The Period is one calendar month.

const pad = (n: number) => String(n).padStart(2, '0')

export function toISODate(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

export function todayISO(now: Date = new Date()): string {
  return toISODate(now)
}

export interface Period {
  from: string
  to: string
  label: string
}

export function periodOf(date: Date = new Date()): Period {
  const y = date.getFullYear()
  const m = date.getMonth()
  const last = new Date(y, m + 1, 0).getDate()
  return {
    from: `${y}-${pad(m + 1)}-01`,
    to: `${y}-${pad(m + 1)}-${pad(last)}`,
    label: new Intl.DateTimeFormat('en-PH', { month: 'long', year: 'numeric' }).format(date),
  }
}

export type RangeKind = 'day' | 'week' | 'month'

export interface DateRange {
  from: string
  to: string
  label: string
}

/**
 * The window behind Home's Today / This week / This month switch.
 * Display ranges only; the Period stays one calendar month. A week runs Monday to Sunday.
 */
export function rangeOf(kind: RangeKind, date: Date = new Date()): DateRange {
  if (kind === 'month') {
    const p = periodOf(date)
    return { from: p.from, to: p.to, label: 'This month' }
  }
  if (kind === 'day') {
    const d = toISODate(date)
    return { from: d, to: d, label: 'Today' }
  }
  const sinceMonday = (date.getDay() + 6) % 7
  const monday = new Date(date.getFullYear(), date.getMonth(), date.getDate() - sinceMonday)
  const sunday = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 6)
  return { from: toISODate(monday), to: toISODate(sunday), label: 'This week' }
}

/** Parse 'YYYY-MM-DD' as a local date (avoids the UTC off-by-one of new Date(str)). */
export function parseISODate(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(y!, m! - 1, d!)
}

export function addDays(iso: string, n: number): string {
  const d = parseISODate(iso)
  return toISODate(new Date(d.getFullYear(), d.getMonth(), d.getDate() + n))
}

/** Every date from `from` to `to`, inclusive. Empty when `to` is before `from`. */
export function eachDay(from: string, to: string): string[] {
  const days: string[] = []
  for (let d = from; d <= to; d = addDays(d, 1)) days.push(d)
  return days
}

/** The calendar month that contains `iso`. */
export function monthOf(iso: string): Period {
  return periodOf(parseISODate(iso))
}

/** The first day of the month `n` months from the one containing `iso`. */
export function addMonths(iso: string, n: number): string {
  const d = parseISODate(iso)
  return toISODate(new Date(d.getFullYear(), d.getMonth() + n, 1))
}

/**
 * The days a chart on Home draws for each switch position. Today shows the last seven days ending
 * today, so one day still has something to be compared with; This week and This month show the
 * whole range. Display window only: the Period stays one calendar month.
 */
export function chartWindow(kind: RangeKind, date: Date = new Date()): DateRange {
  if (kind !== 'day') return rangeOf(kind, date)
  const today = toISODate(date)
  return { from: addDays(today, -6), to: today, label: 'Last 7 days' }
}

/** Weeks (Monday first) of the month holding `iso`; days outside the month are null padding. */
export function calendarWeeks(iso: string): (string | null)[][] {
  const { from, to } = monthOf(iso)
  const lead = (parseISODate(from).getDay() + 6) % 7
  const cells: (string | null)[] = [...Array<null>(lead).fill(null), ...eachDay(from, to)]
  while (cells.length % 7 !== 0) cells.push(null)
  const weeks: (string | null)[][] = []
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7))
  return weeks
}

export function formatDayHeading(iso: string, today: string = todayISO()): string {
  const d = parseISODate(iso)
  const base = new Intl.DateTimeFormat('en-PH', { weekday: 'long', day: 'numeric', month: 'long' }).format(d)
  if (iso === today) return `Today, ${base}`
  const y = parseISODate(today)
  y.setDate(y.getDate() - 1)
  if (iso === toISODate(y)) return `Yesterday, ${base}`
  return base
}

/** "Mon 16 Nov" */
export function formatDayShort(iso: string): string {
  return new Intl.DateTimeFormat('en-PH', { weekday: 'short', day: 'numeric', month: 'short' }).format(parseISODate(iso))
}

/** "M" for Monday; the single-letter axis label under a bar. */
export function weekdayInitial(iso: string): string {
  return new Intl.DateTimeFormat('en-PH', { weekday: 'narrow' }).format(parseISODate(iso))
}

export function formatShortDate(iso: string): string {
  return new Intl.DateTimeFormat('en-PH', { day: 'numeric', month: 'short' }).format(parseISODate(iso))
}

/** ISO weekday of a date: 1 = Monday … 7 = Sunday. */
export function isoWeekday(iso: string): number {
  const d = parseISODate(iso).getDay()
  return d === 0 ? 7 : d
}

/** Every date in [from, to] that falls on `weekday` (1 = Monday … 7 = Sunday). */
export function datesOnWeekday(span: { from: string; to: string }, weekday: number): string[] {
  return eachDay(span.from, span.to).filter((d) => isoWeekday(d) === weekday)
}

/** The day of the month, but never past the month's last day: 31 in November is the 30th. */
export function clampDayInMonth(periodStart: string, day: number): string {
  const { from, to } = monthOf(periodStart)
  const last = Number(to.slice(8))
  return `${from.slice(0, 8)}${String(Math.min(Math.max(day, 1), last)).padStart(2, '0')}`
}

/** "Thursday" for 4. */
export function weekdayName(weekday: number): string {
  // 2026-11-02 is a Monday
  return new Intl.DateTimeFormat('en-PH', { weekday: 'long' }).format(parseISODate(addDays('2026-11-02', weekday - 1)))
}
