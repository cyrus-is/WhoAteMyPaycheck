import { useCallback, useState } from 'react'

const STORAGE_KEY = 'whoatemypaycheck:hidden-categories'

/** The spending categories hidden from the chart, kept in localStorage between visits */
export function useHiddenCategories(): [Set<string>, (next: Set<string>) => void] {
  const [hidden, setHidden] = useState<Set<string>>(() => {
    try {
      const stored = localStorage.getItem(STORAGE_KEY)
      return stored ? new Set(JSON.parse(stored)) : new Set()
    } catch { return new Set() }
  })

  const change = useCallback((next: Set<string>) => {
    setHidden(next)
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify([...next]))
    } catch { /* ignore */ }
  }, [])

  return [hidden, change]
}
