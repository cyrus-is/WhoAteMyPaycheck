import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'
import { BudgetTab } from './BudgetTab'
import { useBudget } from '../hooks/useBudget'
import type { BudgetState } from '../hooks/useBudget'
import type { Transaction } from '../lib/types'
import type { AnomalyResult } from '../lib/anomaly'
import { clearStorage } from '../lib/deleteData'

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

// Six months of pay, rent and a place out a month, and a climbing gym's monthly charge seen only in
// May and June, spelled two ways: the budget calls it one-time
const halfYear = [0, 1, 2, 3, 4, 5].flatMap((m) => [
  tx(m, 'ZQX PAYROLL', 4000, 'credit', 'Income'),
  tx(m, 'QWZX PROPERTY MGMT', 1800, 'debit', 'Housing'),
  { ...tx(m, `OUTING ${'ABCDEF'[m]}`, [30, 25, 40, 35, 30, 28][m], 'debit', 'Entertainment'), date: new Date(2024, m, 12) },
])
const gymRows = [
  tx(4, 'PEBBLEWORKS CLIMBING', 89, 'debit', 'Entertainment'),
  tx(5, 'PEBBLEWORKS CLIMBING TACOMA WA', 89, 'debit', 'Entertainment'),
]
const halfYearRows = [...halfYear, ...gymRows]
const halfRange = { start: '2024-01-01', end: '2024-06-30' }

function HalfYearTab() {
  const budget = useBudget(halfYearRows, halfYearRows, true, {}, '2024-01-01', '2024-06-30', halfRange, 'spending')
  return <BudgetTab insights={[]} budget={budget} categorized onePerson={false} spendingView example={false} />
}

const typeOf = (name: string) => screen.getByRole<HTMLSelectElement>('combobox', { name: `Type of ${name}` })
const totals = () => [
  screen.getByText('Total Expenses').closest('tr')!.textContent,
  screen.getByText(/Monthly (Surplus|Deficit)/).closest('tr')!.textContent,
]
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }))

