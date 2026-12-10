import { describe, it, expect } from 'vitest'
import { mergeCategorization } from './mergeCategorization'
import type { LoadedFile, Transaction } from './types'

function tx(id: string, description: string, fields: Partial<Transaction> = {}): Transaction {
  return {
    id,
    date: new Date(2024, 0, 10),
    description,
    amount: 20,
    type: 'debit',
    category: 'Other',
    subcategory: '',
    sourceFile: 'checking.csv',
    ...fields,
  }
}

const file = (...transactions: Transaction[]): LoadedFile[] => [{ id: 'f', name: 'checking.csv', rawHeaders: [], transactions }]
const rows = (files: LoadedFile[]) => Object.fromEntries(files[0].transactions.map((t) => [t.id, t]))

describe('mergeCategorization', () => {
  it("gives a duplicate its twin's answer: duplicates aren't sent", () => {
    const merged = mergeCategorization(
      file(tx('a', 'CORNER PHARMACY'), tx('b', 'CORNER PHARMACY', { duplicateOf: 'a' })),
      [{ id: 'a', category: 'Healthcare', subcategory: 'Pharmacy' }],
    )
    expect(rows(merged).b).toMatchObject({ category: 'Healthcare', subcategory: 'Pharmacy' })
  })

  it("keeps the run's answer as it came back, even with no subcategory", () => {
    const merged = mergeCategorization(
      file(tx('a', 'NETFLIX.COM', { category: 'Subscriptions', subcategory: 'Streaming' })),
      [{ id: 'a', category: 'Shopping', subcategory: '' }],
    )
    expect(rows(merged).a).toMatchObject({ category: 'Shopping', subcategory: '' })
  })

  it('keeps an answer for a row paired mid-run, for its release', () => {
    const held = tx('a', 'NORTHWIND TRNSFR', { category: 'Transfer', beforeTransfer: { category: 'Other', subcategory: '', source: undefined } })
    const merged = mergeCategorization(file(held), [{ id: 'a', category: 'Shopping', subcategory: 'Online shopping' }])
    expect(rows(merged).a).toMatchObject({ category: 'Transfer', beforeTransfer: { category: 'Shopping', subcategory: 'Online shopping' } })
  })

  it("leaves a row Claude skipped (categorize's placeholder) unanswered, so it is retried", () => {
    const merged = mergeCategorization(file(tx('a', 'ACME CORP', { type: 'credit', category: 'Income' })), [{ id: 'a', category: 'Other', subcategory: '' }])
    expect(rows(merged).a).toMatchObject({ category: 'Income', subcategory: '' })
  })

  it("keeps an offline layer's Transfer over a run's answer", () => {
    const offline = tx('a', 'NORTHWIND TRNSFR', { category: 'Transfer', subcategory: 'Transfer' })
    const merged = mergeCategorization(file(offline), [{ id: 'a', category: 'Shopping', subcategory: 'Online shopping' }])
    expect(rows(merged).a).toBe(offline)
  })

  it("gives a row Claude skipped the offline layers' answer, held or not", () => {
    const merged = mergeCategorization(
      file(
        tx('known', 'NETFLIX.COM', { category: 'Subscriptions', subcategory: 'Streaming' }),
        tx('held', 'NETFLIX.COM', { category: 'Transfer', beforeTransfer: { category: 'Subscriptions', subcategory: 'Streaming', source: undefined } }),
      ),
      [
        { id: 'known', category: 'Other', subcategory: '' },
        { id: 'held', category: 'Other', subcategory: '' },
      ],
    )
    expect(rows(merged).known).toMatchObject({ category: 'Subscriptions', subcategory: 'Streaming' })
    expect(rows(merged).held).toMatchObject({ category: 'Transfer', beforeTransfer: { category: 'Subscriptions', subcategory: 'Streaming' } })
  })
})
