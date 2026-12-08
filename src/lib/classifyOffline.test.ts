import { describe, it, expect } from 'vitest'
import { classifyOffline, withOfflineAnswer } from './classifyOffline'
import { loadMerchantDict } from './merchantDict'
import { defaultCategory } from './classification'
import type { LoadedFile, Transaction } from './types'

function loadedFile(name: string, rows: Pick<Transaction, 'id' | 'description' | 'amount' | 'type' | 'date'>[]): LoadedFile {
  return {
    id: `file-${name}`,
    name,
    rawHeaders: [],
    transactions: rows.map((r) => ({
      ...r,
      category: defaultCategory(r.type),
      subcategory: '',
      sourceFile: name,
    })),
  }
}

const checking = loadedFile('checking.csv', [
  { id: 'out', description: 'EXT TRNSFR TO SAV', amount: 500, type: 'debit', date: new Date(2024, 0, 10) },
  { id: 'coffee', description: 'STARBUCKS 1234', amount: 6.5, type: 'debit', date: new Date(2024, 0, 11) },
])
const savings = loadedFile('savings.csv', [
  { id: 'in', description: 'DEPOSIT', amount: 500, type: 'credit', date: new Date(2024, 0, 11) },
])

const categoryOf = (files: LoadedFile[], id: string) =>
  files.flatMap((f) => f.transactions).find((tx) => tx.id === id)

describe('classifyOffline', () => {
  it('marks both sides of a cross-file pair as Transfer and classifies the rest', () => {
    const result = classifyOffline([checking, savings])
    expect(categoryOf(result, 'out')?.category).toBe('Transfer')
    expect(categoryOf(result, 'in')?.category).toBe('Transfer')
    expect(categoryOf(result, 'coffee')?.category).toBe('Dining')
  })

  it('releases a row whose partner file is removed', () => {
    const before = classifyOffline([checking, savings])
    const afterRemove = classifyOffline(before.filter((f) => f.name !== 'savings.csv'))
    expect(categoryOf(afterRemove, 'out')).toMatchObject({ category: 'Other', subcategory: '' })
    expect(categoryOf(afterRemove, 'coffee')?.category).toBe('Dining')
  })

  it('restores the classification a row had before it was paired, a Claude answer included', () => {
    const classified: LoadedFile = {
      ...checking,
      transactions: checking.transactions.map((tx) =>
        tx.id === 'out' ? { ...tx, category: 'Shopping', subcategory: 'Online Retail' } : tx,
      ),
    }
    const paired = classifyOffline([classified, savings])
    expect(categoryOf(paired, 'out')).toMatchObject({ category: 'Transfer', subcategory: '' })
    const released = classifyOffline(paired.filter((f) => f.name !== 'savings.csv'))
    expect(categoryOf(released, 'out')).toMatchObject({ category: 'Shopping', subcategory: 'Online Retail' })
    expect(categoryOf(released, 'out')?.beforeTransfer).toBeUndefined()
  })

  it('keeps an answer without a subcategory instead of overwriting it with an offline match', () => {
    const answered: LoadedFile = {
      ...checking,
      transactions: checking.transactions.map((tx) => (tx.id === 'coffee' ? { ...tx, category: 'Shopping', subcategory: '' } : tx)),
    }
    expect(categoryOf(classifyOffline([answered]), 'coffee')).toMatchObject({ category: 'Shopping', subcategory: '' })
  })

  it("fills a credit Claude skipped (categorize's Other placeholder) from the offline layers", () => {
    const skipped = loadedFile('checking.csv', [{ id: 'pay', description: 'STARBUCKS 1234', amount: 6.5, type: 'credit', date: new Date(2024, 0, 11) }])
    const placeholder: LoadedFile = { ...skipped, transactions: skipped.transactions.map((tx) => ({ ...tx, category: 'Other', subcategory: '' })) }
    expect(categoryOf(classifyOffline([placeholder]), 'pay')?.subcategory).not.toBe('')
  })

  it('files a returned peer payment with the payments it undoes, with the dictionary loaded', async () => {
    await loadMerchantDict()
    const returned: Transaction = {
      id: 'ret', date: new Date(2024, 0, 10), description: 'ZELLE PAYMENT RETURNED JANE DOE', amount: 100,
      type: 'credit', category: 'Income', subcategory: '', sourceFile: 'checking.csv',
    }
    expect(withOfflineAnswer(returned)).toMatchObject({ category: 'Other', subcategory: 'Peer Payment' })
  })

  it("doesn't read a peer payment's payee as a dictionary brand", async () => {
    await loadMerchantDict()
    const sent: Transaction = {
      id: 'p', date: new Date(2024, 0, 10), description: 'ZELLE TO PARIS HILTON', amount: 80,
      type: 'debit', category: 'Other', subcategory: '', sourceFile: 'checking.csv',
    }
    expect(withOfflineAnswer(sent)).toMatchObject({ category: 'Other', subcategory: 'Peer Payment' })
  })

  it("files a returned peer payment from a payee whose surname is a brand with the peer payments", async () => {
    await loadMerchantDict()
    const returned: Transaction = {
      id: 'r', date: new Date(2024, 0, 10), description: 'ZELLE PAYMENT RETURNED PARIS HILTON', amount: 80,
      type: 'credit', category: 'Income', subcategory: '', sourceFile: 'checking.csv',
    }
    expect(withOfflineAnswer(returned)).toMatchObject({ category: 'Other', subcategory: 'Peer Payment' })
  })

  it("files a store card's payment as a card payment, not the store", async () => {
    await loadMerchantDict()
    const paid: Transaction = {
      id: 'c', date: new Date(2024, 0, 10), description: 'TARGET CARD PMT', amount: 300,
      type: 'debit', category: 'Other', subcategory: '', sourceFile: 'checking.csv',
    }
    expect(withOfflineAnswer(paid)).toMatchObject({ category: 'Other', subcategory: 'Card Payment' })
  })

  it("files a store card's bounced payment with its payment, not under the store, with the dictionary loaded", async () => {
    await loadMerchantDict()
    const bounced: Transaction = {
      id: 'b', date: new Date(2024, 0, 10), description: 'TARGET CARD PMT RETURN', amount: 90,
      type: 'credit', category: 'Income', subcategory: '', sourceFile: 'checking.csv',
    }
    expect(withOfflineAnswer(bounced)).toMatchObject({ category: 'Other', subcategory: 'Card Payment' })
  })
})