describe('BudgetTab: the types of expense lines', () => {
  it("keeps a store's type through Regenerate Budget, either way, with the totals and vs Actual following", () => {
    render(<HalfYearTab />)
    press('Generate Budget')
    // One line for the store's two spellings
    expect(screen.getAllByRole('combobox', { name: /PEBBLEWORKS/ })).toHaveLength(1)
    expect(typeOf('PEBBLEWORKS CLIMBING').value).toBe('one-time')
    expect(totals()).toEqual(['Total Expenses$1,830.00', 'Monthly Surplus+$2,170.00'])

    fireEvent.change(typeOf('PEBBLEWORKS CLIMBING'), { target: { value: 'fixed' } })
    const gymRow = () => typeOf('PEBBLEWORKS CLIMBING').closest('tr')!
    expect(typeOf('PEBBLEWORKS CLIMBING').value).toBe('fixed')
    expect(within(gymRow()).getByRole('button', { name: '$89.00' })).toBeInTheDocument()
    expect(totals()).toEqual(['Total Expenses$1,919.00', 'Monthly Surplus+$2,081.00'])
    // Kept for the store with its name hashed
    expect(localStorage.getItem('whoatemypaycheck:store-types')).not.toMatch(/PEBBLEWORKS|CLIMBING/i)

    press('vs Actual')
    expect(screen.getByText('Entertainment').closest('tr')).toHaveTextContent(/^Entertainment\$119\.00/)
    press('Budget')

    // The amount is the user's to change
    fireEvent.click(within(gymRow()).getByRole('button', { name: '$89.00' }))
    fireEvent.change(within(gymRow()).getByRole('spinbutton'), { target: { value: '95' } })
    fireEvent.blur(within(gymRow()).getByRole('spinbutton'))
    expect(totals()).toEqual(['Total Expenses$1,925.00', 'Monthly Surplus+$2,075.00'])

    // The other way: a monthly bill set aside
    fireEvent.change(typeOf('QWZX PROPERTY MGMT'), { target: { value: 'one-time' } })
    expect(within(typeOf('QWZX PROPERTY MGMT').closest('tr')!).getByText('—')).toBeInTheDocument()
    expect(totals()).toEqual(['Total Expenses$125.00', 'Monthly Surplus+$3,875.00'])

    // Made again from the rows: the types stay, the amounts are worked out again
    press('Regenerate Budget')
    expect(typeOf('PEBBLEWORKS CLIMBING').value).toBe('fixed')
    expect(typeOf('QWZX PROPERTY MGMT').value).toBe('one-time')
    expect(totals()).toEqual(['Total Expenses$119.00', 'Monthly Surplus+$3,881.00'])

    // Delete my data takes the types with it
    clearStorage()
    press('Regenerate Budget')
    expect(typeOf('PEBBLEWORKS CLIMBING').value).toBe('one-time')
    expect(typeOf('QWZX PROPERTY MGMT').value).toBe('fixed')
  })

  it("keeps a category's line's type through Regenerate Budget, and Clear forgets every type picked", () => {
    render(<HalfYearTab />)
    press('Generate Budget')
    fireEvent.change(typeOf('Entertainment'), { target: { value: 'fixed' } })
    fireEvent.change(typeOf('PEBBLEWORKS CLIMBING'), { target: { value: 'fixed' } })
    press('Regenerate Budget')
    expect(typeOf('Entertainment').value).toBe('fixed')
    expect(typeOf('PEBBLEWORKS CLIMBING').value).toBe('fixed')

    press('Clear')
    expect(localStorage.getItem('whoatemypaycheck:store-types')).toBeNull()
    press('Generate Budget')
    expect(typeOf('Entertainment').value).toBe('variable-discretionary')
    expect(typeOf('PEBBLEWORKS CLIMBING').value).toBe('one-time')
  })

  it('forgets the pick for a line set back to the type its rows give it', () => {
    render(<HalfYearTab />)
    press('Generate Budget')
    fireEvent.change(typeOf('PEBBLEWORKS CLIMBING'), { target: { value: 'fixed' } })
    expect(localStorage.getItem('whoatemypaycheck:store-types')).not.toBeNull()
    fireEvent.change(typeOf('PEBBLEWORKS CLIMBING'), { target: { value: 'one-time' } })
    expect(localStorage.getItem('whoatemypaycheck:store-types')).toBeNull()
  })

  it('loads a budget saved before types could be changed, and changes them', () => {
    // As the app saved it before: one store's two spellings as two one-time lines
    localStorage.setItem('whoatemypaycheck:budget', JSON.stringify({
      id: 'budget-1717200000000',
      name: 'Jan 2024–Jun 2024 Budget',
      generatedAt: '2024-07-01',
      sourceRange: { start: '2024-01-01', end: '2024-06-30' },
      income: [{ category: 'Salary', type: 'fixed', amount: 4000, notes: '' }],
      expenses: [
        { category: 'Housing', merchant: 'QWZX PROPERTY MGMT', type: 'fixed', amount: 1800, notes: '' },
        { category: 'Entertainment', type: 'variable-discretionary', amount: 30, notes: '' },
        { category: 'Entertainment', merchant: 'PEBBLEWORKS CLIMBING', type: 'one-time', amount: 0, notes: '$89 — excluded from monthly budget' },
        { category: 'Entertainment', merchant: 'PEBBLEWORKS CLIMBING TACOMA', type: 'one-time', amount: 0, notes: '$89 — excluded from monthly budget' },
      ],
      totalIncome: 4000,
      totalExpenses: 1830,
    }))
    render(<HalfYearTab />)
    expect(screen.getByRole('heading', { name: 'Jan 2024–Jun 2024 Budget' })).toBeInTheDocument()
    expect(screen.getAllByRole('combobox').map((select) => (select as HTMLSelectElement).value))
      .toEqual(['fixed', 'variable-discretionary', 'one-time', 'one-time'])
    expect(totals()).toEqual(['Total Expenses$1,830.00', 'Monthly Surplus+$2,170.00'])

    // Either spelling finds the store's rows, and its two lines become one, counted once: as Varies,
    // its $178 over the six months
    fireEvent.change(typeOf('PEBBLEWORKS CLIMBING TACOMA'), { target: { value: 'variable-predictable' } })
    expect(screen.getAllByRole('combobox', { name: /PEBBLEWORKS/ })).toHaveLength(1)
    expect(typeOf('PEBBLEWORKS CLIMBING').value).toBe('variable-predictable')
    expect(within(typeOf('PEBBLEWORKS CLIMBING').closest('tr')!).getByRole('button', { name: '$29.67' })).toBeInTheDocument()
    expect(totals()).toEqual(['Total Expenses$1,859.67', 'Monthly Surplus+$2,140.33'])

    // And Regenerate Budget makes the same
    press('Regenerate Budget')
    expect(screen.getAllByRole('combobox', { name: /PEBBLEWORKS/ })).toHaveLength(1)
    expect(typeOf('PEBBLEWORKS CLIMBING').value).toBe('variable-predictable')
    expect(totals()).toEqual(['Total Expenses$1,859.67', 'Monthly Surplus+$2,140.33'])
  })
})
