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

/** The rows on the range's days, both ends included, or all of them while it isn't set. Each row
 *  is compared by its day, named as dataBounds names it */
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
