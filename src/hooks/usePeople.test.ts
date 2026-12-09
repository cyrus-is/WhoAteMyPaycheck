import { describe, it, expect } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import type { LoadedFile, Transaction } from '../lib/types'
import { detectFormat, parseTransactions } from '../lib/parser'
import { classifyOffline } from '../lib/classifyOffline'
import { usePeople } from './usePeople'

function tx(id: string, sourceFile: string, holder?: string): Transaction {
  return {
    id, date: new Date(2024, 0, 5), description: 'CORNER GROCER', amount: 10, type: 'debit', category: 'Groceries',
    subcategory: '', sourceFile, ...(holder ? { holder } : {}),
  }
}

/** Rows as App hands them over: one loaded file per source file */
function asFiles(rows: Transaction[]): LoadedFile[] {
  const names = [...new Set(rows.map((r) => r.sourceFile))]
  return names.map((name) => ({ id: name, name, rawHeaders: [], transactions: rows.filter((r) => r.sourceFile === name) }))
}

describe('usePeople', () => {
  const rows = [tx('tx-1', 'card.csv', 'JANE DOE'), tx('tx-2', 'card.csv', 'JOHN DOE'), tx('tx-3', 'checking.csv')]
  const ids = (shown: Transaction[]) => shown.map((r) => r.id)

  it("shows the person chosen, or the rows with no one named, and everyone's when the choice names no one", () => {
    const { result } = renderHook(() => usePeople(rows, asFiles(rows)))
    expect(result.current.people).toEqual(['JANE DOE', 'JOHN DOE'])
    act(() => result.current.choose('john doe'))
    expect(result.current.person).toBe('JOHN DOE')
    expect(ids(result.current.shown)).toEqual(['tx-2'])
    act(() => result.current.choose(''))
    expect(ids(result.current.shown)).toEqual(['tx-3'])

    // Naming the checking account leaves no rows without a name: the choice falls back to everyone
    act(() => result.current.name(result.current.holders[2], 'Shared'))
    expect(result.current.person).toBeNull()
    expect(ids(result.current.shown)).toEqual(['tx-1', 'tx-2', 'tx-3'])

    act(() => result.current.choose('JOHN DOE'))
    act(() => result.current.name(result.current.holders[1], 'Johnny'))
    expect(result.current.person).toBeNull()
  })

  it('applies no choice while fewer than two people are named', () => {
    const { result } = renderHook(() => usePeople(rows, asFiles(rows)))
    act(() => result.current.choose('JANE DOE'))
    act(() => result.current.name(result.current.holders[1], ''))
    expect(result.current.people).toEqual(['JANE DOE'])
    expect(result.current.person).toBeNull()
    expect(result.current.shown).toBe(rows)
  })
})

let n = 0
function file(name: string, headers: string[], rows: string[][]): LoadedFile {
  const records = rows.map((r) => Object.fromEntries(headers.map((h, i) => [h, r[i] ?? ''])))
  const { transactions } = parseTransactions(name, records, detectFormat(headers, records))
  return { id: `file-${++n}`, name, rawHeaders: headers, transactions }
}
/** What App hands usePeople: the counted rows, and the files */
function wire(files: LoadedFile[]): [Transaction[], LoadedFile[]] {
  const classified = classifyOffline(files)
  return [classified.flatMap((f) => f.transactions).filter((tx) => !tx.duplicateOf), classified]
}
function hook(files: LoadedFile[]) {
  return renderHook(({ fs }) => usePeople(...wire(fs)), { initialProps: { fs: files } })
}
const AMEX = ['Date', 'Description', 'Card Member', 'Account #', 'Amount']
const J = ['JANE DOE', 'XXXXX1234']
const K = ['JOHN DOE', 'XXXXX1242']
const CHK = ['Date', 'Description', 'Amount']
const jan = [['01/05/2024', 'CORNER GROCER', '-10.00'], ['01/16/2024', 'FUEL STOP', '-20.00'], ['01/20/2024', 'CAFE LUNA', '-5.00'], ['01/28/2024', 'BOOK NOOK', '-12.00']]
const janFeb = [['01/16/2024', 'FUEL STOP', '-20.00'], ['01/20/2024', 'CAFE LUNA', '-5.00'], ['01/28/2024', 'BOOK NOOK', '-12.00'], ['02/10/2024', 'HARDWARE HUT', '-40.00'], ['02/20/2024', 'PIZZA PALACE', '-25.00']]
const mar = [['03/02/2024', 'GYM CLUB', '-50.00'], ['03/08/2024', 'BARBER', '-30.00'], ['03/20/2024', 'TAXI CO', '-15.00'], ['03/25/2024', 'DELI', '-9.00']]

