import type { CategoryRow } from '../lib/categoryRows'
import { formatMoney } from '../lib/money'

interface CategoryRowButtonProps {
  row: CategoryRow
  onTap: (row: CategoryRow) => void
}

/** A row: its name, what it adds up to and its share, over a bar as long as it is against the biggest */
export function CategoryRowButton({ row, onTap }: CategoryRowButtonProps) {
  const percent = Math.round(row.share * 100)
  return (
    <button
      type="button"
      className={`category-row${row.unsorted ? ' category-row--unsorted' : ''}`}
      aria-expanded={row.action === 'open' ? row.parts !== undefined : undefined}
      onClick={() => onTap(row)}
    >
      <span className="category-row__text">
        {/* The space parts the name from the amount when read out; between flex items, it isn't drawn */}
        <span className="category-row__name">{row.label}</span>{' '}
        <span className="category-row__amount">
          {formatMoney(row.amount, { cents: false })}{' '}
          <span className="category-row__share">{percent === 0 && row.share > 0 ? '<1' : percent}%</span>
        </span>
      </span>
      <span className="category-row__track">
        {/* Its length and its node's color, inline: they come with the data */}
        <span className="category-row__bar" style={{ width: `${row.bar * 100}%`, background: row.unsorted ? undefined : row.color }} />
      </span>
    </button>
  )
}
