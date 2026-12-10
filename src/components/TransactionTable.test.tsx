import { afterEach, describe, it, expect, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'
import type { Transaction } from '../lib/types'
import { TransactionTable } from './TransactionTable'
import { SortHeaders } from './SortHeaders'

function tx(id: string, description: string, amount: number, day: number): Transaction {
  return { id, date: new Date(2024, 0, day), description, amount, type: 'debit', category: 'Other', subcategory: 'Misc', sourceFile: 'a.csv' }
}

type TableProps = Parameters<typeof TransactionTable>[0]

function renderTable(props: Partial<TableProps> & Pick<TableProps, 'transactions'>) {
  const handlers = { onOverride: vi.fn(), onRemember: vi.fn(), onUndo: vi.fn(), onForget: vi.fn(), onForgetAll: vi.fn() }
  const all: TableProps = {
    total: props.transactions.length, sort: 'newest', listing: '', head: <SortHeaders sort="newest" onSort={vi.fn()} />,
    overrides: {}, correctionInfo: {}, correctionCount: 0, correctionsKept: true,
    ...handlers, ...props,
  }
  const view = render(<TransactionTable {...all} />)
  return { ...handlers, rerender: (next: Partial<TableProps>) => view.rerender(<TransactionTable {...all} {...next} />) }
}

/** Lays the table out as wide as `width`, as ResizeObserver reports it */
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

/** An element's text as it reads on screen: a select shows only its choice, and here nothing */
function shown(el: Element): string {
  const copy = el.cloneNode(true) as Element
  copy.querySelectorAll('select').forEach((select) => select.remove())
  return copy.textContent ?? ''
}

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('TransactionTable corrections', () => {
  const rows = [tx('tx-1', 'CORNER GROCER', 80, 5), tx('tx-2', 'CORNER GROCER', 12, 9), tx('tx-3', 'FUEL STOP', 41.2, 12)]

  it("offers a corrected row's category for its merchant's other rows, and no link that would publish the row", () => {
    const handlers = renderTable({
      transactions: rows,
      overrides: { 'tx-1': 'Dining' },
      correctionInfo: {
        'tx-1': { merchant: 'CORNER GROCER', others: 1, source: 'row' },
        'tx-2': { merchant: 'CORNER GROCER', others: 1 },
        'tx-3': { merchant: 'FUEL STOP', others: 0 },
      },
      correctionCount: 1,
    })
    fireEvent.click(screen.getByRole('button', { name: 'Apply to 1 more from CORNER GROCER' }))
    expect(handlers.onRemember).toHaveBeenCalledWith('tx-1')
    fireEvent.click(screen.getByRole('button', { name: 'Undo the correction to Dining' }))
    expect(handlers.onUndo).toHaveBeenCalledWith('tx-1')
    // Nothing offers to send the bank's description anywhere, such as a public issue
    expect(screen.queryByRole('link')).toBeNull()
    expect(screen.getByText(/1 correction kept in this browser/)).toBeTruthy()
    // The corrected row's subcategory was the app's: it goes; the others keep theirs
    expect(screen.getAllByText(/· Misc/)).toHaveLength(2)
  })

  it("says which rows take their merchant's correction, and forgets it or every correction on request", () => {
    const handlers = renderTable({
      transactions: rows,
      overrides: { 'tx-1': 'Dining', 'tx-2': 'Dining' },
      correctionInfo: {
        'tx-1': { merchant: 'CORNER GROCER', others: 1, source: 'row', merchantCategory: 'Dining' },
        'tx-2': { merchant: 'CORNER GROCER', others: 1, source: 'merchant', merchantCategory: 'Dining' },
        'tx-3': { merchant: 'FUEL STOP', others: 0 },
      },
      correctionCount: 2,
    })
    expect(screen.queryByRole('button', { name: /Apply to/ })).toBeNull()
    expect(screen.getByText('Remembered for CORNER GROCER')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Forget the correction for CORNER GROCER' }))
    expect(handlers.onForget).toHaveBeenCalledWith('tx-2')
    const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true)
    fireEvent.click(screen.getByRole('button', { name: 'Forget all' }))
    expect(handlers.onForgetAll).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Forget all' }))
    expect(handlers.onForgetAll).toHaveBeenCalledTimes(1)
    expect(confirm).toHaveBeenCalledWith(expect.stringContaining('Forget all 2 corrections?'))
  })

  it('asks for the category of a row no one has sorted, and a pick is a correction', () => {
    const unsorted = { ...rows[2], subcategory: '' }
    const { onOverride, rerender } = renderTable({ transactions: [unsorted] })
    const pick = screen.getByRole('combobox', { name: 'Category for Fuel Stop on Jan 12' })
    expect(pick).toHaveDisplayValue('Choose a category')
    expect(pick).toHaveClass('tx-category-select--unsorted')
    expect(screen.getByRole('row', { name: /Fuel Stop/ })).toHaveClass('tx-row--unsorted')
    fireEvent.change(pick, { target: { value: 'Transport' } })
    expect(onOverride).toHaveBeenCalledWith('tx-3', 'Transport')

    rerender({ overrides: { 'tx-3': 'Transport' }, correctionCount: 1 })
    expect(screen.getByRole('combobox', { name: 'Category for Fuel Stop on Jan 12' })).toHaveDisplayValue('Transport')
    expect(screen.queryByRole('option', { name: 'Choose a category' })).toBeNull()
  })

  it("shows money in that no one has sorted as Income, as the chart counts it, with nothing to choose", () => {
    const deposit = { ...tx('tx-9', 'ZQXW VLORP', 250, 14), type: 'credit' as const, category: 'Income', subcategory: '' }
    renderTable({ transactions: [deposit] })
    const pick = screen.getByRole('combobox', { name: 'Category for Zqxw Vlorp on Jan 14' })
    expect(pick).toHaveDisplayValue('Income')
    expect(pick).not.toHaveClass('tx-category-select--unsorted')
    expect(screen.getByRole('row', { name: /Zqxw Vlorp/ })).not.toHaveClass('tx-row--unsorted')
    expect(screen.queryByRole('option', { name: 'Choose a category' })).toBeNull()
  })

  it('shows no correction count when there is none, and says when corrections are not kept', () => {
    renderTable({ transactions: rows })
    expect(screen.queryByText(/corrections?/)).toBeNull()
    cleanup()
    renderTable({
      transactions: rows, overrides: { 'tx-1': 'Dining' }, correctionCount: 1, correctionsKept: false,
      correctionInfo: { 'tx-1': { merchant: 'CORNER GROCER', others: 0, source: 'row' } },
    })
    expect(screen.getByText(/1 correction for this visit only/)).toBeTruthy()
  })
})

describe('TransactionTable columns', () => {
  it('lists the date, the store over the bank line, the category and the signed amount, newest first', () => {
    const rows = [
      tx('tx-1', 'LANDLORD LLC', 2818.63, 1),
      { ...tx('tx-2', 'WHOLEFDS #10 MARKET ST', 17520.55, 2), type: 'credit' as const, category: 'Income' },
    ]
    renderTable({ transactions: rows })
    expect(screen.getAllByRole('columnheader').map((th) => th.textContent)).toEqual(['Date▼', 'Store', 'Category', 'Amount'])
    const [, newest, oldest] = screen.getAllByRole('row')
    expect([...newest.querySelectorAll('td')].map(shown)).toEqual(['Jan 2', 'Whole FoodsWHOLEFDS #10 MARKET ST', ' · Misc', '+$17,520.55'])
    expect(within(newest).getByRole('combobox', { name: 'Category for Whole Foods on Jan 2' })).toHaveDisplayValue('Income')
    expect(within(oldest).getByText('−$2,818.63')).toBeInTheDocument()
    // The type and the file are no column of their own
    expect(screen.queryByText('debit')).toBeNull()
    expect(screen.queryByText('a.csv')).toBeNull()
  })

  it('says how many rows the filters leave, and keeps the filters in view when none match', () => {
    renderTable({ transactions: [], total: 3, filters: <input aria-label="Search" /> })
    expect(screen.getByText('0 of 3 transactions')).toBeTruthy()
    expect(screen.getByText('No transactions match.')).toBeTruthy()
    expect(screen.getByLabelText('Search')).toBeTruthy()
  })

  it('shows a description and its merchant with HTML entities decoded', () => {
    const rows = [tx('tx-1', 'QWZX TOOLS &AMP; GARDEN 12', 12, 1), tx('tx-2', 'QWZX TOOLS &AMP; GARDEN 12', 30, 2)]
    renderTable({
      transactions: rows, overrides: { 'tx-2': 'Shopping' }, correctionCount: 1,
      correctionInfo: { 'tx-2': { merchant: 'QWZX TOOLS &AMP; GARDEN', others: 1, source: 'merchant', merchantCategory: 'Shopping' } },
    })
    // The store's name says it all, so the bank's line isn't shown again under it
    expect(screen.getAllByText('Qwzx Tools & Garden 12')).toHaveLength(2)
    expect(screen.getByText('Remembered for QWZX TOOLS & GARDEN')).toBeTruthy()
    expect(screen.queryByText(/&AMP;/)).toBeNull()
  })
})

describe('TransactionTable on a phone', () => {
  const rows = [
    { ...tx('tx-1', 'QWZX PET SPA', 128, 28), subcategory: '' },
    { ...tx('tx-2', 'WHOLEFDS #10 MARKET ST', 178.95, 29), category: 'Groceries' },
    { ...tx('tx-3', 'PAYROLL', 3225, 25), type: 'credit' as const, category: 'Income' },
  ]

  it('lists each row as the store, over its category and date, beside the amount, with no table', () => {
    const report = atWidth(358)
    renderTable({ transactions: rows })
    report()
    expect(screen.queryByRole('table')).toBeNull()
    const items = screen.getAllByRole('listitem')
    expect(items.map(shown)).toEqual([
      'Whole FoodsGroceries, Jan 29−$178.95',
      'Qwzx Pet SpaNot sorted yet: tap to choose−$128.00',
      'PayrollIncome, Jan 25+$3,225.00',
    ])
    expect(items[1]).toHaveClass('tx-item--unsorted')
  })

  it("chooses a row's category from the row, and keeps what can be done with a correction", () => {
    const report = atWidth(358)
    const { onOverride, onUndo } = renderTable({
      transactions: rows, overrides: { 'tx-2': 'Dining' }, correctionCount: 1,
      correctionInfo: { 'tx-2': { merchant: 'WHOLEFDS MARKET ST', others: 0, source: 'row' } },
    })
    report()
    const [corrected, unsorted] = screen.getAllByRole('listitem')
    expect(within(corrected).getByText('Dining, Jan 29')).toBeInTheDocument()
    fireEvent.click(within(corrected).getByRole('button', { name: 'Undo the correction to Dining' }))
    expect(onUndo).toHaveBeenCalledWith('tx-2')
    const pick = within(unsorted).getByRole('combobox', { name: 'Category for Qwzx Pet Spa on Jan 28' })
    expect(pick).toHaveDisplayValue('Choose a category')
    fireEvent.change(pick, { target: { value: 'Shopping' } })
    expect(onOverride).toHaveBeenCalledWith('tx-1', 'Shopping')
  })

  it('lists the rows from the first frame in a phone-wide window, before the table is measured', () => {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query === '(max-width: 599px)', media: query }))
    renderTable({ transactions: rows })
    expect(screen.queryByRole('table')).toBeNull()
    expect(screen.getAllByRole('listitem')).toHaveLength(3)
  })

  it('stays a table as wide as a computer shows it', () => {
    const report = atWidth(900)
    renderTable({ transactions: rows })
    report()
    expect(screen.getByRole('table')).toBeInTheDocument()
    expect(screen.queryByRole('listitem')).toBeNull()
  })
})
