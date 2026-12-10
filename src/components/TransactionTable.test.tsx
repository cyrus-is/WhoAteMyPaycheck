import { afterEach, describe, it, expect, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { Transaction } from '../lib/types'
import { TransactionTable } from './TransactionTable'

function tx(id: string, description: string, amount: number, day: number): Transaction {
  return { id, date: new Date(2024, 0, day), description, amount, type: 'debit', category: 'Other', subcategory: 'Misc', sourceFile: 'a.csv' }
}

describe('TransactionTable corrections', () => {
  const rows = [tx('tx-1', 'CORNER GROCER', 80, 5), tx('tx-2', 'CORNER GROCER', 12, 9), tx('tx-3', 'FUEL STOP', 41.2, 12)]

  afterEach(() => {
    vi.restoreAllMocks()
  })

  function renderTable(overrides: Record<string, string>, info: Parameters<typeof TransactionTable>[0]['correctionInfo'], count: number, kept = true) {
    const handlers = { onOverride: vi.fn(), onRemember: vi.fn(), onUndo: vi.fn(), onForget: vi.fn(), onForgetAll: vi.fn() }
    render(<TransactionTable transactions={rows} total={rows.length} overrides={overrides} correctionInfo={info} correctionCount={count} correctionsKept={kept} {...handlers} />)
    return handlers
  }

  it("offers a corrected row's category for its merchant's other rows, and no link that would publish the row", () => {
    const handlers = renderTable({ 'tx-1': 'Dining' }, {
      'tx-1': { merchant: 'CORNER GROCER', others: 1, source: 'row' },
      'tx-2': { merchant: 'CORNER GROCER', others: 1 },
      'tx-3': { merchant: 'FUEL STOP', others: 0 },
    }, 1)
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
    const handlers = renderTable({ 'tx-1': 'Dining', 'tx-2': 'Dining' }, {
      'tx-1': { merchant: 'CORNER GROCER', others: 1, source: 'row', merchantCategory: 'Dining' },
      'tx-2': { merchant: 'CORNER GROCER', others: 1, source: 'merchant', merchantCategory: 'Dining' },
      'tx-3': { merchant: 'FUEL STOP', others: 0 },
    }, 2)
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

  it('says a row no classifier has sorted is not sorted yet, until it is corrected', () => {
    const unsorted = { ...rows[2], subcategory: '' }
    const handlers = { onOverride: vi.fn(), onRemember: vi.fn(), onUndo: vi.fn(), onForget: vi.fn(), onForgetAll: vi.fn() }
    const { rerender } = render(<TransactionTable transactions={[unsorted]} total={1} overrides={{}} correctionInfo={{}} correctionCount={0} correctionsKept {...handlers} />)
    expect(screen.getByText('· Not sorted yet')).toBeTruthy()
    rerender(<TransactionTable transactions={[unsorted]} total={1} overrides={{ 'tx-3': 'Transport' }} correctionInfo={{}} correctionCount={1} correctionsKept {...handlers} />)
    expect(screen.queryByText(/Not sorted yet/)).toBeNull()
  })

  it('shows no correction count when there is none, and says when corrections are not kept', () => {
    renderTable({}, {}, 0)
    expect(screen.queryByText(/corrections?/)).toBeNull()
    cleanup()
    renderTable({ 'tx-1': 'Dining' }, { 'tx-1': { merchant: 'CORNER GROCER', others: 0, source: 'row' } }, 1, false)
    expect(screen.getByText(/1 correction for this visit only/)).toBeTruthy()
  })
})

describe('TransactionTable amounts', () => {
  afterEach(cleanup)

  it('shows money out with a minus sign and money in with a plus, with thousands separators', () => {
    const noop = () => {}
    const rows = [tx('tx-1', 'LANDLORD LLC', 2818.63, 1), { ...tx('tx-2', 'PAYROLL', 17520.55, 2), type: 'credit' as const, category: 'Income' }]
    render(
      <TransactionTable
        transactions={rows} total={rows.length}
        overrides={{}} correctionInfo={{}} correctionCount={0} correctionsKept
        onOverride={noop} onRemember={noop} onUndo={noop} onForget={noop} onForgetAll={noop}
      />,
    )
    expect(screen.getByText('−$2,818.63')).toBeTruthy()
    expect(screen.getByText('+$17,520.55')).toBeTruthy()
  })
})

describe('TransactionTable filters', () => {
  afterEach(cleanup)

  it('says how many rows the filters leave, and keeps the filters in view when none match', () => {
    const noop = () => {}
    render(
      <TransactionTable
        transactions={[]} total={3} filters={<input aria-label="Search" />}
        overrides={{}} correctionInfo={{}} correctionCount={0} correctionsKept
        onOverride={noop} onRemember={noop} onUndo={noop} onForget={noop} onForgetAll={noop}
      />,
    )
    expect(screen.getByText('0 of 3 transactions')).toBeTruthy()
    expect(screen.getByText('No transactions match.')).toBeTruthy()
    expect(screen.getByLabelText('Search')).toBeTruthy()
  })
})

describe('TransactionTable descriptions', () => {
  afterEach(cleanup)

  it('shows a description and its merchant with HTML entities decoded', () => {
    const noop = () => {}
    const rows = [tx('tx-1', 'QWZX TOOLS &AMP; GARDEN', 12, 1), tx('tx-2', 'QWZX TOOLS &AMP; GARDEN', 30, 2)]
    render(
      <TransactionTable
        transactions={rows} total={rows.length} overrides={{ 'tx-2': 'Shopping' }}
        correctionInfo={{ 'tx-2': { merchant: 'QWZX TOOLS &AMP; GARDEN', others: 1, source: 'merchant', merchantCategory: 'Shopping' } }}
        correctionCount={1} correctionsKept
        onOverride={noop} onRemember={noop} onUndo={noop} onForget={noop} onForgetAll={noop}
      />,
    )
    expect(screen.getAllByText('QWZX TOOLS & GARDEN')).toHaveLength(2)
    expect(screen.getByText('Remembered for QWZX TOOLS & GARDEN')).toBeTruthy()
    expect(screen.queryByText(/&AMP;/)).toBeNull()
  })
})
