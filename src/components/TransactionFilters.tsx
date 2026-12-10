import type { ChartRows } from '../lib/sankey'
import { decodeEntities } from '../lib/htmlEntities'
import { categoryLabel } from '../lib/classification'

export interface TransactionFiltersProps {
  search: string
  onSearch: (search: string) => void
  /** '' for every category */
  category: string
  categories: string[]
  onCategory: (category: string) => void
  /** The chart flow or node the rows are limited to */
  flow: ChartRows | null
  onClearFlow: () => void
  onClear: () => void
}

export function TransactionFilters({
  search, onSearch, category, categories, onCategory, flow, onClearFlow, onClear,
}: TransactionFiltersProps) {
  const filtering = search !== '' || category !== '' || flow !== null
  return (
    <div className="tx-filters">
      <label>
        <span className="date-filter__label">Search</span>
        <input
          type="search"
          className="date-filter__input tx-filters__search"
          value={search}
          placeholder="Merchant, category or amount"
          onChange={(e) => onSearch(e.target.value)}
        />
      </label>
      <label>
        <span className="date-filter__label">Category</span>
        <select className="date-filter__input" value={category} onChange={(e) => onCategory(e.target.value)}>
          <option value="">All categories</option>
          {categories.map((c) => <option key={c} value={c}>{categoryLabel(c)}</option>)}
        </select>
      </label>
      {flow && (
        <div>
          <span className="date-filter__label">From the chart</span>
          <button
            type="button"
            className="date-filter__btn date-filter__btn--active"
            onClick={onClearFlow}
            aria-label={`Stop showing only ${decodeEntities(flow.label)}`}
          >
            {decodeEntities(flow.label)} ×
          </button>
        </div>
      )}
      {filtering && (
        <button type="button" className="date-filter__btn tx-filters__clear" onClick={onClear}>
          Show all
        </button>
      )}
    </div>
  )
}
