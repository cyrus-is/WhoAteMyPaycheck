import { afterEach, describe, it, expect, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'
import { TransactionFilters } from './TransactionFilters'
import type { TransactionFiltersProps } from './TransactionFilters'

function renderFilters(props: Partial<TransactionFiltersProps> = {}) {
  const all: TransactionFiltersProps = {
    search: '', onSearch: vi.fn(), category: '', categories: ['Dining', 'Uncategorized', 'Travel'], onCategory: vi.fn(),
    sort: 'newest', onSort: vi.fn(), unsorted: false, unsortedCount: 0, onUnsorted: vi.fn(), flow: null, onClearFlow: vi.fn(), onClear: vi.fn(), ...props,
  }
  render(<TransactionFilters {...all} />)
  return all
}

describe('TransactionFilters', () => {
  afterEach(cleanup)

  it('names the rows not sorted yet as such, and picks them by their key', () => {
    const { onCategory } = renderFilters()
    const options = within(screen.getByRole('combobox', { name: 'Category' })).getAllByRole('option').map((o) => o.textContent)
    expect(options).toEqual(['All categories', 'Dining', 'Not sorted yet', 'Travel'])
    fireEvent.change(screen.getByRole('combobox', { name: 'Category' }), { target: { value: 'Uncategorized' } })
    expect(onCategory).toHaveBeenCalledWith('Uncategorized')
  })

  it('searches merchants or amounts', () => {
    const { onSearch } = renderFilters()
    const search = screen.getByRole('searchbox', { name: 'Search' })
    expect(search).toHaveAttribute('placeholder', 'Search merchants or amounts')
    fireEvent.change(search, { target: { value: 'pet' } })
    expect(onSearch).toHaveBeenCalledWith('pet')
  })

  it('offers the purchases not sorted yet, with their count, and turns them off again', () => {
    const { onUnsorted } = renderFilters({ unsortedCount: 51 })
    const quick = screen.getByRole('button', { name: 'Not sorted yet (51)' })
    expect(quick).toHaveAttribute('aria-pressed', 'false')
    expect(screen.queryByRole('button', { name: 'Show all' })).not.toBeInTheDocument()
    fireEvent.click(quick)
    expect(onUnsorted).toHaveBeenCalledWith(true)
    cleanup()

    const on = renderFilters({ unsortedCount: 51, unsorted: true })
    expect(screen.getByRole('button', { name: 'Not sorted yet (51)' })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(screen.getByRole('button', { name: 'Show all' }))
    expect(on.onClear).toHaveBeenCalled()
  })

  it("doesn't offer them when everything is sorted, unless they're listed, so they can be turned off", () => {
    renderFilters()
    expect(screen.queryByRole('button', { name: /^Not sorted yet/ })).not.toBeInTheDocument()
    cleanup()
    const { onUnsorted } = renderFilters({ unsorted: true })
    fireEvent.click(screen.getByRole('button', { name: 'Not sorted yet (0)' }))
    expect(onUnsorted).toHaveBeenCalledWith(false)
  })
})
