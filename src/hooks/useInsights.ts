import { useMemo } from 'react'
import type { Transaction } from '../lib/types'
import type { DateRange } from '../lib/dateRange'
import { detectAnomalies } from '../lib/anomaly'
import { detectRecurring } from '../lib/recurring'

interface InsightsInput {
  /** The chosen person's rows over every date: the history the view is compared with */
  history: Transaction[]
  /** Those rows in the date range */
  rows: Transaction[]
  range: DateRange
  overrides: Record<string, string>
  /** Whether any row is categorized yet: until then nothing is looked for */
  categorized: boolean
}

/**
 * The categories whose spending in view stands out from their history, and the recurring payments:
 * null until a row is categorized, as none are looked for until then. Both are by spending
 * category, whichever view the chart shows, as the tabs they're in are.
 */
export function useInsights({ history, rows, range, overrides, categorized }: InsightsInput) {
  const anomalies = useMemo(
    () => (categorized ? detectAnomalies(history, rows, range, overrides) : []),
    [categorized, history, rows, range, overrides],
  )

  // Recurring detection runs over all history (not the date-filtered view) so cadence
  // patterns aren't broken by a narrowed range — category overrides are applied first so
  // the merchant list reflects the same category labels the user sees elsewhere.
  const recurring = useMemo(() => {
    if (!categorized) return null
    const withOverrides = history.map((tx) => ({
      ...tx,
      category: overrides[tx.id] ?? tx.category,
    }))
    return detectRecurring(withOverrides)
  }, [categorized, history, overrides])

  return { anomalies, recurring }
}
