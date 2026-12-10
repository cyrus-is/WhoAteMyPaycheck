import { describe, it, expect, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'
import { RecurringPanel } from './RecurringPanel'
import type { RecurringMerchant } from '../lib/budget-types'

function makeMerchant(overrides: Partial<RecurringMerchant> = {}): RecurringMerchant {
  return {
    merchant: 'Netflix',
    category: 'Subscriptions',
    cadence: 'monthly',
    type: 'fixed',
    averageAmount: 15.49,
    lastAmount: 15.49,
    transactionCount: 6,
    ...overrides,
  }
}

describe('RecurringPanel', () => {
  it('says they show once rows are sorted, before any is, and opens the Sort screen from there', () => {
    const onSort = vi.fn()
    render(<RecurringPanel merchants={null} onSort={onSort} />)
    expect(screen.getByText(/^Bills and subscriptions show here once your rows are sorted\./)).toBeInTheDocument()
    expect(screen.queryByText(/No bills or subscriptions found/)).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Sort them' }))
    expect(onSort).toHaveBeenCalledOnce()
  })

  it('says when nothing repeats, as the tab it is in shows it', () => {
    render(<RecurringPanel merchants={[]} onSort={vi.fn()} />)
    expect(screen.getByText('No bills or subscriptions found. They show here once the same payment repeats.')).toBeInTheDocument()
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
  })

  it('shows the merchant list with cadence and amounts', () => {
    render(<RecurringPanel merchants={[
      makeMerchant({ merchant: 'Netflix', averageAmount: 15.49, lastAmount: 15.49 }),
      makeMerchant({ merchant: 'Spotify', averageAmount: 9.99, lastAmount: 9.99, cadence: 'monthly' }),
    ]} onSort={vi.fn()} />)
    expect(screen.getByText('Netflix')).toBeInTheDocument()
    expect(screen.getByText('Spotify')).toBeInTheDocument()
    expect(screen.getAllByText('Monthly')).toHaveLength(2)
  })

  it('shows the monthly recurring total, normalized across cadences', () => {
    render(<RecurringPanel merchants={[
      makeMerchant({ merchant: 'Netflix', cadence: 'monthly', averageAmount: 15.49, lastAmount: 15.49 }),
      // Quarterly $30 averages to $10/mo
      makeMerchant({ merchant: 'Adobe', cadence: 'quarterly', averageAmount: 30, lastAmount: 30 }),
    ]} onSort={vi.fn()} />)
    // 15.49 + (30 / 3) = 25.49
    expect(screen.getByText('$25.49')).toBeInTheDocument()
    expect(screen.getByText(/^Together they come to/)).toHaveTextContent('Together they come to $25.49/mo')
  })

  it('normalizes weekly cadence into the monthly total', () => {
    render(<RecurringPanel merchants={[
      // Weekly $20 -> $20 * 4.33 = $86.60/mo
      makeMerchant({ merchant: 'Coffee Club', cadence: 'weekly', averageAmount: 20, lastAmount: 20 }),
    ]} onSort={vi.fn()} />)
    expect(screen.getByText('$86.60')).toBeInTheDocument()
  })

  it('flags drift greater than 5% between average and last amount', () => {
    render(<RecurringPanel merchants={[
      makeMerchant({ merchant: 'Netflix', averageAmount: 15.49, lastAmount: 17.99 }),
    ]} onSort={vi.fn()} />)
    // (17.99 - 15.49) / 15.49 ≈ 16.1% — flagged
    expect(screen.getByTitle(/vs average/)).toBeInTheDocument()
  })

  it('does not flag drift of 5% or less', () => {
    render(<RecurringPanel merchants={[
      // 15.49 -> 16.00 is ~3.3% drift — under the 5% threshold
      makeMerchant({ merchant: 'Netflix', averageAmount: 15.49, lastAmount: 16.00 }),
    ]} onSort={vi.fn()} />)
    expect(screen.queryByTitle(/vs average/)).not.toBeInTheDocument()
  })
})
