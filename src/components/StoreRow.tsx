import type { Store } from '../lib/unsorted'
import { EXPENSE_CATEGORIES } from '../lib/types'
import { formatMoney } from '../lib/money'

/** What a store can be given: the spending categories, or not spending at all */
const PICKS: { value: string; label: string }[] = [
  ...[...EXPENSE_CATEGORIES].map((category) => ({ value: category, label: category })),
  { value: 'Transfer', label: 'Not spending (money between my accounts)' },
]

interface StoreRowProps {
  store: Store
  /** The category its purchases show now, if they're sorted */
  category?: string
  /** Whether that's the user's own pick for the store, which "Not sorted yet" takes back */
  picked: boolean
  /** A category for every purchase there, or null to take the pick back */
  onPick: (category: string | null) => void
}

/** One store not sorted yet: what was spent there, and a category for it */
export function StoreRow({ store, category, picked, onPick }: StoreRowProps) {
  const purchases = `${store.count} ${store.count === 1 ? 'purchase' : 'purchases'}, ${formatMoney(store.amount, { cents: true })}`
  return (
    <li className="store-row">
      <div className="store-row__text">
        <span className="store-row__name">{store.name}</span>
        <span className="store-row__meta">{purchases}</span>
      </div>
      <span className={`store-row__pick${category ? ' store-row__pick--done' : ''}`}>
        {category && (
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"
            strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="m5 12 5 5 9-10" />
          </svg>
        )}
        <select
          className="store-row__select"
          aria-label={`Category for ${store.name}`}
          value={category ?? ''}
          onChange={(e) => onPick(e.target.value === '' ? null : e.target.value)}
        >
          {/* Unsorted, it asks for a pick; picked, it can be taken back; sorted by Claude, it can only change */}
          {!category && <option value="">Choose a category</option>}
          {picked && <option value="">Not sorted yet</option>}
          {category && !PICKS.some((p) => p.value === category) && <option value={category}>{category}</option>}
          {PICKS.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
        </select>
      </span>
    </li>
  )
}
