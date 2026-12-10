import { afterEach, describe, it, expect, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'
import { ResultsView } from './ResultsView'
import { buildSankeyData } from '../lib/sankey'
import type { Transaction } from '../lib/types'

let next = 0
function tx(category: string, subcategory: string, amount: number, fields: Partial<Transaction> = {}): Transaction {
  next += 1
  return {
    id: `tx-${next}`, date: new Date(2026, 0, 1), description: `QWZX SHOP ${next}`, amount, type: 'debit', category, subcategory,
    sourceFile: 'card.csv', ...fields,
  }
}

const rows = [
  tx('Income', 'Payroll', 5000, { type: 'credit', description: 'PAYROLL' }),
  tx('Housing', 'Rent/Mortgage', 2000),
  tx('Housing', 'Utilities', 200),
  tx('Other', '', 300),
]

/** Lays the view out as wide as `width`, as ResizeObserver reports it */
function atWidth(width: number) {
  const observers: ((entries: { contentRect: { width: number } }[]) => void)[] = []
  vi.stubGlobal('ResizeObserver', class {
    constructor(callback: (entries: { contentRect: { width: number } }[]) => void) {
      observers.push(callback)
    }
    observe() {}
    disconnect() {}
  })
  return () => act(() => observers.forEach((report) => report([{ contentRect: { width } }])))
}

function renderView() {
  const handlers = { onSelect: vi.fn(), onToggle: vi.fn(), onSort: vi.fn() }
  render(<ResultsView data={buildSankeyData(rows, {})} title="Where it went" chart={<div>The flow chart</div>} {...handlers} />)
  return handlers
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('ResultsView', () => {
  it('opens on the list on a phone, with the flow chart a tap away', () => {
    const report = atWidth(358)
    renderView()
    report()
    expect(screen.getByRole('heading', { name: 'Where it went' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'List' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: /^Housing \$2,200/ })).toBeInTheDocument()
    expect(screen.queryByText('The flow chart')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Flow chart' }))
    expect(screen.getByText('The flow chart')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Housing/ })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'List' }))
    expect(screen.getByRole('button', { name: /^Housing/ })).toBeInTheDocument()
  })

  it("does what the chart's clicks do: opens a category, and sorts what's not sorted yet", () => {
    const report = atWidth(358)
    const { onToggle, onSort } = renderView()
    report()
    fireEvent.click(screen.getByRole('button', { name: /^Housing/ }))
    expect(onToggle).toHaveBeenCalledWith('cat:Housing')
    fireEvent.click(screen.getByRole('button', { name: /^Not sorted yet/ }))
    expect(onSort).toHaveBeenCalled()
  })

  it('shows the chart alone when wider, and before the width is known', () => {
    renderView()
    expect(screen.getByText('The flow chart')).toBeInTheDocument()
    cleanup()
    const report = atWidth(900)
    renderView()
    report()
    expect(screen.getByText('The flow chart')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'List' })).toBeNull()
  })
})
