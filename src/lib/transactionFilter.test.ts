import { describe, it, expect } from 'vitest'
import { categoriesIn, filterTransactions } from './transactionFilter'
import type { TransactionQuery } from './transactionFilter'
import type { Transaction } from './types'
import { formatMoney } from './money'
import { storeName, unsortedSummary } from './unsorted'

function tx(id: string, fields: Partial<Transaction>): Transaction {
  return {
    id, date: new Date(2024, 0, 1), description: 'MERCHANT', amount: 10, type: 'debit',
    category: 'Dining', subcategory: 'Restaurant', sourceFile: 'card.csv', ...fields,
  }
}

const rows = [
  tx('a', { description: 'CORNER BAKERY', amount: 35.59, subcategory: 'Coffee Shop' }),
  tx('b', { description: 'FUEL STOP 12', category: 'Transport', subcategory: 'Gas', amount: 41.2, sourceFile: 'checking.csv' }),
  tx('c', { description: 'MYSTERY CHARGE', category: 'Other', subcategory: '', amount: 321.68 }),
]
const none: TransactionQuery = { search: '', category: '', ids: null, unsorted: false }
const ids = (found: Transaction[]) => found.map((t) => t.id)

describe('filterTransactions', () => {
  it('returns the rows as they are when nothing is set', () => {
    expect(filterTransactions(rows, none, {})).toBe(rows)
    expect(filterTransactions(rows, { ...none, search: '   ' }, {})).toBe(rows)
  })

  it('finds every word, in any case or order, in the description, category, subcategory, file or amount', () => {
    expect(ids(filterTransactions(rows, { ...none, search: 'coffee bakery' }, {}))).toEqual(['a'])
    expect(ids(filterTransactions(rows, { ...none, search: 'checking TRANSPORT' }, {}))).toEqual(['b'])
    expect(ids(filterTransactions(rows, { ...none, search: '$321.68' }, {}))).toEqual(['c'])
    // As the table shows amounts, with a minus sign, or a hyphen as typed
    expect(ids(filterTransactions(rows, { ...none, search: formatMoney(-321.68, { cents: true, signed: true }) }, {}))).toEqual(['c'])
    expect(ids(filterTransactions(rows, { ...none, search: '-$321.68' }, {}))).toEqual(['c'])
    expect(ids(filterTransactions(rows, { ...none, search: '+35.59' }, {}))).toEqual(['a'])
    expect(ids(filterTransactions(rows, { ...none, search: 'corner fuel' }, {}))).toEqual([])
  })

  it('matches the category the table shows: a correction, or Not sorted yet for a row no one classified', () => {
    expect(ids(filterTransactions(rows, { ...none, category: 'Uncategorized' }, {}))).toEqual(['c'])
    // Found by the name it shows, not its key
    expect(ids(filterTransactions(rows, { ...none, search: 'not sorted' }, {}))).toEqual(['c'])
    expect(ids(filterTransactions(rows, { ...none, search: 'uncategorized' }, {}))).toEqual([])
    expect(ids(filterTransactions(rows, { ...none, category: 'Other' }, {}))).toEqual([])
    const corrected = { a: 'Shopping' }
    expect(ids(filterTransactions(rows, { ...none, category: 'Shopping' }, corrected))).toEqual(['a'])
    expect(ids(filterTransactions(rows, { ...none, category: 'Dining' }, corrected))).toEqual([])
    // The app's subcategory went with the app's category
    expect(ids(filterTransactions(rows, { ...none, search: 'coffee' }, corrected))).toEqual([])
    // A subcategory picked with a correction is found in its place
    expect(ids(filterTransactions(rows, { ...none, search: 'electronics' }, corrected, { a: 'Electronics' }))).toEqual(['a'])
    expect(ids(filterTransactions(rows, { ...none, search: 'coffee' }, { a: 'Dining' }, { a: 'Restaurant' }))).toEqual([])
  })

  it('finds a row by the store name the table shows', () => {
    const shop = [tx('w', { description: 'WHOLEFDS #10 MARKET ST', category: 'Groceries' }), ...rows]
    expect(storeName(shop[0])).toBe('Whole Foods')
    expect(ids(filterTransactions(shop, { ...none, search: 'whole foods' }, {}))).toEqual(['w'])
  })

  it('keeps only the purchases not sorted yet, as many as the Not sorted yet line counts', () => {
    const more = [
      ...rows,
      tx('d', { description: 'QWZX DEPOSIT', type: 'credit', category: 'Income', subcategory: '' }),
      tx('e', { description: 'QWZX PET SPA', category: 'Other', subcategory: '' }),
    ]
    const found = filterTransactions(more, { ...none, unsorted: true }, {})
    // Money in that isn't sorted counts as what came in, not here, as the line has it
    expect(ids(found)).toEqual(['c', 'e'])
    expect(found).toHaveLength(unsortedSummary(more, {}).count)
    // The category of that name lists the same rows, and the deposit is Income
    expect(filterTransactions(more, { ...none, category: 'Uncategorized' }, {})).toEqual(found)
    expect(ids(filterTransactions(more, { ...none, category: 'Income' }, {}))).toEqual(['d'])
    expect(categoriesIn(more, {})).toEqual(['Dining', 'Income', 'Uncategorized', 'Transport'])
    expect(ids(filterTransactions(more, { ...none, unsorted: true }, { c: 'Shopping' }))).toEqual(['e'])
    expect(ids(filterTransactions(more, { ...none, unsorted: true, search: 'pet' }, {}))).toEqual(['e'])
  })

  it('keeps the rows held whatever else is set, though not outside a clicked flow', () => {
    const held = new Set(['a', 'c'])
    expect(ids(filterTransactions(rows, { ...none, unsorted: true, held }, { c: 'Health' }))).toEqual(['a', 'c'])
    expect(ids(filterTransactions(rows, { ...none, unsorted: true, held, ids: new Set(['c']) }, {}))).toEqual(['c'])
  })

  it("keeps a clicked flow's rows, and the other filters still apply", () => {
    const flow = new Set(['a', 'b'])
    expect(ids(filterTransactions(rows, { ...none, ids: flow }, {}))).toEqual(['a', 'b'])
    expect(ids(filterTransactions(rows, { ...none, ids: flow, category: 'Transport' }, {}))).toEqual(['b'])
    expect(ids(filterTransactions(rows, { ...none, ids: flow, search: 'mystery' }, {}))).toEqual([])
  })
})

describe('categoriesIn', () => {
  it('lists the categories the rows show under, once each, in the order of their names on screen', () => {
    // Uncategorized shows as Not sorted yet
    expect(categoriesIn([...rows, rows[0]], { b: 'Travel' })).toEqual(['Dining', 'Uncategorized', 'Travel'])
  })
})

describe('filterTransactions with HTML entities in a description', () => {
  it('finds a description by what the table shows, with its entities decoded', () => {
    const escaped = [tx('e', { description: 'PLRV&#39;S TOOLS &AMP; GARDEN' }), ...rows]
    expect(ids(filterTransactions(escaped, { ...none, search: "plrv's & garden" }, {}))).toEqual(['e'])
    expect(ids(filterTransactions(escaped, { ...none, search: '&amp;' }, {}))).toEqual([])
  })
})
