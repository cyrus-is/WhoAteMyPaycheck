import { describe, it, expect } from 'vitest'
import type { Transaction } from './types'
import { hasUnnamed, holdersOf, nameOf, peopleIn, personOf, rowsOf, withName } from './people'

function tx(id: string, sourceFile: string, extra: Partial<Transaction> = {}): Transaction {
  return {
    id, date: new Date(2024, 0, 5), description: 'CORNER GROCER', amount: 10, type: 'debit', category: 'Groceries',
    subcategory: '', sourceFile, ...extra,
  }
}

describe('people', () => {
  const rows = [
    tx('tx-1', 'card.csv', { holder: 'JANE DOE' }),
    tx('tx-2', 'card.csv', { holder: 'JOHN DOE' }),
    tx('tx-3', 'checking.csv'),
    tx('tx-4', 'checking-2.csv', { account: 'checking.csv' }),
    tx('tx-5', 'checking-2.csv', { account: 'checking.csv', duplicateOf: 'tx-3' }),
  ]

  it('lists each account and card once, with its files and the rows it counts', () => {
    expect(holdersOf(rows).map(({ account, holder, files, rows: count }) => ({ account, holder, files, count }))).toEqual([
      { account: 'card.csv', holder: 'JANE DOE', files: ['card.csv'], count: 1 },
      { account: 'card.csv', holder: 'JOHN DOE', files: ['card.csv'], count: 1 },
      { account: 'checking.csv', holder: undefined, files: ['checking.csv', 'checking-2.csv'], count: 2 },
    ])
  })

  it("takes a card member as a row's person until the user names one, and a blank name as none", () => {
    const [jane, , checking] = holdersOf(rows)
    expect(personOf(rows[0], {})).toBe('JANE DOE')
    expect(personOf(rows[2], {})).toBe('')
    let names = withName({}, checking, '  Shared  ')
    names = withName(names, jane, 'Jane')
    expect(rows.map((r) => personOf(r, names))).toEqual(['Jane', 'JOHN DOE', 'Shared', 'Shared', 'Shared'])
    expect(nameOf(checking, names)).toBe('  Shared  ')
    expect(personOf(rows[0], withName(names, jane, ''))).toBe('')
  })

  it("keeps an account's name when its earliest export, which the account is named after, is removed", () => {
    const names = withName({}, holdersOf(rows)[2], 'Shared')
    const later = [tx('tx-4', 'checking-2.csv', { account: 'checking-2.csv' })]
    expect(personOf(later[0], names)).toBe('Shared')
    expect(nameOf(holdersOf(later)[0], names)).toBe('Shared')
  })

  it('names each person once whatever the capitals, and finds their rows', () => {
    const [jane, john, checking] = holdersOf(rows)
    const names = withName(withName(withName({}, jane, 'Jane Doe'), john, 'jane doe'), checking, 'Shared')
    expect(peopleIn(holdersOf(rows), names)).toEqual(['Jane Doe', 'Shared'])
    expect(rowsOf(rows, names, 'JANE DOE').map((r) => r.id)).toEqual(['tx-1', 'tx-2'])
    expect(hasUnnamed(holdersOf(rows), names)).toBe(false)
    expect(hasUnnamed(holdersOf(rows), {})).toBe(true)
    expect(rowsOf(rows, {}, '').map((r) => r.id)).toEqual(['tx-3', 'tx-4', 'tx-5'])
  })
})