describe('usePeople as exports join and leave', () => {
  it('a card first seen in a later joined export can be renamed', () => {
    const a = file('activity.csv', AMEX, [['01/03/2024', 'CORNER GROCER', ...J, '10.00'], ['01/10/2024', 'FUEL STOP', ...J, '20.00'], ['01/20/2024', 'CAFE LUNA', ...J, '5.00'], ['01/25/2024', 'BOOK NOOK', ...J, '12.00']])
    const b = file('activity (1).csv', AMEX, [['01/20/2024', 'CAFE LUNA', ...J, '5.00'], ['01/25/2024', 'BOOK NOOK', ...J, '12.00'], ['02/05/2024', 'HARDWARE HUT', ...K, '40.00'], ['02/12/2024', 'PIZZA PALACE', ...K, '25.00']])
    const { result } = hook([a, b])
    act(() => result.current.name(result.current.holders.find((h) => h.holder === 'JOHN DOE')!, 'Johnny'))
    expect(result.current.people).toEqual(['JANE DOE', 'Johnny'])
    act(() => result.current.choose('Johnny'))
    expect(result.current.shown.map((r) => r.description)).toEqual(['HARDWARE HUT', 'PIZZA PALACE'])
  })

  it('a name typed before a later export joined survives removing the earliest', () => {
    const a = file('checking.csv', CHK, jan)
    const b = file('checking-2.csv', CHK, janFeb)
    const c = file('savings.csv', ['Posted Date', 'Payee', 'Amount'], [['04/01/2024', 'INTEREST', '-1.00']])
    const { result, rerender } = hook([a, c])
    act(() => result.current.name(result.current.holders[0], 'Jane'))
    rerender({ fs: [a, c, b] })
    rerender({ fs: [c, b] })
    expect(result.current.holders.map((h) => [h.account, result.current.names[h.key]])).toEqual([['savings.csv', undefined], ['checking-2.csv', 'Jane']])
  })

  it('an all-duplicate re-download keeps the name after the earliest goes', () => {
    const a = file('checking.csv', CHK, janFeb)
    const b = file('checking-2.csv', CHK, janFeb.slice(0, 4))
    const { result, rerender } = hook([a, b])
    act(() => result.current.name(result.current.holders[0], 'Jane'))
    rerender({ fs: [b] })
    expect(result.current.people).toEqual(['Jane'])
  })

  it('an export named on its own keeps its name when a bridging export joins it', () => {
    const a = file('jan.csv', CHK, jan)
    const b = file('mar.csv', CHK, mar)
    const { result, rerender } = hook([a, b])
    act(() => result.current.name(result.current.holders[1], 'Shared'))
    rerender({ fs: [a, b, file('bridge.csv', CHK, [...janFeb, mar[0], mar[1]])] })
    expect(result.current.holders).toHaveLength(1)
    expect(result.current.people).toEqual(['Shared'])
  })

  it('keeps the person chosen as an export joins the account they were named for', () => {
    const card = file('card.csv', AMEX, [['04/02/2024', 'CORNER GROCER', ...J, '10.00']])
    const a = file('jan.csv', CHK, jan)
    const b = file('mar.csv', CHK, mar)
    const { result, rerender } = hook([card, a, b])
    // Only the March export is named: once the bridge joins it to January's, the account goes by
    // January's name, under which nothing was typed
    act(() => result.current.name(result.current.holders[2], 'Shared'))
    act(() => result.current.choose('Shared'))
    rerender({ fs: [card, a, b, file('bridge.csv', CHK, [...janFeb, mar[0], mar[1]])] })
    expect(result.current.person).toBe('Shared')
  })

  it('a removed export\'s name does not attach to another file loaded under its name', () => {
    const first = file('Activity.csv', CHK, jan)
    const other = file('notes.csv', CHK, mar)
    const { result, rerender } = hook([first, other])
    act(() => result.current.name(result.current.holders[0], 'Jane'))
    rerender({ fs: [other] })
    rerender({ fs: [other, file('Activity.csv', ['Posted Date', 'Payee', 'Amount'], [['04/01/2024', 'RENT PAYMENT', '1800.00']])] })
    expect(result.current.people).toEqual([])
  })

  it('a dropped choice does not come back; typing that keeps the same rows keeps shown stable', () => {
    const t = (id: string, sourceFile: string, holder?: string): Transaction => ({
      id, date: new Date(2024, 0, 5), description: 'X', amount: 1, type: 'debit', category: 'Groceries', subcategory: '', sourceFile, ...(holder ? { holder } : {}),
    })
    const rows = [t('1', 'card.csv', 'JANE DOE'), t('2', 'card.csv', 'JOHN DOE'), t('3', 'checking.csv'), t('4', 'savings.csv')]
    const { result } = renderHook(() => usePeople(rows, asFiles(rows)))
    act(() => result.current.choose('JANE DOE'))
    const before = result.current.shown
    act(() => result.current.name(result.current.holders[2], 'B')) // typing a name for another account
    act(() => result.current.name(result.current.holders[2], 'Bo'))
    expect(result.current.shown).toBe(before)
    act(() => result.current.name(result.current.holders[1], ''))
    act(() => result.current.name(result.current.holders[1], 'JOHN DOE'))
    expect(result.current.person).toBe('JANE DOE') // still two people throughout: Jane, Bo
    act(() => result.current.name(result.current.holders[2], ''))
    act(() => result.current.name(result.current.holders[1], ''))
    expect(result.current.person).toBeNull() // one person: dropped
    act(() => result.current.name(result.current.holders[3], 'Bob'))
    expect(result.current.person).toBeNull() // not resurrected
  })
})

describe('usePeople — a saved visit', () => {
  it("starts from the names kept, dropping those of files that aren't loaded", () => {
    const rows = [tx('tx-1', 'card.csv', 'JANE DOE'), tx('tx-2', 'checking.csv')]
    const saved = { 'card.csv\u0000JANE DOE': 'Jane', 'checking.csv\u0000': 'Joint ZQX', 'gone.csv\u0000': 'ZQX Former' }
    const { result } = renderHook(() => usePeople(rows, asFiles(rows), saved))
    expect(result.current.people).toEqual(['Jane', 'Joint ZQX'])
    expect(result.current.typed).toEqual({ 'card.csv\u0000JANE DOE': 'Jane', 'checking.csv\u0000': 'Joint ZQX' })
  })
})
