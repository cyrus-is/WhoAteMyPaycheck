import { describe, it, expect, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import type { Transaction } from '../lib/types'
import { TransactionTable } from './TransactionTable'

function tx(id: string, description: string, amount: number, day: number): Transaction {
  return { id, date: new Date(2024, 0, day), description, amount, type: 'debit', category: 'Other', subcategory: '', sourceFile: 'a.csv' }
}

describe('TransactionTable corrections', () => {
  const rows = [tx('tx-1', 'CORNER GROCER', 80, 5), tx('tx-2', 'CORNER GROCER', 12, 9), tx('tx-3', 'FUEL STOP', 41.2, 12)]

  function renderTable(overrides: Record<string, string>, info: Parameters<typeof TransactionTable>[0]['correctionInfo'], count: number) {
    const handlers = { onOverride: vi.fn(), onRemember: vi.fn(), onForget: vi.fn(), onForgetAll: vi.fn() }
    render(<TransactionTable transactions={rows} overrides={overrides} correctionInfo={info} correctionCount={count} {...handlers} />)
    return handlers
  }

  it("offers a corrected row's category for its merchant's other rows, and reports only the row's own correction", () => {
    const handlers = renderTable({ 'tx-1': 'Dining' }, {
      'tx-1': { merchant: 'CORNER GROCER', others: 1, source: 'row' },
      'tx-2': { merchant: 'CORNER GROCER', others: 1 },
      'tx-3': { merchant: 'FUEL STOP', others: 0 },
    }, 1)
    fireEvent.click(screen.getByRole('button', { name: 'Apply to 1 more from CORNER GROCER' }))
    expect(handlers.onRemember).toHaveBeenCalledWith('tx-1')
    expect(screen.getAllByText('Report misclassification')).toHaveLength(1)
    expect(screen.getByText(/1 correction kept in this browser/)).toBeTruthy()
  })

  it("says which rows take their merchant's correction, and forgets it or every correction on request", () => {
    const handlers = renderTable({ 'tx-1': 'Dining', 'tx-2': 'Dining' }, {
      'tx-1': { merchant: 'CORNER GROCER', others: 1, source: 'row', merchantCategory: 'Dining' },
      'tx-2': { merchant: 'CORNER GROCER', others: 1, source: 'merchant', merchantCategory: 'Dining' },
      'tx-3': { merchant: 'FUEL STOP', others: 0 },
    }, 2)
    expect(screen.queryByRole('button', { name: /Apply to/ })).toBeNull()
    expect(screen.getByText('Remembered for CORNER GROCER')).toBeTruthy()
    // Only the row the user corrected offers a report, not the rows that follow its merchant
    expect(screen.getAllByText('Report misclassification')).toHaveLength(1)
    fireEvent.click(screen.getByRole('button', { name: 'Forget' }))
    expect(handlers.onForget).toHaveBeenCalledWith('tx-2')
    fireEvent.click(screen.getByRole('button', { name: 'Forget all' }))
    expect(handlers.onForgetAll).toHaveBeenCalled()
  })

  it('shows no correction count when none is kept', () => {
    renderTable({}, {}, 0)
    expect(screen.queryByText(/kept in this browser/)).toBeNull()
  })
})
