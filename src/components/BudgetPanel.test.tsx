import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { BudgetPanel } from './BudgetPanel'

function renderEmpty(sampleData: boolean) {
  const noop = () => {}
  render(
    <BudgetPanel
      budget={null} comparison={null} canGenerate={false} hasEnoughHistory={false} sampleData={sampleData}
      onGenerate={noop} onUpdate={noop} onRetype={noop} onImport={noop} onClear={noop}
    />,
  )
}

describe('BudgetPanel with no budget to show', () => {
  it('says to load your own files and categorize them, or open a budget with Load Budget', () => {
    renderEmpty(false)
    expect(screen.getByText(/To make a budget, load your bank's CSV files and categorize them/)).toBeTruthy()
    expect(screen.queryByText(/sample data/)).toBeNull()
    expect(screen.getByRole('button', { name: 'Load Budget' })).toBeTruthy()
  })

  it('says a budget is made from your own files, not the sample data, and nothing more', () => {
    renderEmpty(true)
    expect(screen.getByText('Budgets are made from your own files, not the sample data.')).toBeTruthy()
    expect(screen.queryByText(/To make a budget/)).toBeNull()
  })
})
