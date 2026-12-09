import { describe, it, expect } from 'vitest'
import type { Transaction } from './types'
import { hasUnnamed, holdersNamed, holdersOf, nameOf, peopleIn, withName } from './people'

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
    expect(nameOf(jane, {})).toBe('JANE DOE')
    expect(nameOf(checking, {})).toBe('')
    let names = withName({}, checking, '  Shared  ')
    names = withName(names, jane, 'Jane')
    expect(peopleIn(holdersOf(rows), names)).toEqual(['Jane', 'JOHN DOE', 'Shared'])
    expect(nameOf(checking, names)).toBe('  Shared  ')
    expect(nameOf(jane, withName(names, jane, ''))).toBe('')
  })

  it("lists an account's exports beside each card, but no entry made only of rows another export holds", () => {
    // A row with no card member counted once, as the twin of a row with one
    const twins = [tx('tx-1', 'a.csv', { holder: 'JANE DOE' }), tx('tx-2', 'b.csv', { account: 'a.csv', duplicateOf: 'tx-1' })]
    expect(holdersOf(twins).map(({ holder, files, rows: count }) => ({ holder, files, count }))).toEqual([
      { holder: 'JANE DOE', files: ['a.csv', 'b.csv'], count: 1 },
    ])
  })

  it("keeps an account's name when its earliest export, which the account is named after, is removed", () => {
    const names = withName({}, holdersOf(rows)[2], 'Shared')
    const later = [tx('tx-4', 'checking-2.csv', { account: 'checking-2.csv' })]
    expect(nameOf(holdersOf(later)[0], names)).toBe('Shared')
  })

  it('names each person once whatever the capitals, and finds their rows', () => {
    const [jane, john, checking] = holdersOf(rows)
    const names = withName(withName(withName({}, jane, 'Jane Doe'), john, 'jane doe'), checking, 'Shared')
    expect(peopleIn(holdersOf(rows), names)).toEqual(['Jane Doe', 'Shared'])
    expect(holdersNamed(holdersOf(rows), names, 'JANE DOE').map((h) => h.holder)).toEqual(['JANE DOE', 'JOHN DOE'])
    // Capitals fold as the parser's do: a card member WEISS is the Weiß typed for another account
    expect(peopleIn(holdersOf(rows), withName(withName({}, jane, 'WEISS'), checking, 'Weiß'))).toEqual(['WEISS', 'JOHN DOE'])
    // José with its accent as one character, and as two
    expect(peopleIn(holdersOf(rows), withName(withName({}, jane, 'Jos\u00e9'), checking, 'Jose\u0301'))).toEqual(['Jos\u00e9', 'JOHN DOE'])
    expect(hasUnnamed(holdersOf(rows), names)).toBe(false)
    expect(hasUnnamed(holdersOf(rows), {})).toBe(true)
    expect(holdersNamed(holdersOf(rows), {}, '').map((h) => h.account)).toEqual(['checking.csv'])
  })
})
