import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'
import { TransactionsTab } from './TransactionsTab'
import { useCategorization } from '../hooks/useCategorization'
import type { CategorizationState } from '../hooks/useCategorization'
import { useTableFilters } from '../hooks/useTableFilters'
import { buildSankeyData } from '../lib/sankey'
import { unsortedSummary } from '../lib/unsorted'

// A file with a deposit and a purchase no classifier knows, and one it does
const FILE = [
  'Date,Description,Debit,Credit',
  '01/03/2024,ZQXW VLORP,,250.00',
  '01/04/2024,ZQXW PLONK,40.00,',
  '01/05/2024,ACME PAYROLL,,2500.00',
].join('\n')

/** The tab as App has it: the rows read from a file, the table's filters, and the user's corrections */
function Tab({ onState }: { onState: (cat: CategorizationState) => void }) {
  const cat = useCategorization('', false)
  onState(cat)
  const filters = useTableFilters(cat.allTransactions, cat.overrides, buildSankeyData(cat.allTransactions, cat.overrides))
  return <TransactionsTab cat={cat} filters={filters} total={cat.allTransactions.length} />
}

async function renderTab() {
  let cat: CategorizationState | null = null
  render(<Tab onState={(state) => { cat = state }} />)
  await act(async () => {
    await cat!.handleFiles([new File([FILE], 'checking.csv', { type: 'text/csv' })])
  })
  return () => cat!
}

const listed = () => screen.getAllByRole('row').slice(1).map((row) => within(row).getAllByRole('cell')[1].textContent)
const categoryFilter = () => screen.getByRole('combobox', { name: 'Category' })

beforeEach(() => {
  // A fresh store each test, as the categorization tests have it
  const store = new Map<string, string>()
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => void store.set(key, value),
    removeItem: (key: string) => void store.delete(key), clear: () => store.clear(), key: () => null, length: 0,
  })
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('TransactionsTab', () => {
  it("agrees with the chart on what isn't sorted yet: the tint, the count, the Not sorted yet button and category", async () => {
    const cat = await renderTab()
    expect(unsortedSummary(cat().allTransactions, cat().overrides).count).toBe(1)

    // The deposit counts as what came in, as Income, untinted, with nothing to choose
    const deposit = screen.getByRole('row', { name: /Zqxw Vlorp/ })
    expect(deposit).not.toHaveClass('tx-row--unsorted')
    expect(within(deposit).getByRole('combobox', { name: /^Category for/ })).toHaveDisplayValue('Income')
    const purchase = screen.getByRole('row', { name: /Zqxw Plonk/ })
    expect(purchase).toHaveClass('tx-row--unsorted')
    expect(within(purchase).getByRole('combobox', { name: /^Category for/ })).toHaveDisplayValue('Choose a category')
    expect(screen.getAllByRole('row').filter((row) => row.classList.contains('tx-row--unsorted'))).toHaveLength(1)

    const button = screen.getByRole('button', { name: 'Not sorted yet (1)' })
    fireEvent.click(button)
    expect(screen.getByText('1 of 3 transactions')).toBeInTheDocument()
    const byButton = listed()
    expect(byButton).toEqual(['Zqxw Plonk'])
    fireEvent.click(button)

    fireEvent.change(categoryFilter(), { target: { value: 'Uncategorized' } })
    expect(within(categoryFilter()).getByRole('option', { name: 'Not sorted yet' })).toBeInTheDocument()
    expect(listed()).toEqual(byButton)
    fireEvent.change(categoryFilter(), { target: { value: 'Income' } })
    expect(listed()).toEqual(['PayrollACME PAYROLL', 'Zqxw Vlorp'])
  })

  it('keeps a row picked a category from the Not sorted yet list, with its Undo, until a filter changes', async () => {
    await renderTab()
    fireEvent.click(screen.getByRole('button', { name: 'Not sorted yet (1)' }))
    fireEvent.change(screen.getByRole('combobox', { name: /^Category for Zqxw Plonk/ }), { target: { value: 'Shopping' } })

    expect(screen.getByRole('button', { name: 'Not sorted yet (0)' })).toHaveAttribute('aria-pressed', 'true')
    expect(listed()).toEqual(['Zqxw Plonk'])
    fireEvent.click(screen.getByRole('button', { name: 'Undo the correction to Shopping' }))
    expect(screen.getByRole('button', { name: 'Not sorted yet (1)' })).toBeInTheDocument()
    fireEvent.change(screen.getByRole('combobox', { name: /^Category for Zqxw Plonk/ }), { target: { value: 'Shopping' } })
    expect(listed()).toEqual(['Zqxw Plonk'])

    fireEvent.change(screen.getByLabelText('Search'), { target: { value: 'plonk' } })
    expect(screen.getByText('No transactions match.')).toBeInTheDocument()
  })
})
