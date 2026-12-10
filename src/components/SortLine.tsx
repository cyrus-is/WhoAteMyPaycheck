import { formatMoney } from '../lib/money'

interface SortLineProps {
  /** What the purchases not sorted yet add up to */
  amount: number
  count: number
  /** How much of what went out is sorted, by dollars */
  sortedPercent: number
  onSort: () => void
}

/** What isn't sorted yet in the rows in view, with the way to sort it */
export function SortLine({ amount, count, sortedPercent, onSort }: SortLineProps) {
  return (
    <div className="sort-line">
      <p className="sort-line__text">
        <strong>
          Not sorted yet: {formatMoney(amount, { cents: false })}
          <span className="sort-line__count"> in {count} {count === 1 ? 'purchase' : 'purchases'}.</span>
        </strong>{' '}
        <span className="sort-line__share">{sortedPercent}% of your spending is sorted.</span>
      </p>
      <button className="sort-line__btn" onClick={onSort}>Sort them</button>
    </div>
  )
}
