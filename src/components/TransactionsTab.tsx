import type { CategorizationState } from '../hooks/useCategorization'
import type { useTableFilters } from '../hooks/useTableFilters'
import { TransactionFilters } from './TransactionFilters'
import { TransactionTable } from './TransactionTable'

interface TransactionsTabProps {
  cat: CategorizationState
  /** What narrows the table: a search, a category, what's not sorted yet, and what was clicked in the chart */
  filters: ReturnType<typeof useTableFilters>
  /** How many rows are in view, before the table's own filters */
  total: number
}

/** The Transactions tab: the rows in view, with what narrows them and the user's corrections */
export function TransactionsTab({ cat, filters, total }: TransactionsTabProps) {
  return (
    <TransactionTable
      transactions={filters.shown}
      total={total}
      filters={
        <TransactionFilters
          search={filters.search}
          onSearch={filters.setSearch}
          category={filters.category}
          categories={filters.categories}
          onCategory={filters.setCategory}
          unsorted={filters.unsorted}
          unsortedCount={filters.unsortedCount}
          onUnsorted={filters.setUnsorted}
          flow={filters.flow}
          onClearFlow={filters.clearFlow}
          onClear={filters.clear}
        />
      }
      overrides={cat.overrides}
      subcategories={cat.subcategories}
      correctionInfo={cat.correctionInfo}
      correctionCount={cat.correctionCount}
      correctionsKept={cat.correctionsKept}
      onOverride={cat.handleOverride}
      onRemember={cat.handleRemember}
      onUndo={cat.handleUndo}
      onForget={cat.handleForget}
      onForgetAll={cat.handleForgetAll}
    />
  )
}
