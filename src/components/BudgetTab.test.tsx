import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'
import { BudgetTab } from './BudgetTab'
import { useBudget } from '../hooks/useBudget'
import type { BudgetState } from '../hooks/useBudget'
import type { Transaction } from '../lib/types'
import type { AnomalyResult } from '../lib/anomaly'

// Node's experimental webstorage shadows jsdom's localStorage with a non-functional stub, and the
// budget is kept there, so the tests install a working one
function memoryStorage(): Storage {
  let store: Record<string, string> = {}
  return {
    get length() {
      return Object.keys(store).length
    },
    clear: () => {
      store = {}
    },
    getItem: (key: string) => store[key] ?? null,
    key: (index: number) => Object.keys(store)[index] ?? null,
    removeItem: (key: string) => {
      delete store[key]
    },
    setItem: (key: string, value: string) => {
      store[key] = value
    },
  }
}

beforeEach(() => {
  vi.stubGlobal('localStorage', memoryStorage())
})
afterEach(() => {
  vi.unstubAllGlobals()
})

let seq = 0
function tx(month: number, description: string, amount: number, type: Transaction['type'], category: string): Transaction {
  return { id: `tx-${++seq}`, date: new Date(2024, month, 3), description, amount, type, category, subcategory: 'Misc', sourceFile: 'a.csv' }
}

// Three months of pay, rent and groceries
const rows = [0, 1, 2].flatMap((m) => [
  tx(m, 'ZQX PAYROLL', 4000, 'credit', 'Income'),
  tx(m, 'QWZX PROPERTY MGMT', 1800, 'debit', 'Housing'),
  tx(m, 'CORNER GROCER', 300 + m * 10, 'debit', 'Groceries'),
])
const range = { start: '2024-01-03', end: '2024-03-03' }
const insight: AnomalyResult = { category: 'Groceries', direction: 'above', percentChange: 32, currentPerMonth: 400, historicalAvg: 303 }

interface TabOptions {
  onePerson?: boolean
  spendingView?: boolean
  example?: boolean
  insights?: AnomalyResult[]
  /** The budget's state as the tab last drew it */
  seen?: (budget: BudgetState) => void
}

/** The tab over a real budget, as App holds it */
function Tab({ onePerson = false, spendingView = true, example = false, insights = [], seen }: TabOptions) {
  const budget = useBudget(rows, rows, true, {}, '2024-01-03', '2024-03-03', range, spendingView ? 'spending' : 'essentials')
  seen?.(budget)
  return <BudgetTab insights={insights} budget={budget} categorized onePerson={onePerson} spendingView={spendingView} example={example} />
}

const overlay = () => screen.queryByRole('checkbox', { name: 'Show budget limits on chart' })

describe('BudgetTab', () => {
  it('puts the spending insights at the top, above the budget', () => {
    const { container } = render(<Tab insights={[insight]} />)
    const insights = container.querySelector('.anomaly-insights')!
    expect(insights).toHaveTextContent(/Spending insights.*Groceries.*32%/)
    expect(container.querySelector('.budget-tab')!.firstElementChild).toBe(insights)
    expect(insights.compareDocumentPosition(screen.getByRole('heading', { name: 'Budget' })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('offers the switch for the limits on the chart once there is a budget, and draws them when it is on', () => {
    let state: BudgetState | undefined
    render(<Tab seen={(budget) => (state = budget)} />)
    expect(overlay()).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Generate Budget' }))
    expect(overlay()).not.toBeChecked()
    expect(state!.budgetOverlayMap).toBeUndefined()

    fireEvent.click(overlay()!)
    expect(overlay()).toBeChecked()
    expect(state!.budgetOverlayMap).toMatchObject({ Housing: expect.any(Number), Groceries: expect.any(Number) })
    fireEvent.click(overlay()!)
    expect(state!.budgetOverlayMap).toBeUndefined()
  })

  it('says the limits are drawn in Where it went while another view shows', () => {
    const { rerender } = render(<Tab />)
    fireEvent.click(screen.getByRole('button', { name: 'Generate Budget' }))
    expect(screen.queryByText("They're drawn in Where it went.")).not.toBeInTheDocument()
    rerender(<Tab spendingView={false} />)
    expect(overlay()).toBeInTheDocument()
    expect(screen.getByText("They're drawn in Where it went.")).toBeInTheDocument()
  })

  it("hides the budget, and its switch, while one person's spending shows, keeping the insights", () => {
    const { rerender } = render(<Tab insights={[insight]} />)
    fireEvent.click(screen.getByRole('button', { name: 'Generate Budget' }))
    fireEvent.click(screen.getByRole('button', { name: 'vs Actual' }))

    rerender(<Tab insights={[insight]} onePerson />)
    expect(screen.getByText("The budget covers everyone's spending: choose Everyone to see it.")).toBeInTheDocument()
    expect(overlay()).not.toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: /Budget/ })).not.toBeInTheDocument()
    expect(screen.getByText('Spending insights')).toBeInTheDocument()

    // Kept as the user left it
    rerender(<Tab insights={[insight]} />)
    expect(screen.getByRole('button', { name: 'vs Actual' })).toHaveClass('budget-view-tab--active')
  })

  it('makes no budget from the example', () => {
    render(<Tab example />)
    expect(screen.queryByRole('button', { name: 'Generate Budget' })).not.toBeInTheDocument()
    expect(screen.getByText('Budgets are made from your own files, not the sample data.')).toBeInTheDocument()
  })
})
