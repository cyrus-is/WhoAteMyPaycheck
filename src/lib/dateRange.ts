import type { Transaction } from './types'
import { localIso } from './spending'

/** A span of calendar days, both ends included, as YYYY-MM-DD; empty strings while it isn't set */
export interface DateRange {
  start: string
  end: string
}

/** The data's first and last calendar days, as YYYY-MM-DD; empty strings with no data */
export interface DateBounds {
  minDate: string
  maxDate: string
}

export const NO_RANGE: DateRange = { start: '', end: '' }

/**
 * The first and last days with rows. A row's date is its day's local midnight (parser.ts reads
 * days, not instants), so the days are named in local time: in UTC, a zone east of it would name
 * the day before.
 */
export function dataBounds(rows: Transaction[]): DateBounds {
  if (rows.length === 0) return { minDate: '', maxDate: '' }
  let first = rows[0].date
  let last = first
  for (const tx of rows) {
    if (tx.date < first) first = tx.date
    if (tx.date > last) last = tx.date
  }
  return { minDate: localIso(first), maxDate: localIso(last) }
}

/** The range with its first day first: From and To can be typed the wrong way round */
export function inOrder(range: DateRange): DateRange {
  return range.start && range.end && range.start > range.end ? { start: range.end, end: range.start } : range
}

/** The days a range shows, as inRange reads it once in order: all of the data's while either end is empty */
export function shownDays(range: DateRange, minDate: string, maxDate: string): DateRange {
  return range.start && range.end ? inOrder(range) : { start: minDate, end: maxDate }
}

/** The rows on the range's days, both ends included, or all of them while either end is empty.
 *  Each row is compared by its day, named as dataBounds names it */
export function inRange(rows: Transaction[], range: DateRange): Transaction[] {
  if (!range.start || !range.end) return rows
  return rows.filter((tx) => {
    const day = localIso(tx.date)
    return day >= range.start && day <= range.end
  })
}

/**
 * The range to show once the data's days move from `before` to `after`. A range that isn't set, or
 * that was the data's full span ("All time"), becomes the new full span: it never runs past the
 * data or misses a new file's rows. Any other range stays as the user chose it. Returns `range`
 * itself when it needn't change.
 */
export function followAllTime(range: DateRange, before: DateBounds, after: DateBounds): DateRange {
  if (!after.minDate || !after.maxDate) return range
  const wasAllTime = !before.minDate || !range.start ||
    (range.start === before.minDate && range.end === before.maxDate)
  if (!wasAllTime || (range.start === after.minDate && range.end === after.maxDate)) return range
  return { start: after.minDate, end: after.maxDate }
}

/** The period picker's quick picks: all the data, or its last 12, 3 or 1 whole months */
export type Preset = 'all' | 'year' | '3mo' | '1mo'

/** In the order they're offered. All time comes first, so it's the one named when two give the same days */
export const PRESETS: Preset[] = ['all', 'year', '3mo', '1mo']

const PRESET_MONTHS: Record<Exclude<Preset, 'all'>, number> = { year: 12, '3mo': 3, '1mo': 1 }

/**
 * The last day of the data's last whole month: the month of its last day (maxDate) when that day
 * ends the month, else the month before. Presets count back from it, not from today, so a file
 * from years ago still gets useful ranges rather than an empty chart.
 */
function lastWholeMonthEnd(maxDate: string): Date {
  const [year, month, day] = maxDate.split('-').map(Number)
  // Day 0 of the next month is this month's last day
  const monthEnd = new Date(year, month, 0)
  return day >= monthEnd.getDate() ? monthEnd : new Date(year, month - 1, 0)
}

/**
 * A preset's days: all of the data's (minDate to maxDate), or the last 12, 3 or 1 whole months
 * up to the data's last whole month (lastWholeMonthEnd)
 */
export function presetRange(preset: Preset, minDate: string, maxDate: string): DateRange {
  if (preset === 'all') return { start: minDate, end: maxDate }
  const end = lastWholeMonthEnd(maxDate)
  const start = new Date(end.getFullYear(), end.getMonth() - PRESET_MONTHS[preset] + 1, 1)
  return { start: localIso(start), end: localIso(end) }
}

/** The preset whose days the range is, if one is */
export function activePreset(range: DateRange, minDate: string, maxDate: string): Preset | null {
  return PRESETS.find((preset) => {
    const days = presetRange(preset, minDate, maxDate)
    return days.start === range.start && days.end === range.end
  }) ?? null
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** "Mar 31" for a YYYY-MM-DD day */
function dayLabel(day: string): string {
  const [, month, date] = day.split('-')
  return `${MONTHS[Number(month) - 1]} ${Number(date)}`
}

/**
 * Two YYYY-MM-DD days, first and last, as a reader says them: "Jan 1 to Mar 31, 2026",
 * "Dec 1, 2025 to Mar 31, 2026", or "Mar 31, 2026" for one day. Given the year the reader already
 * has, as a heading above it names (`knownYear`, "2026"), days within it leave the year out:
 * "Jan 1 to Mar 31".
 */
export function rangeLabel(first: string, last: string, knownYear?: string): string {
  const firstYear = first.slice(0, 4)
  const lastYear = last.slice(0, 4)
  const days = first === last ? dayLabel(first) : `${dayLabel(first)} to ${dayLabel(last)}`
  if (firstYear === lastYear) return firstYear === knownYear ? days : `${days}, ${lastYear}`
  return `${dayLabel(first)}, ${firstYear} to ${dayLabel(last)}, ${lastYear}`
}
