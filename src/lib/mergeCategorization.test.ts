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
  it("keeps the run's answer over an offline match; one without a subcategory takes the category's name", () => {
    const merged = mergeCategorization(
      file(tx('a', 'NETFLIX.COM', { category: 'Subscriptions', subcategory: 'Streaming' })),
      [{ id: 'a', category: 'Shopping', subcategory: '' }],
      { modeChangedRun: true, heldAtStart: new Set() },
    )
    expect(rows(merged).a).toMatchObject({ category: 'Shopping', subcategory: 'Shopping' })
  })

  it('keeps an answer for a row paired mid-run, for its release', () => {
    const held = tx('a', 'NORTHWIND TRNSFR', { category: 'Transfer', beforeTransfer: { category: 'Other', subcategory: '', source: undefined } })
    const merged = mergeCategorization(file(held), [{ id: 'a', category: 'Shopping', subcategory: 'Online shopping' }], {
      modeChangedRun: false,
      heldAtStart: new Set(),
    })
    expect(rows(merged).a).toMatchObject({ category: 'Transfer', beforeTransfer: { category: 'Shopping', subcategory: 'Online shopping' } })
  })

  it("drops a held row's old-mode answer after a mode change, and only then", () => {
    const held = tx('a', 'NORTHWIND TRNSFR', { category: 'Transfer', beforeTransfer: { category: 'Shopping', subcategory: 'Online shopping', source: undefined } })
    const ctx = { heldAtStart: new Set(['a']) }
    expect(rows(mergeCategorization(file(held), [], { ...ctx, modeChangedRun: true })).a.beforeTransfer).toEqual({
      category: 'Other',
      subcategory: '',
      source: undefined,
    })
    expect(rows(mergeCategorization(file(held), [], { ...ctx, modeChangedRun: false })).a).toBe(held)
  })

  it('after a mode change, a row released mid-run drops its old answer and gets the offline layers', () => {
    const merged = mergeCategorization(
      file(
        tx('known', 'NETFLIX.COM', { category: 'Shopping', subcategory: 'Online shopping' }),
        tx('unknown', 'NORTHWIND TRNSFR', { category: 'Shopping', subcategory: 'Online shopping' }),
        tx('never', 'SOUTHWIND GADGETS', { category: 'Shopping', subcategory: 'Online shopping' }),
      ),
      [],
      { modeChangedRun: true, heldAtStart: new Set(['known', 'unknown']) },
    )
    expect(rows(merged).known).toMatchObject({ category: 'Subscriptions', subcategory: 'Streaming' })
    expect(rows(merged).unknown).toMatchObject({ category: 'Other', subcategory: '' })
    // Not held when the run started: no answer came back (a failed row), so it keeps what it had.
    expect(rows(merged).never).toMatchObject({ category: 'Shopping', subcategory: 'Online shopping' })
  })
})
