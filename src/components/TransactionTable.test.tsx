import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'
import { readFileSync } from 'fs'
import { resolve } from 'path'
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
    overrides: {}, subcategories: {}, correctionInfo: {}, correctionCount: 0, correctionsKept: true,
    ...handlers, ...props,
  }
  const view = render(<TransactionTable {...all} />)
  return { ...handlers, rerender: (next: Partial<TableProps>) => view.rerender(<TransactionTable {...all} {...next} />) }
}

type Report = (entries: { contentRect: { width: number; height: number } }[]) => void

/**
 * Lays the table out as wide as `width`, as ResizeObserver reports it. Every element watched is
 * reported the same box: the table reads its width, and its filters their `height`
 */
function atWidth(width: number, height = 0) {
  const observers: Report[] = []
  vi.stubGlobal('ResizeObserver', class {
    constructor(callback: Report) {
      observers.push(callback)
    }
    observe() {}
    disconnect() {}
  })
  return () => act(() => observers.forEach((report) => report([{ contentRect: { width, height } }])))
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
    // The corrected row's subcategory was the app's: it goes; the others keep theirs, the app's words off Other's list
    const parts = screen.getAllByRole('combobox', { name: /^Subcategory for/ }) as HTMLSelectElement[]
    expect(parts.map((part) => part.value)).toEqual(['Misc', 'Misc', ''])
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

  it("picks a row's subcategory beside its category, from its category's parts or none", () => {
    const school = [
      { ...tx('tx-1', 'QWZX ACADEMY BURSAR', 4200, 3), category: 'Education', subcategory: 'Tutoring' },
      { ...tx('tx-2', 'QWZX ACADEMY BURSAR', 250, 10), category: 'Education', subcategory: 'Tutoring' },
      { ...tx('tx-3', 'ONLINE TRANSFER', 500, 11), category: 'Transfer', subcategory: 'Transfer' },
    ]
    const { onOverride } = renderTable({
      transactions: school, overrides: { 'tx-2': 'Other' }, subcategories: { 'tx-2': 'Donation' }, correctionCount: 1,
      correctionInfo: {
        'tx-1': { merchant: 'QWZX ACADEMY BURSAR', others: 0 },
        'tx-2': { merchant: 'QWZX ACADEMY BURSAR', others: 1, source: 'row', subcategory: 'Donation' },
      },
    })
    const tuition = screen.getByRole('combobox', { name: 'Subcategory for Qwzx Academy Bursar on Jan 3' })
    expect(tuition).toHaveDisplayValue('Tutoring')
    expect(within(tuition).getAllByRole('option').map((o) => o.textContent)).toEqual(['None', 'Tuition', 'Student Loan', 'Tutoring', 'Online Course', 'Test Prep'])
    fireEvent.change(tuition, { target: { value: 'Tuition' } })
    expect(onOverride).toHaveBeenCalledWith('tx-1', 'Education', 'Tuition')
    fireEvent.change(tuition, { target: { value: '' } })
    expect(onOverride).toHaveBeenLastCalledWith('tx-1', 'Education', '')
    // A category change is the category's alone
    fireEvent.change(screen.getByRole('combobox', { name: 'Category for Qwzx Academy Bursar on Jan 3' }), { target: { value: 'Dining' } })
    expect(onOverride).toHaveBeenLastCalledWith('tx-1', 'Dining')

    expect(screen.getByRole('combobox', { name: 'Subcategory for Qwzx Academy Bursar on Jan 10' })).toHaveDisplayValue('Donation')
    expect(screen.getByRole('button', { name: 'Undo the correction to Other › Donation' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Apply to 1 more from QWZX ACADEMY BURSAR' })).toHaveAttribute('title', expect.stringContaining('category and subcategory'))
    // A transfer has no parts to pick
    expect(screen.queryByRole('combobox', { name: 'Subcategory for Online Transfer on Jan 11' })).toBeNull()
  })

  it("offers a row's correction to its merchant while the merchant's differs in its subcategory", () => {
    const rows2 = [{ ...tx('tx-1', 'QWZX ACADEMY BURSAR', 4200, 3), category: 'Education', subcategory: 'Tutoring' }]
    const info = { merchant: 'QWZX ACADEMY BURSAR', others: 1, source: 'row' as const, subcategory: 'Tuition', merchantCategory: 'Education' }
    renderTable({ transactions: rows2, overrides: { 'tx-1': 'Education' }, subcategories: { 'tx-1': 'Tuition' }, correctionInfo: { 'tx-1': info } })
    expect(screen.getByRole('button', { name: /Apply to 1 more/ })).toBeInTheDocument()
    cleanup()
    renderTable({
      transactions: rows2, overrides: { 'tx-1': 'Education' }, subcategories: { 'tx-1': 'Tuition' },
      correctionInfo: { 'tx-1': { ...info, merchantSubcategory: 'Tuition' } },
    })
    expect(screen.queryByRole('button', { name: /Apply to/ })).toBeNull()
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
    expect([...newest.querySelectorAll('td')].map(shown)).toEqual(['Jan 2', 'Whole FoodsWHOLEFDS #10 MARKET ST', ' · ', '+$17,520.55'])
    expect(within(newest).getByRole('combobox', { name: 'Category for Whole Foods on Jan 2' })).toHaveDisplayValue('Income')
    expect(within(newest).getByRole('combobox', { name: 'Subcategory for Whole Foods on Jan 2' })).toHaveDisplayValue('Misc')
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
      'Whole FoodsGroceries › Misc, Jan 29−$178.95',
      'Qwzx Pet SpaNot sorted yet: tap to choose−$128.00',
      'PayrollIncome › Misc, Jan 25+$3,225.00',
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
    fireEvent.change(pick, { target: { value: 'Shopping|' } })
    expect(onOverride).toHaveBeenCalledWith('tx-1', 'Shopping', undefined)
  })

  it("goes back to the app's category with the category alone, and to no part with the category shown", () => {
    const report = atWidth(358)
    const { onOverride } = renderTable({ transactions: rows, overrides: { 'tx-2': 'Dining' }, subcategories: { 'tx-2': 'Restaurant' } })
    report()
    const pick = screen.getByRole('combobox', { name: 'Category for Whole Foods on Jan 29' })
    expect(pick).toHaveDisplayValue('Dining › Restaurant')
    // Groceries alone, as the desktop's category pick: the app's category, so the correction is undone
    fireEvent.change(pick, { target: { value: 'Groceries|' } })
    expect(onOverride).toHaveBeenLastCalledWith('tx-2', 'Groceries', undefined)
    // Dining alone, the category it shows: Dining with no part
    fireEvent.change(pick, { target: { value: 'Dining|' } })
    expect(onOverride).toHaveBeenLastCalledWith('tx-2', 'Dining', '')
  })

  it('chooses the category and its part in one pick, each category grouped under its name', () => {
    const report = atWidth(358)
    const school = { ...tx('tx-7', 'QWZX ACADEMY BURSAR', 4200, 20), category: 'Education', subcategory: 'Tutoring' }
    const { onOverride } = renderTable({ transactions: [school], overrides: { 'tx-7': 'Education' }, subcategories: { 'tx-7': 'Tuition' } })
    report()
    expect(screen.getByRole('listitem')).toHaveTextContent('Education › Tuition, Jan 20')
    const pick = screen.getByRole('combobox', { name: 'Category for Qwzx Academy Bursar on Jan 20' })
    expect(pick).toHaveDisplayValue('Education › Tuition')
    const education = within(pick).getByRole('group', { name: 'Education' })
    expect(within(education).getAllByRole('option').map((o) => o.textContent)).toEqual([
      'Education', 'Education › Tuition', 'Education › Student Loan', 'Education › Tutoring', 'Education › Online Course', 'Education › Test Prep',
    ])
    expect(within(within(pick).getByRole('group', { name: 'Other' })).getByRole('option', { name: 'Other › Donation' })).toBeInTheDocument()
    fireEvent.change(pick, { target: { value: 'Other|Donation' } })
    expect(onOverride).toHaveBeenCalledWith('tx-7', 'Other', 'Donation')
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

describe('TransactionTable mid-list', () => {
  const rows = [tx('tx-1', 'CORNER GROCER', 80, 5), tx('tx-2', 'FUEL STOP', 41.2, 12)]
  const bar = (
    <>
      <input aria-label="Search" />
      <select aria-label="Order">
        <option value="newest">Newest first</option>
        <option value="largest">Largest amount</option>
      </select>
      <button type="button">Not sorted yet (1)</button>
    </>
  )

  /** The page scrolled so the count line, over the filters, ends `bottom` px from the window's top */
  function scrolledTo(bottom: number) {
    document.querySelector('.tx-table-header')!.getBoundingClientRect = () => ({ bottom }) as DOMRect
    return vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  }

  // The next frame, at once
  beforeEach(() => vi.stubGlobal('requestAnimationFrame', (draw: FrameRequestCallback) => { draw(0); return 0 }))

  it("brings the list's top back, under the filters, after a change made in them or in the column headers", () => {
    const report = atWidth(900, 68)
    renderTable({ transactions: rows, filters: bar })
    report()
    const scrollTo = scrolledTo(-1200)
    fireEvent.change(screen.getByLabelText('Order'), { target: { value: 'largest' } })
    // To where the filters rest, smoothly
    expect(scrollTo).toHaveBeenLastCalledWith({ top: window.scrollY - 1200, behavior: 'smooth' })
    fireEvent.change(screen.getByLabelText('Search'), { target: { value: 'fuel' } })
    fireEvent.click(screen.getByRole('button', { name: 'Not sorted yet (1)' }))
    fireEvent.click(screen.getByRole('button', { name: 'Store' }))
    expect(scrollTo).toHaveBeenCalledTimes(4)
    // A click that changes nothing, as into the search, leaves the page where it is
    fireEvent.click(screen.getByLabelText('Search'))
    expect(scrollTo).toHaveBeenCalledTimes(4)
  })

  it('moves the page at once where motion is reduced', () => {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query === '(prefers-reduced-motion: reduce)', media: query }))
    const report = atWidth(900, 68)
    renderTable({ transactions: rows, filters: bar })
    report()
    const scrollTo = scrolledTo(-1200)
    fireEvent.change(screen.getByLabelText('Order'), { target: { value: 'largest' } })
    expect(scrollTo).toHaveBeenCalledWith({ top: window.scrollY - 1200, behavior: 'auto' })
  })

  it("leaves the page where it is while the list's top is in view", () => {
    const report = atWidth(900, 68)
    renderTable({ transactions: rows, filters: bar })
    report()
    const scrollTo = scrolledTo(40)
    fireEvent.change(screen.getByLabelText('Order'), { target: { value: 'largest' } })
    fireEvent.click(screen.getByRole('button', { name: 'Store' }))
    expect(scrollTo).not.toHaveBeenCalled()
  })

  it('leaves the page where it is after a change made anywhere else, as a click on the chart', () => {
    const report = atWidth(900, 68)
    const { rerender } = renderTable({ transactions: rows, filters: bar })
    report()
    const scrollTo = scrolledTo(-1200)
    rerender({ transactions: [rows[1]], listing: 'from the chart' })
    expect(screen.getByText('1 of 2 transactions')).toBeInTheDocument()
    expect(scrollTo).not.toHaveBeenCalled()
  })
})

describe('TransactionTable in the page', () => {
  const rows = [tx('tx-1', 'CORNER GROCER', 80, 5), tx('tx-2', 'FUEL STOP', 41.2, 12)]

  /** The app's stylesheet in the page, as main.tsx loads it, while `check` runs */
  function styled(check: () => void) {
    const style = document.head.appendChild(document.createElement('style'))
    style.textContent = readFileSync(resolve(__dirname, '../styles/global.css'), 'utf8')
    try {
      check()
    } finally {
      style.remove()
    }
  }

  /**
   * The boxes from a row up to the table's card, the card included, that scroll or cut the rows short.
   * None may: a box that scrolls, or hides what overflows it, would also keep what's pinned in it from
   * pinning to the window
   */
  function boxes(row: Element): string[] {
    const found: string[] = []
    for (let el: Element | null = row; el; el = el.parentElement) {
      const { overflowY, maxHeight } = getComputedStyle(el)
      if (['auto', 'scroll', 'hidden'].includes(overflowY) || (maxHeight !== '' && maxHeight !== 'none')) found.push(el.className || el.tagName)
      if (el.classList.contains('tx-table-wrap')) break
    }
    return found
  }

  it('lists the rows in the page, with no box of their own to scroll, and pins the filters and column headers over them', () => {
    styled(() => {
      const report = atWidth(900, 68)
      renderTable({ transactions: rows, filters: <input aria-label="Search" /> })
      report()
      const card = screen.getByRole('table').closest('.tx-table-wrap') as HTMLElement
      for (const row of screen.getAllByRole('row')) expect(boxes(row)).toEqual([])
      expect(getComputedStyle(screen.getByLabelText('Search').parentElement!).position).toBe('sticky')
      expect(getComputedStyle(screen.getAllByRole('columnheader')[0]).position).toBe('sticky')
      // The column headers pinned under the filters, as tall as they are
      expect(card.style.getPropertyValue('--tx-pin-height')).toBe('68px')
    })
  })

  it('is never wider than its card: the columns share its width, and a long store is cut short', () => {
    styled(() => {
      const report = atWidth(600)
      const long = tx('tx-9', 'QWZX EXTRAORDINARILY LONG STORE NAME FOR A VERY SMALL BAKERY ON MAIN STREET', 18.4, 3)
      renderTable({ transactions: [...rows, long] })
      report()
      expect(getComputedStyle(screen.getByRole('table')).tableLayout).toBe('fixed')
      const [date, store, category, amount] = screen.getAllByRole('columnheader')
      // The store's width is what the others leave
      expect([date, category, amount].map((th) => getComputedStyle(th).width)).toEqual(['128px', '32%', '144px'])
      expect(getComputedStyle(store).width).toBe('auto')
      const name = screen.getByText(/^Qwzx Extraordinarily/)
      expect(getComputedStyle(name)).toMatchObject({ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' })
      // The picks narrow to their column
      for (const pick of screen.getAllByRole('combobox')) expect(getComputedStyle(pick).maxWidth).toBe('100%')
    })
  })

  it('lists the rows in the page on a phone too, and pins nothing there', () => {
    styled(() => {
      const report = atWidth(358, 240)
      renderTable({ transactions: rows, filters: <input aria-label="Search" /> })
      report()
      for (const item of screen.getAllByRole('listitem')) expect(boxes(item)).toEqual([])
      expect(getComputedStyle(screen.getByLabelText('Search').parentElement!).position).not.toBe('sticky')
    })
  })
})
