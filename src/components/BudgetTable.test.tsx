import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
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
    render(<BudgetTable budget={budget(17520.55, 2400)} onUpdate={vi.fn()} />)
    expect(screen.getAllByText('$17,520.55')).toHaveLength(2)
    expect(screen.getAllByText('$2,400.00')).toHaveLength(2)
    expect(screen.getByText('+$15,120.55')).toBeInTheDocument()
  })

  it('shows a deficit with a minus sign before the dollar sign', () => {
    render(<BudgetTable budget={budget(1000, 3818.63)} onUpdate={vi.fn()} />)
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
    render(<BudgetTable budget={balanced} onUpdate={vi.fn()} />)
    expect(screen.getByText('Monthly Surplus')).toBeInTheDocument()
    expect(screen.queryByText('Monthly Deficit')).toBeNull()
  })
})
