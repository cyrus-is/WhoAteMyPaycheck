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
  /** Whether only the purchases not sorted yet are listed */
  unsorted: boolean
  /** How many there are, as the Not sorted yet line counts them */
  unsortedCount: number
  onUnsorted: (unsorted: boolean) => void
  /** The chart flow or node the rows are limited to */
  flow: ChartRows | null
  onClearFlow: () => void
  onClear: () => void
}

export function TransactionFilters({
  search, onSearch, category, categories, onCategory, unsorted, unsortedCount, onUnsorted, flow, onClearFlow, onClear,
}: TransactionFiltersProps) {
  const filtering = search !== '' || category !== '' || unsorted || flow !== null
  return (
    <div className="tx-filters">
      <input
        type="search"
        className="tx-filters__field tx-filters__search"
        aria-label="Search"
        value={search}
        placeholder="Search merchants or amounts"
        onChange={(e) => onSearch(e.target.value)}
      />
      <select className="tx-filters__field" aria-label="Category" value={category} onChange={(e) => onCategory(e.target.value)}>
        <option value="">All categories</option>
        {categories.map((c) => <option key={c} value={c}>{categoryLabel(c)}</option>)}
      </select>
      {/* Kept while it's on, so it can be turned off once everything is sorted */}
      {(unsortedCount > 0 || unsorted) && (
        <button type="button" className="tx-filters__unsorted" aria-pressed={unsorted} onClick={() => onUnsorted(!unsorted)}>
          Not sorted yet ({unsortedCount})
        </button>
      )}
      {flow && (
        <span className="tx-filters__flow">
          From the chart:
          <button
            type="button"
            className="tx-filters__chip"
            onClick={onClearFlow}
            aria-label={`Stop showing only ${decodeEntities(flow.label)}`}
          >
            {decodeEntities(flow.label)} ×
          </button>
        </span>
      )}
      {filtering && (
        <button type="button" className="tx-filters__clear" onClick={onClear}>
          Show all
        </button>
      )}
    </div>
  )
}
