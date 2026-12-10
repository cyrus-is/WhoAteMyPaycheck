import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'
import type { BudgetComparisonResult } from '../lib/budget-types'
import { BudgetComparisonTable } from './BudgetComparisonTable'

const result: BudgetComparisonResult = {
  lines: [
    { category: 'Salary', type: 'fixed', budgeted: 5000, actual: 5250.5, difference: 250.5, percentUsed: 105, section: 'income', avgPerMonth: 5100.4 },
    { category: 'Dining', type: 'variable-discretionary', budgeted: 400, actual: 1450.25, difference: -1050.25, percentUsed: 363, section: 'expenses', avgPerMonth: 1234.5 },
  ],
  totalBudgetedIncome: 5000,
  totalActualIncome: 5250.5,
  totalBudgetedExpenses: 400,
  totalActualExpenses: 1450.25,
  netBudgeted: 4600,
  netActual: 3800.25,
}

describe('BudgetComparisonTable', () => {
  it('shows amounts with thousands separators, and leaves the direction of a difference to its arrow and color', () => {
    const { container } = render(<BudgetComparisonTable result={result} />)
    expect(screen.getAllByText('$5,250.50')).toHaveLength(2)
    expect(screen.getAllByText('+$250.50')).toHaveLength(2)
    expect(screen.getAllByText('$1,450.25')).toHaveLength(2)
    // Over budget: the row (beside its arrow) and the total (in its color) show the amount, no minus sign
    expect(screen.getAllByText('$1,050.25')).toHaveLength(2)
    expect(screen.getAllByText('$1,050.25')[0]).toHaveTextContent(/^↑\$1,050\.25$/)
    expect(container.textContent).not.toContain('−')
    // The monthly averages, in whole dollars
    expect(screen.getByText('$5,100')).toBeInTheDocument()
    expect(screen.getByText('$1,235')).toBeInTheDocument()
    expect(screen.getByText('+$3,800.25')).toBeInTheDocument()
    expect(screen.getByText('+$4,600.00')).toBeInTheDocument()
  })

  it('names spending no one has sorted Not sorted yet, as the rest of the page does', () => {
    const unsorted = { category: 'Uncategorized', type: 'variable-discretionary' as const, budgeted: 0, actual: 37.08, difference: -37.08, percentUsed: 0, section: 'expenses' as const }
    render(<BudgetComparisonTable result={{ ...result, lines: [...result.lines, unsorted] }} />)
    expect(screen.getByRole('cell', { name: 'Not sorted yet' })).toBeInTheDocument()
    expect(screen.queryByText('Uncategorized')).toBeNull()
  })
})
