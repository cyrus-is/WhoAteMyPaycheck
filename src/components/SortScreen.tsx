import { useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import type { Transaction } from '../lib/types'
import type { Store } from '../lib/unsorted'
import { unsortedStores, unsortedSummary } from '../lib/unsorted'
import { displayCategory, UNSORTED } from '../lib/classification'
import { StoreRow } from './StoreRow'

/** Stores listed at first, and added by each "Show more" */
const FIRST = 10
const MORE = 20

interface SortScreenProps {
  /** The rows in view: the chosen period and person's */
  rows: Transaction[]
  overrides: Record<string, string>
  /** Whether a store's pick is kept for later visits: not in the example, nor when storage is refused */
  kept: boolean
  /** A category for every purchase at the store, or null to take the pick back */
  onPick: (store: Store, category: string | null) => void
  onDone: () => void
  /** The optional card for letting Claude sort them */
  ai?: ReactNode
}

/**
 * "Sort what's left": the stores whose purchases in view aren't sorted yet, the most spent at
 * first, each with a category to pick. It lists the stores it opened with, so one just sorted stays,
 * with its check, until Done; the bar above shows how much is sorted as it goes.
 */
export function SortScreen({ rows, overrides, kept, onPick, onDone, ai }: SortScreenProps) {
  const [stores] = useState(() => unsortedStores(rows, overrides))
  const [shown, setShown] = useState(FIRST)
  const { sortedPercent } = unsortedSummary(rows, overrides)
  const byId = useMemo(() => new Map(rows.map((tx) => [tx.id, tx])), [rows])
  const heading = useRef<HTMLHeadingElement>(null)

  // Opened from a button or the chart, further down: the screen starts at its top
  useEffect(() => heading.current?.focus(), [])

  const more = stores.length - shown
  return (
    <section className="sort-screen" aria-labelledby="sort-screen-title">
      <h2 className="sort-screen__title" id="sort-screen-title" ref={heading} tabIndex={-1}>Sort what&apos;s left</h2>
      <div className="sort-screen__progress">
        <div className="sort-screen__bar"><div className="sort-screen__bar-fill" style={{ width: `${sortedPercent}%` }} /></div>
        <span>{sortedPercent}% of your spending sorted</span>
      </div>

      {ai}

      <p className="sort-screen__hint">
        {ai ? 'Or pick' : 'Pick'} a category for each store. It applies to every purchase there,{' '}
        {kept ? 'now and next time.' : 'for this visit only.'}
      </p>
      <ul className="sort-screen__stores">
        {stores.slice(0, shown).map((store) => {
          const row = byId.get(store.sampleId)
          const category = row ? displayCategory(row, overrides) : undefined
          return (
            <StoreRow
              key={store.merchant}
              store={store}
              category={category === UNSORTED ? undefined : category}
              picked={overrides[store.sampleId] !== undefined}
              onPick={(picked) => onPick(store, picked)}
            />
          )
        })}
      </ul>
      {more > 0 && (
        <button className="sort-screen__more" onClick={() => setShown((n) => n + MORE)}>
          Show {Math.min(more, MORE)} more {Math.min(more, MORE) === 1 ? 'store' : 'stores'}
        </button>
      )}

      <div className="sort-screen__foot">
        <button className="sort-screen__done" onClick={onDone}>Done for now</button>
      </div>
    </section>
  )
}
