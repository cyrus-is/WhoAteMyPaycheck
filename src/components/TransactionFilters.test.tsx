import { describe, it, expect, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { TransactionFilters } from './TransactionFilters'

describe('TransactionFilters', () => {
  it('names the rows not sorted yet as such, and picks them by their key', () => {
    const onCategory = vi.fn()
    render(
      <TransactionFilters
        search="" onSearch={vi.fn()} category="" categories={['Dining', 'Uncategorized', 'Travel']} onCategory={onCategory}
        flow={null} onClearFlow={vi.fn()} onClear={vi.fn()}
      />,
    )
    const options = screen.getAllByRole('option').map((o) => o.textContent)
    expect(options).toEqual(['All categories', 'Dining', 'Not sorted yet', 'Travel'])
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'Uncategorized' } })
    expect(onCategory).toHaveBeenCalledWith('Uncategorized')
  })
})
