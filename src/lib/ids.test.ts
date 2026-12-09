import { describe, it, expect } from 'vitest'
import { continueIdsPast, newFileId, newTransactionId } from './ids'
import { detectFormat, parseTransactions } from './parser'
import type { LoadedFile, Transaction } from './types'

const number = (id: string) => Number(id.split('-')[1])

function file(id: string, txIds: string[]): LoadedFile {
  const transactions: Transaction[] = txIds.map((txId) => ({
    id: txId, date: new Date(2024, 0, 5), description: 'CORNER GROCER', amount: 10, type: 'debit',
    category: 'Groceries', subcategory: '', sourceFile: 'checking.csv',
  }))
  return { id, name: 'checking.csv', rawHeaders: [], transactions }
}

describe('ids', () => {
  it('gives each new file and transaction an id of its own', () => {
    expect(newFileId()).not.toBe(newFileId())
    expect(newTransactionId()).not.toBe(newTransactionId())
  })

  it("continues past a restored visit's ids, so a file dropped after it shares none of them", () => {
    const top = number(newTransactionId()) + 5000
    continueIdsPast([file(`file-${number(newFileId()) + 900}`, [`tx-${top - 1}`, `tx-${top}`])])
    expect(number(newFileId())).toBeGreaterThan(900)

    const rows = [{ Date: '01/05/2024', Description: 'CORNER GROCER', Amount: '-10.00' }]
    const { transactions } = parseTransactions('later.csv', rows, detectFormat(Object.keys(rows[0]), rows))
    expect(number(transactions[0].id)).toBe(top + 1)
  })

  it("never goes back to an id it gave, and ignores ids it didn't give", () => {
    const before = number(newTransactionId())
    continueIdsPast([file('checking.csv', ['tx-1', 'tx-abc', 'tx-1e9', 'tx--5', 'row-99999'])])
    expect(number(newTransactionId())).toBe(before + 1)
  })
})
