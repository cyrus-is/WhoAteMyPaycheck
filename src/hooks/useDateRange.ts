import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Transaction } from '../lib/types'
import type { DateBounds, DateRange } from '../lib/dateRange'
import { NO_RANGE, dataBounds, followAllTime } from '../lib/dateRange'

/**
 * The date range in view, and the first and last days of `all` the rows loaded. The range starts as
 * the full span once there are rows, and a full-span ("All time") range follows the data as files
 * are added or removed (followAllTime). Any other range stays as the user chose it.
 */
export function useDateRange(all: Transaction[]) {
  const [range, setRange] = useState<DateRange>(NO_RANGE)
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
  return { range, setRange, minDate, maxDate, clear }
}
