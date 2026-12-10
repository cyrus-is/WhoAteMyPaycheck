import { describe, it, expect } from 'vitest'
import { tableRows } from './tableRows'
import { columnDirection, SORT_LABELS, SORT_MENU, sortByColumn, sortKeys, sortRows } from './tableSort'
import type { SortColumn, TableSort } from './tableSort'
import type { Transaction } from './types'

function tx(id: string, day: number, description: string, amount: number, fields: Partial<Transaction> = {}): Transaction {
  return {
    id, date: new Date(2026, 0, day), description, amount, type: 'debit', category: 'Shopping', subcategory: '',
    sourceFile: 'card.csv', ...fields,
  }
}

// A paycheck, the largest; a refund, money in; purchases, two of them of one amount on different days
const ROWS = [
  tx('pay', 1, 'ACME PAYROLL', 3200, { type: 'credit', category: 'Income' }),
  tx('rent', 2, 'QWZX PROPERTIES', 1800, { category: 'Housing', subcategory: 'Rent' }),
  tx('refund', 3, 'ZQXW OUTFITTERS', 45, { type: 'credit', category: 'Shopping', subcategory: 'Clothing' }),
  tx('bakery', 4, 'BRIGHT BAKERY', 12.5, { category: 'Dining', subcategory: 'Cafes' }),
  tx('noodles', 5, 'ALDER NOODLES', 12.5, { category: 'Dining', subcategory: 'Restaurants' }),
  tx('kiosk', 6, 'QWZX KIOSK', 30, { category: 'Other', subcategory: '' }),
]

const order = (sort: TableSort, rows = ROWS) => sortRows(tableRows(rows, {}), sort).map((row) => row.tx.id)

describe('sortRows', () => {
  it('lists by date, newest or oldest first', () => {
    expect(order('newest')).toEqual(['kiosk', 'noodles', 'bakery', 'refund', 'rent', 'pay'])
    expect(order('oldest')).toEqual(['pay', 'rent', 'refund', 'bakery', 'noodles', 'kiosk'])
  })

  it('lists by size, money in alongside money out, and the newest of one size first', () => {
    expect(order('largest')).toEqual(['pay', 'rent', 'refund', 'kiosk', 'noodles', 'bakery'])
    // The refund came in, and sits by its size among what went out
    expect(order('smallest')).toEqual(['noodles', 'bakery', 'kiosk', 'refund', 'rent', 'pay'])
  })

  it("lists by the store's name, either way, whatever its case", () => {
    expect(order('store-az')).toEqual(['noodles', 'bakery', 'pay', 'kiosk', 'rent', 'refund'])
    expect(order('store-za')).toEqual(['refund', 'rent', 'kiosk', 'pay', 'bakery', 'noodles'])
    const cased = [tx('a', 1, 'alder noodles', 5), tx('b', 2, 'Bright Bakery', 5)]
    expect(order('store-az', cased)).toEqual(['a', 'b'])
  })

  it('lists by category as the table names it, then its subcategory', () => {
    // Not sorted yet goes by that name, after Income; Dining's Cafes before its Restaurants
    expect(order('category-az')).toEqual(['bakery', 'noodles', 'rent', 'pay', 'kiosk', 'refund'])
    expect(order('category-za')).toEqual(['refund', 'kiosk', 'pay', 'rent', 'noodles', 'bakery'])
  })

  it('breaks a tie the newest first, and keeps rows of one day as given', () => {
    const tied = [tx('early', 1, 'ALDER NOODLES', 9), tx('late', 8, 'ALDER NOODLES', 9), tx('also-late', 8, 'ALDER NOODLES', 9)]
    for (const sort of ['largest', 'smallest', 'store-az', 'store-za', 'category-az', 'category-za'] as const) {
      expect(order(sort, tied)).toEqual(['late', 'also-late', 'early'])
    }
    expect(order('oldest', tied)).toEqual(['early', 'late', 'also-late'])
  })

  it('places a row by the keys held for it, not its own', () => {
    const rows = tableRows(ROWS, {})
    const held = new Map(rows.map((row) => [row.tx.id, sortKeys(row)]))
    // The kiosk picked Dining stays where Not sorted yet put it while its keys are held
    const picked = tableRows(ROWS, { kiosk: 'Dining' })
    expect(sortRows(picked, 'category-az').map((row) => row.tx.id)).toEqual(['kiosk', 'bakery', 'noodles', 'rent', 'pay', 'refund'])
    expect(sortRows(picked, 'category-az', held).map((row) => row.tx.id)).toEqual(order('category-az'))
  })
})

describe('the column headers', () => {
  const columns: SortColumn[] = ['date', 'store', 'category', 'amount']

  it("set a column's first order, and the other way on a second click", () => {
    expect(sortByColumn('date', 'largest')).toBe('newest')
    expect(sortByColumn('date', 'newest')).toBe('oldest')
    expect(sortByColumn('date', 'oldest')).toBe('newest')
    expect(sortByColumn('amount', 'newest')).toBe('largest')
    expect(sortByColumn('amount', 'largest')).toBe('smallest')
    expect(sortByColumn('store', 'category-az')).toBe('store-az')
    expect(sortByColumn('store', 'store-az')).toBe('store-za')
    expect(sortByColumn('category', 'store-za')).toBe('category-az')
    expect(sortByColumn('category', 'category-az')).toBe('category-za')
  })

  it('say which way the rows run under the one column they are listed by', () => {
    const directions = (sort: TableSort) => columns.map((column) => columnDirection(column, sort))
    expect(directions('newest')).toEqual(['descending', undefined, undefined, undefined])
    expect(directions('oldest')).toEqual(['ascending', undefined, undefined, undefined])
    expect(directions('store-az')).toEqual([undefined, 'ascending', undefined, undefined])
    expect(directions('store-za')).toEqual([undefined, 'descending', undefined, undefined])
    expect(directions('category-az')).toEqual([undefined, undefined, 'ascending', undefined])
    expect(directions('category-za')).toEqual([undefined, undefined, 'descending', undefined])
    expect(directions('largest')).toEqual([undefined, undefined, undefined, 'descending'])
    expect(directions('smallest')).toEqual([undefined, undefined, undefined, 'ascending'])
  })

  it('reach every order, and the menu names its six', () => {
    const reached = new Set(columns.flatMap((column) => [sortByColumn(column, 'newest'), sortByColumn(column, sortByColumn(column, 'newest'))]))
    expect([...reached].sort()).toEqual(Object.keys(SORT_LABELS).sort())
    expect(SORT_MENU.map((sort) => SORT_LABELS[sort])).toEqual([
      'Newest first', 'Oldest first', 'Largest amount', 'Smallest amount', 'Store A–Z', 'Category A–Z',
    ])
  })
})
