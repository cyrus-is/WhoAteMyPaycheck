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
  describe('one account split across two overlapping exports', () => {
    const HEADERS = ['Date', 'Description', 'Debit', 'Credit']
    const shared = (prefix: string) => [
      { id: `${prefix}-g`, description: 'GROCER ONE', amount: 80, type: 'debit' as const, date: new Date(2024, 2, 2) },
      { id: `${prefix}-f`, description: 'FUEL STOP', amount: 40, type: 'debit' as const, date: new Date(2024, 2, 5) },
      { id: `${prefix}-p`, description: 'PHARMACY', amount: 22, type: 'debit' as const, date: new Date(2024, 2, 9) },
    ]
    const exportOf = (name: string, rows: Parameters<typeof loadedFile>[1]) => ({ ...loadedFile(name, rows), rawHeaders: HEADERS })

    it('nets a peer payment in one export with its return only in the other', () => {
      const a = exportOf('chk-q1.csv', [...shared('a'), { id: 'pay-a', description: 'ZELLE TO JOHN SMITH', amount: 500, type: 'debit', date: new Date(2024, 2, 28) }])
      const b = exportOf('chk-mar-apr.csv', [...shared('b'),
        { id: 'pay-b', description: 'ZELLE TO JOHN SMITH', amount: 500, type: 'debit', date: new Date(2024, 2, 28) },
        { id: 'back', description: 'ZELLE RETURNED JOHN SMITH', amount: 500, type: 'credit', date: new Date(2024, 3, 3) }])
      const result = classifyOffline([a, b])
      expect(categoryOf(result, 'pay-b')?.duplicateOf).toBe('pay-a')
      expect(categoryOf(result, 'pay-a')?.category).toBe('Transfer')
      expect(categoryOf(result, 'back')?.category).toBe('Transfer')
    })

    it("gives a duplicate its twin's classification, a Claude answer included", () => {
      const a = exportOf('chk-q1.csv', shared('a'))
      a.transactions[2] = { ...a.transactions[2], category: 'Healthcare', subcategory: 'Pharmacy' }
      const b = exportOf('chk-mar-apr.csv', shared('b'))
      const result = classifyOffline([a, b])
      expect(categoryOf(result, 'b-p')).toMatchObject({ duplicateOf: 'a-p', category: 'Healthcare', subcategory: 'Pharmacy' })
    })

    it('nets a bill in one export with its reversal only in the other', () => {
      const a = exportOf('chk-q1.csv', [...shared('a'), { id: 'bill-a', description: 'MR COOPER ACH DEBIT', amount: 2000, type: 'debit', date: new Date(2024, 2, 28) }])
      const b = exportOf('chk-mar-apr.csv', [...shared('b'),
        { id: 'bill-b', description: 'MR COOPER ACH DEBIT', amount: 2000, type: 'debit', date: new Date(2024, 2, 28) },
        { id: 'rev', description: 'MR COOPER ACH DEBIT', amount: 2000, type: 'credit', date: new Date(2024, 3, 2) }])
      const result = classifyOffline([a, b])
      expect(categoryOf(result, 'bill-a')?.category).toBe('Transfer')
      expect(categoryOf(result, 'rev')?.category).toBe('Transfer')
      expect(categoryOf(result, 'bill-b')?.duplicateOf).toBe('bill-a')
    })
  })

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

  it.each([
    ['UBER EATS*PIZZA DELIVERY', 'Dining', 'Food Delivery'],
    ['UBER *EATS', 'Dining', 'Food Delivery'],
    ['UBEREATS', 'Dining', 'Food Delivery'],
    ['UBER *TRIP', 'Transport', 'Rideshare'],
    ['UBER* PENDING', 'Transport', 'Rideshare'],
    ['UBER PENDING SEATTLE WA', 'Transport', 'Rideshare'],
    ['PETSMART GROOMING #0712', 'Shopping', 'Shopping'],
    ['PETCO.COM 877-738-6742', 'Shopping', 'Online Retail'],
  ])('files %j under %s / %s, with the dictionary loaded', async (description, category, subcategory) => {
    await loadMerchantDict()
    const spent: Transaction = {
      id: 'u', date: new Date(2024, 0, 10), description, amount: 30,
      type: 'debit', category: 'Other', subcategory: '', sourceFile: 'checking.csv',
    }
    expect(withOfflineAnswer(spent)).toMatchObject({ category, subcategory })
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
