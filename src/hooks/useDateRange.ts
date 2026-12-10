import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Transaction } from '../lib/types'
import type { DateBounds, DateRange } from '../lib/dateRange'
import { NO_RANGE, dataBounds, followAllTime, inOrder } from '../lib/dateRange'

/**
 * The date range in view, and the first and last days of `all` the rows loaded. The range starts as
 * the full span once there are rows, and a full-span ("All time") range follows the data as files
 * are added or removed (followAllTime). Any other range stays as the user chose it.
 *
 * `typed` is the range as set, for the From and To fields; `range` is it in order, for everything
 * else. They're kept apart so the fields don't trade days while one is typed: a year typed digit by
 * digit passes through year 2, before the other end.
 */
export function useDateRange(all: Transaction[]) {
  const [range, setRange] = useState<DateRange>(NO_RANGE)
  const ordered = useMemo(() => inOrder(range), [range])
  const { minDate, maxDate } = useMemo(() => dataBounds(all), [all])

  const boundsRef = useRef<DateBounds>({ minDate: '', maxDate: '' })
  useEffect(() => {
    const before = boundsRef.current
    boundsRef.current = { minDate, maxDate }
    const next = followAllTime(range, before, { minDate, maxDate })
    if (next !== range) setRange(next)
  }, [minDate, maxDate, range])

  // Stable, as setRange is: App's demo-reset and forget handlers list it as a dependency
  const clear = useCallback(() => setRange(NO_RANGE), [])
  return { range: ordered, typed: range, setRange, minDate, maxDate, clear }
}
