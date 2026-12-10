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

type Filters = ReturnType<typeof useTableFilters>

/** The tab as App has it: the rows read from a file, the table's filters, and the user's corrections */
function Tab({ onState, onFilters }: { onState: (cat: CategorizationState) => void; onFilters?: (filters: Filters) => void }) {
  const cat = useCategorization('', false)
  onState(cat)
  const filters = useTableFilters(cat.allTransactions, cat.overrides, buildSankeyData(cat.allTransactions, cat.overrides))
  onFilters?.(filters)
  return <TransactionsTab cat={cat} filters={filters} total={cat.allTransactions.length} />
}

async function renderTab(onFilters?: (filters: Filters) => void) {
  let cat: CategorizationState | null = null
  render(<Tab onState={(state) => { cat = state }} onFilters={onFilters} />)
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
  vi.restoreAllMocks()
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

  describe('the order', () => {
    const orderMenu = () => screen.getByRole('combobox', { name: 'Order' })
    const header = (name: string) => screen.getByRole('button', { name })
    const sortedBy = () => screen.getAllByRole('columnheader').filter((th) => th.hasAttribute('aria-sort'))
      .map((th) => [th.textContent, th.getAttribute('aria-sort')])

    it('lists the rows in the order the Order menu chooses, newest first to start', async () => {
      await renderTab()
      expect(orderMenu()).toHaveDisplayValue('Newest first')
      expect(within(orderMenu()).getAllByRole('option').map((o) => o.textContent)).toEqual([
        'Newest first', 'Oldest first', 'Largest amount', 'Smallest amount', 'Store A–Z', 'Category A–Z',
      ])
      expect(listed()).toEqual(['PayrollACME PAYROLL', 'Zqxw Plonk', 'Zqxw Vlorp'])
      const orders = { oldest: 'Oldest first', largest: 'Largest amount', smallest: 'Smallest amount', 'store-az': 'Store A–Z', 'category-az': 'Category A–Z' }
      const lists = Object.entries(orders).map(([sort, label]) => {
        fireEvent.change(orderMenu(), { target: { value: sort } })
        expect(orderMenu()).toHaveDisplayValue(label)
        return listed()
      })
      expect(lists).toEqual([
        ['Zqxw Vlorp', 'Zqxw Plonk', 'PayrollACME PAYROLL'],
        // By size, money in beside money out
        ['PayrollACME PAYROLL', 'Zqxw Vlorp', 'Zqxw Plonk'],
        ['Zqxw Plonk', 'Zqxw Vlorp', 'PayrollACME PAYROLL'],
        ['PayrollACME PAYROLL', 'Zqxw Plonk', 'Zqxw Vlorp'],
        // Income, the deposit with no subcategory first, then Not sorted yet
        ['Zqxw Vlorp', 'PayrollACME PAYROLL', 'Zqxw Plonk'],
      ])
    })

    it("sets the order from a column's header, the other way on a second click, and says which way", async () => {
      await renderTab()
      expect(sortedBy()).toEqual([['Date▼', 'descending']])
      fireEvent.click(header('Amount'))
      expect(orderMenu()).toHaveDisplayValue('Largest amount')
      expect(sortedBy()).toEqual([['Amount▼', 'descending']])
      expect(listed()).toEqual(['PayrollACME PAYROLL', 'Zqxw Vlorp', 'Zqxw Plonk'])
      fireEvent.click(header('Amount'))
      expect(orderMenu()).toHaveDisplayValue('Smallest amount')
      expect(sortedBy()).toEqual([['Amount▲', 'ascending']])

      // Store Z–A is no choice of the menu's, but it shows while the rows are in that order
      fireEvent.click(header('Store'))
      fireEvent.click(header('Store'))
      expect(orderMenu()).toHaveDisplayValue('Store Z–A')
      expect(sortedBy()).toEqual([['Store▼', 'descending']])
      expect(listed()).toEqual(['Zqxw Vlorp', 'Zqxw Plonk', 'PayrollACME PAYROLL'])
      fireEvent.change(orderMenu(), { target: { value: 'oldest' } })
      expect(sortedBy()).toEqual([['Date▲', 'ascending']])
      expect(within(orderMenu()).queryByRole('option', { name: 'Store Z–A' })).toBeNull()
    })

    it('keeps the order through Show all, which clears only the filters', async () => {
      await renderTab()
      fireEvent.change(orderMenu(), { target: { value: 'largest' } })
      fireEvent.change(categoryFilter(), { target: { value: 'Income' } })
      expect(listed()).toEqual(['PayrollACME PAYROLL', 'Zqxw Vlorp'])
      fireEvent.click(screen.getByRole('button', { name: 'Show all' }))
      expect(categoryFilter()).toHaveDisplayValue('All categories')
      expect(orderMenu()).toHaveDisplayValue('Largest amount')
      expect(listed()).toEqual(['PayrollACME PAYROLL', 'Zqxw Vlorp', 'Zqxw Plonk'])
    })

    it("keeps a row picked a category in its place, with its Undo, until the order or a filter changes", async () => {
      await renderTab()
      fireEvent.click(header('Category'))
      expect(listed()).toEqual(['Zqxw Vlorp', 'PayrollACME PAYROLL', 'Zqxw Plonk'])
      // Dining comes before Income, but the row stays where it was picked
      fireEvent.change(screen.getByRole('combobox', { name: /^Category for Zqxw Plonk/ }), { target: { value: 'Dining' } })
      expect(listed()).toEqual(['Zqxw Vlorp', 'PayrollACME PAYROLL', 'Zqxw Plonk'])
      fireEvent.click(screen.getByRole('button', { name: 'Undo the correction to Dining' }))
      fireEvent.change(screen.getByRole('combobox', { name: /^Category for Zqxw Plonk/ }), { target: { value: 'Dining' } })
      expect(listed()).toEqual(['Zqxw Vlorp', 'PayrollACME PAYROLL', 'Zqxw Plonk'])

      fireEvent.change(screen.getByLabelText('Search'), { target: { value: 'zqxw' } })
      expect(listed()).toEqual(['Zqxw Plonk', 'Zqxw Vlorp'])
      fireEvent.change(screen.getByLabelText('Search'), { target: { value: '' } })
      expect(listed()).toEqual(['Zqxw Plonk', 'Zqxw Vlorp', 'PayrollACME PAYROLL'])
    })

    it('keeps a row picked a part in its place too, until the order changes', async () => {
      await renderTab()
      fireEvent.click(header('Category'))
      expect(listed()).toEqual(['Zqxw Vlorp', 'PayrollACME PAYROLL', 'Zqxw Plonk'])
      // Tax Refund comes after Payroll among Income's parts, but the row stays where it was picked
      fireEvent.change(screen.getByRole('combobox', { name: /^Subcategory for Zqxw Vlorp/ }), { target: { value: 'Tax Refund' } })
      expect(screen.getByRole('combobox', { name: /^Subcategory for Zqxw Vlorp/ })).toHaveDisplayValue('Tax Refund')
      expect(listed()).toEqual(['Zqxw Vlorp', 'PayrollACME PAYROLL', 'Zqxw Plonk'])
      fireEvent.change(orderMenu(), { target: { value: 'newest' } })
      fireEvent.change(orderMenu(), { target: { value: 'category-az' } })
      expect(listed()).toEqual(['PayrollACME PAYROLL', 'Zqxw Vlorp', 'Zqxw Plonk'])
    })

    it('re-sorts at once a row whose category changed outside the table, as from the Sort screen', async () => {
      const cat = await renderTab()
      const id = (description: string) => cat().allTransactions.find((tx) => tx.description === description)!.id
      fireEvent.click(header('Category'))
      expect(listed()).toEqual(['Zqxw Vlorp', 'PayrollACME PAYROLL', 'Zqxw Plonk'])
      // A store's pick on the Sort screen: Dining comes first
      act(() => cat().handleSortStore(id('ZQXW PLONK'), 'Dining'))
      expect(listed()).toEqual(['Zqxw Plonk', 'Zqxw Vlorp', 'PayrollACME PAYROLL'])

      // A pick in the table holds its row, while another store picked outside it moves
      fireEvent.change(screen.getByRole('combobox', { name: /^Category for Zqxw Vlorp/ }), { target: { value: 'Transfer' } })
      expect(listed()).toEqual(['Zqxw Plonk', 'Zqxw Vlorp', 'PayrollACME PAYROLL'])
      act(() => cat().handleSortStore(id('ACME PAYROLL'), 'Childcare'))
      expect(listed()).toEqual(['PayrollACME PAYROLL', 'Zqxw Plonk', 'Zqxw Vlorp'])
      // Forget all, from the table's header, moves every row to where it now goes
      vi.spyOn(window, 'confirm').mockReturnValue(true)
      fireEvent.click(screen.getByRole('button', { name: 'Forget all' }))
      expect(listed()).toEqual(['Zqxw Vlorp', 'PayrollACME PAYROLL', 'Zqxw Plonk'])
    })

    it("shows a new order or filter from the list's top when it's chosen mid-list, and not one from a click on the chart", async () => {
      let filters: Filters | null = null
      const cat = await renderTab((now) => { filters = now })
      // Scrolled down the list, the count line over the filters far above the window, and the next frame drawn at once
      document.querySelector('.tx-table-header')!.getBoundingClientRect = () => ({ bottom: -900 }) as DOMRect
      const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
      vi.stubGlobal('requestAnimationFrame', (draw: FrameRequestCallback) => { draw(0); return 0 })

      // A click on one of the chart's nodes lists only its row, and leaves the page where it is
      const chart = buildSankeyData(cat().allTransactions, cat().overrides)
      const node = chart.nodes.find((n) => n.transactionIds?.length === 1)!
      act(() => filters!.pick({ source: node.id }))
      expect(screen.getByRole('button', { name: /^Stop showing only/ })).toBeInTheDocument()
      expect(listed()).toHaveLength(1)
      expect(scrollTo).not.toHaveBeenCalled()

      // The Order menu, chosen from the pinned filters, shows the new order from its top
      fireEvent.change(orderMenu(), { target: { value: 'oldest' } })
      expect(scrollTo).toHaveBeenCalledTimes(1)
      // As does letting go of the chart's pick there
      fireEvent.click(screen.getByRole('button', { name: /^Stop showing only/ }))
      expect(listed()).toHaveLength(3)
      expect(scrollTo).toHaveBeenCalledTimes(2)
    })

    it('lists the rows on a phone in the order the Order menu chooses', async () => {
      vi.stubGlobal('matchMedia', (query: string) => ({ matches: query === '(max-width: 599px)', media: query }))
      await renderTab()
      expect(screen.queryByRole('table')).toBeNull()
      const stores = () => screen.getAllByRole('listitem').map((item) => item.querySelector('.tx-item__store')?.textContent)
      expect(stores()).toEqual(['Payroll', 'Zqxw Plonk', 'Zqxw Vlorp'])
      fireEvent.change(orderMenu(), { target: { value: 'smallest' } })
      expect(stores()).toEqual(['Zqxw Plonk', 'Zqxw Vlorp', 'Payroll'])
      fireEvent.change(orderMenu(), { target: { value: 'store-az' } })
      expect(stores()).toEqual(['Payroll', 'Zqxw Plonk', 'Zqxw Vlorp'])
    })
  })
})
