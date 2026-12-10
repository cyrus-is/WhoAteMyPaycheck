import { describe, it, expect, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'
import type { Budget } from '../lib/budget-types'
import { BudgetTable } from './BudgetTable'

function budget(income: number, rent: number): Budget {
  return {
    id: 'budget-1',
    name: 'Test budget',
    generatedAt: '2024-04-01T00:00:00.000Z',
    sourceRange: { start: '2024-01-01', end: '2024-03-31' },
    income: [{ category: 'Salary', type: 'fixed', amount: income, notes: '' }],
    expenses: [{ category: 'Housing', type: 'fixed', amount: rent, notes: '' }],
    totalIncome: income,
    totalExpenses: rent,
  }
}

describe('BudgetTable', () => {
  it('shows amounts with thousands separators and cents', () => {
    render(<BudgetTable budget={budget(17520.55, 2400)} onUpdate={vi.fn()} onRetype={vi.fn()} />)
    expect(screen.getAllByText('$17,520.55')).toHaveLength(2)
    expect(screen.getAllByText('$2,400.00')).toHaveLength(2)
    expect(screen.getByText('+$15,120.55')).toBeInTheDocument()
  })

  it('shows a deficit with a minus sign before the dollar sign', () => {
    render(<BudgetTable budget={budget(1000, 3818.63)} onUpdate={vi.fn()} onRetype={vi.fn()} />)
    expect(screen.getByText('Monthly Deficit')).toBeInTheDocument()
    expect(screen.getByText('−$2,818.63')).toBeInTheDocument()
  })

  it('calls a budget that balances to the cent a surplus, whatever float noise its sum carries', () => {
    // 0.1 + 0.2 adds up to a hair over 0.3, which left a "deficit" of $0.00
    const balanced: Budget = {
      ...budget(0.3, 0.1),
      expenses: [
        { category: 'Dining', type: 'variable-discretionary', amount: 0.1, notes: '' },
        { category: 'Groceries', type: 'variable-discretionary', amount: 0.2, notes: '' },
      ],
    }
    render(<BudgetTable budget={balanced} onUpdate={vi.fn()} onRetype={vi.fn()} />)
    expect(screen.getByText('Monthly Surplus')).toBeInTheDocument()
    expect(screen.queryByText('Monthly Deficit')).toBeNull()
  })

  it('offers every expense line a type, named for its store or category, and asks for the one picked', () => {
    const lines: Budget = {
      ...budget(4000, 1800),
      expenses: [
        { category: 'Housing', merchant: 'QWZX PROPERTY MGMT', type: 'fixed', amount: 1800, notes: '' },
        { category: 'Entertainment', type: 'variable-discretionary', amount: 30, notes: '' },
        { category: 'Entertainment', merchant: 'PEBBLEWORKS &AMP; CO', type: 'one-time', amount: 0, notes: '$178 — excluded from monthly budget' },
      ],
    }
    const onRetype = vi.fn()
    render(<BudgetTable budget={lines} onUpdate={vi.fn()} onRetype={onRetype} />)
    const types = screen.getAllByRole('combobox')
    expect(types.map((select) => select.getAttribute('aria-label'))).toEqual([
      'Type of QWZX PROPERTY MGMT', 'Type of Entertainment', 'Type of PEBBLEWORKS & CO',
    ])
    expect(types.map((select) => (select as HTMLSelectElement).value)).toEqual(['fixed', 'variable-discretionary', 'one-time'])
    expect(within(types[0]).getAllByRole('option').map((option) => option.textContent)).toEqual([
      'Monthly bill', 'Varies month to month', 'Flexible', 'One-time',
    ])
    // Income keeps its badge: it has no picker
    expect(screen.getByText('Fixed')).toHaveClass('budget-type-badge')

    fireEvent.change(screen.getByRole('combobox', { name: 'Type of PEBBLEWORKS & CO' }), { target: { value: 'fixed' } })
    expect(onRetype).toHaveBeenCalledWith(2, 'fixed')
  })

  it("shows a One-time line's amount as a dash, left out of the totals, and a monthly line's as an amount to change", () => {
    const lines = (type: 'fixed' | 'one-time', amount: number): Budget => ({
      ...budget(4000, 1800),
      expenses: [
        { category: 'Housing', type: 'fixed', amount: 1800, notes: '' },
        { category: 'Entertainment', merchant: 'PEBBLEWORKS CLIMBING', type, amount, notes: '' },
      ],
    })
    const gymRow = () => screen.getByRole('combobox', { name: 'Type of PEBBLEWORKS CLIMBING' }).closest('tr')!
    const onUpdate = vi.fn()
    const { rerender } = render(<BudgetTable budget={lines('one-time', 0)} onUpdate={onUpdate} onRetype={vi.fn()} />)
    expect(within(gymRow()).queryByRole('button', { name: /\$/ })).toBeNull()
    expect(within(gymRow()).getByText('—')).toBeInTheDocument()
    expect(screen.getByText('Total Expenses').closest('tr')).toHaveTextContent('$1,800.00')
    expect(screen.getByText('+$2,200.00')).toBeInTheDocument()

    rerender(<BudgetTable budget={lines('fixed', 89)} onUpdate={onUpdate} onRetype={vi.fn()} />)
    expect(screen.getByText('Total Expenses').closest('tr')).toHaveTextContent('$1,889.00')
    expect(screen.getByText('+$2,111.00')).toBeInTheDocument()
    fireEvent.click(within(gymRow()).getByRole('button', { name: '$89.00' }))
    const field = within(gymRow()).getByRole('spinbutton')
    fireEvent.change(field, { target: { value: '95' } })
    fireEvent.blur(field)
    expect(onUpdate).toHaveBeenCalledWith(expect.objectContaining({ totalExpenses: 1895 }))
    expect(onUpdate.mock.calls[0][0].expenses[1]).toMatchObject({ type: 'fixed', amount: 95 })
  })

  it('says its tables\' roles outright, so its columns keep their headings on a phone', () => {
    render(<BudgetTable budget={budget(4000, 1800)} onUpdate={vi.fn()} onRetype={vi.fn()} />)
    const [, expenses] = screen.getAllByRole('table')
    expect(expenses).toHaveAttribute('role', 'table')
    expect(within(expenses).getAllByRole('columnheader').map((th) => [th.textContent, th.getAttribute('role')])).toEqual([
      ['Category / Merchant', 'columnheader'], ['Type', 'columnheader'], ['Monthly', 'columnheader'], ['Notes', 'columnheader'],
    ])
    for (const part of expenses.querySelectorAll('thead, tbody, tfoot')) expect(part).toHaveAttribute('role', 'rowgroup')
    for (const row of expenses.querySelectorAll('tr')) expect(row).toHaveAttribute('role', 'row')
    for (const cell of expenses.querySelectorAll('td')) expect(cell).toHaveAttribute('role', 'cell')
  })
})
