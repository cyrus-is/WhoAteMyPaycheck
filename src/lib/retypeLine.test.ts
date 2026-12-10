import { describe, it, expect } from 'vitest'
import { countMonths, generateBudget } from './budget'
import { budgetStores } from './budgetStores'
import { retypeLine } from './retypeLine'
import type { Retyped } from './retypeLine'
import type { Budget, BudgetLine, BudgetLineType } from './budget-types'
import type { StoreTypes } from './storeTypes'
import type { Transaction } from './types'

let seq = 0
function tx(description: string, month: number, day: number, amount: number, category: string, type: Transaction['type'] = 'debit'): Transaction {
  return { id: `tx-${++seq}`, date: new Date(2024, month, day), description, amount, type, category, subcategory: '', sourceFile: 'a.csv' }
}

const half = { start: '2024-01-01', end: '2024-06-30' }
const LETTERS = 'ABCDEF'
/** A place a month in `category`, each its own store, at these amounts: a Flexible line of their median */
const places = (name: string, category: string, amounts: number[]) =>
  amounts.map((amount, m) => tx(`${name} ${LETTERS[m]}`, m, 12, amount, category))

/** Six months of rent, outings, and a climbing gym charged in May and June only: one-time, as the app reads it */
const rows = [
  ...[0, 1, 2, 3, 4, 5].map((m) => tx('QWZX PROPERTY MGMT', m, 1, 1800, 'Housing')),
  ...places('OUTING', 'Entertainment', [30, 25, 40, 35, 30, 28]),
  tx('PEBBLEWORKS CLIMBING', 4, 2, 89, 'Entertainment'),
  tx('PEBBLEWORKS CLIMBING', 5, 2, 89, 'Entertainment'),
]

/** Change a line's type as the app does, over `txns` and the picks so far */
function retype(budget: Budget, merchant: string | undefined, type: BudgetLineType, txns: Transaction[], picks: StoreTypes = {}, category?: string): Retyped {
  const index = budget.expenses.findIndex((l) => l.merchant === merchant && (category === undefined || l.category === category))
  expect(index).toBeGreaterThanOrEqual(0)
  return retypeLine(budget, index, type, { stores: budgetStores(txns), months: countMonths(half.start, half.end) }, picks)
}

const lineOf = (budget: Budget, merchant: string | undefined, category?: string): BudgetLine | undefined =>
  budget.expenses.find((l) => l.merchant === merchant && (category === undefined || l.category === category))

/** The lines, in an order to compare by */
const sorted = (lines: BudgetLine[]) => [...lines].map((l) => JSON.stringify(l)).sort()

/** Regenerate Budget after the change gives the same lines and total */
function expectRegenerateToAgree(result: Retyped, txns: Transaction[], range = half) {
  const again = generateBudget(txns, range, result.picks)
  expect(sorted(result.budget.expenses)).toEqual(sorted(again.expenses))
  expect(result.budget.totalExpenses).toBe(again.totalExpenses)
}

describe('retypeLine', () => {
  const budget = generateBudget(rows, half)

  it("fills a One-time line made a Monthly bill with what its store came to a month it was charged, dropping the app's note", () => {
    expect(lineOf(budget, 'PEBBLEWORKS CLIMBING')).toMatchObject({ type: 'one-time', amount: 0, notes: '$178 — excluded from monthly budget' })
    const result = retype(budget, 'PEBBLEWORKS CLIMBING', 'fixed', rows)
    expect(lineOf(result.budget, 'PEBBLEWORKS CLIMBING')).toEqual({ category: 'Entertainment', merchant: 'PEBBLEWORKS CLIMBING', type: 'fixed', amount: 89, notes: '' })
    expect(result.budget.totalExpenses).toBe(budget.totalExpenses + 89)
    // The rest as they were, in their places
    expect(result.budget.expenses.map((l) => l.merchant ?? l.category)).toEqual(budget.expenses.map((l) => l.merchant ?? l.category))
    expectRegenerateToAgree(result, rows)
  })

  it('keeps a note the user wrote, and gives a line made One-time the app\'s note when it has none', () => {
    const noted = { ...budget, expenses: budget.expenses.map((l) => (l.merchant === 'QWZX PROPERTY MGMT' ? { ...l, notes: 'lease ends in July' } : l)) }
    const kept = retype(noted, 'QWZX PROPERTY MGMT', 'one-time', rows).budget
    expect(lineOf(kept, 'QWZX PROPERTY MGMT')).toMatchObject({ type: 'one-time', amount: 0, notes: 'lease ends in July' })
    expect(kept.totalExpenses).toBe(budget.totalExpenses - 1800)
    expect(lineOf(retype(budget, 'QWZX PROPERTY MGMT', 'one-time', rows).budget, 'QWZX PROPERTY MGMT')!.notes).toBe('$10,800 — excluded from monthly budget')
  })

  it('keeps a recurring merchant at what it costs a month, between monthly types', () => {
    const result = retype(budget, 'QWZX PROPERTY MGMT', 'variable-discretionary', rows)
    expect(lineOf(result.budget, 'QWZX PROPERTY MGMT')).toMatchObject({ type: 'variable-discretionary', amount: 1800 })
    expect(result.budget.totalExpenses).toBe(budget.totalExpenses)
    expectRegenerateToAgree(result, rows)
  })

  it('drops the pick when the type picked is the one the rows give it, so the line follows its rows again', () => {
    const bill = retype(budget, 'PEBBLEWORKS CLIMBING', 'fixed', rows)
    expect(Object.keys(bill.picks)).toHaveLength(1)
    const back = retype(bill.budget, 'PEBBLEWORKS CLIMBING', 'one-time', rows, bill.picks)
    expect(back.picks).toEqual({})
    expect(back.budget.expenses).toEqual(budget.expenses)

    const aside = retype(budget, undefined, 'one-time', rows, {}, 'Entertainment')
    expect(lineOf(aside.budget, undefined, 'Entertainment')).toMatchObject({ type: 'one-time', amount: 0 })
    expectRegenerateToAgree(aside, rows)
    const flexible = retype(aside.budget, undefined, 'variable-discretionary', rows, aside.picks, 'Entertainment')
    expect(flexible.picks).toEqual({})
    expect(lineOf(flexible.budget, undefined, 'Entertainment')).toEqual(lineOf(budget, undefined, 'Entertainment'))
  })

  it('agrees with Regenerate for a quarterly bill set aside and brought back', () => {
    const water = [0, 3, 6].map((m) => tx('ORRIN VALLEY WATER', m, 15, 300, 'Housing'))
    const txns = [...rows, ...water]
    const range = { start: '2024-01-01', end: '2024-07-31' }
    const start = generateBudget(txns, range)
    expect(lineOf(start, 'ORRIN VALLEY WATER')).toMatchObject({ type: 'fixed', amount: 100 })
    const aside = retypeLine(start, start.expenses.findIndex((l) => l.merchant === 'ORRIN VALLEY WATER'), 'one-time', { stores: budgetStores(txns), months: 7 }, {})
    expectRegenerateToAgree(aside, txns, range)
    const back = retypeLine(aside.budget, aside.budget.expenses.findIndex((l) => l.merchant === 'ORRIN VALLEY WATER'), 'variable-predictable', { stores: budgetStores(txns), months: 7 }, aside.picks)
    expect(lineOf(back.budget, 'ORRIN VALLEY WATER')).toMatchObject({ type: 'variable-predictable', amount: 100 })
    expect(back.budget.totalExpenses).toBe(start.totalExpenses)
    expectRegenerateToAgree(back, txns, range)
  })

  it('agrees with Regenerate for a store with spending in two categories, counting it once, where most of it is', () => {
    // A market that's groceries every month, and once a $400 purchase filed as Shopping
    const txns = [
      ...[48, 52, 45, 55, 50, 47].map((amount, m) => tx('HOLLIS MARKET', m, 10, amount, 'Groceries')),
      ...places('PRODUCE STAND', 'Groceries', [20, 35, 25, 40, 22, 38]),
      ...places('SHOP', 'Shopping', [30, 25, 32, 35, 30, 28]),
      tx('HOLLIS MARKET', 2, 20, 400, 'Shopping'),
    ]
    const start = generateBudget(txns, half)
    expect(lineOf(start, 'HOLLIS MARKET')).toMatchObject({ category: 'Shopping', type: 'one-time' })
    const groceriesBefore = lineOf(start, undefined, 'Groceries')!.amount

    const result = retype(start, 'HOLLIS MARKET', 'fixed', txns)
    // Its months: $48, $52, $45 + $400, $55, $50, $47
    expect(lineOf(result.budget, 'HOLLIS MARKET')).toMatchObject({ category: 'Groceries', type: 'fixed', amount: 116.17 })
    // Its groceries left the Groceries line
    expect(lineOf(result.budget, undefined, 'Groceries')!.amount).toBeLessThan(groceriesBefore)
    expectRegenerateToAgree(result, txns)
  })

  it("folds a store's other lines into the one changed, so it is counted once", () => {
    // One outfitter, one-time in two categories
    const txns = [
      ...places('SHOP', 'Shopping', [30, 25, 32, 35, 30, 28]),
      ...places('TRAIN FARE', 'Travel', [40, 55, 50, 60, 45, 52]),
      tx('BRISK OUTFITTERS', 1, 20, 500, 'Shopping'),
      tx('BRISK OUTFITTERS', 3, 20, 450, 'Travel'),
    ]
    const start = generateBudget(txns, half)
    expect(start.expenses.filter((l) => l.merchant === 'BRISK OUTFITTERS').map((l) => [l.category, l.type])).toEqual([
      ['Shopping', 'one-time'], ['Travel', 'one-time'],
    ])
    const result = retype(start, 'BRISK OUTFITTERS', 'fixed', txns, {}, 'Travel')
    expect(result.budget.expenses.filter((l) => l.merchant === 'BRISK OUTFITTERS')).toEqual([
      { category: 'Shopping', merchant: 'BRISK OUTFITTERS', type: 'fixed', amount: 475, notes: '' },
    ])
    expect(result.budget.totalExpenses).toBe(start.totalExpenses + 475)
    expectRegenerateToAgree(result, txns)
  })

  it("changes alone the line of a store that isn't in the rows, budgeting $0 to be typed in", () => {
    const imported = { ...budget, expenses: [...budget.expenses, { category: 'Health', merchant: 'NOT IN THESE ROWS', type: 'one-time' as const, amount: 0, notes: '' }] }
    const result = retype(imported, 'NOT IN THESE ROWS', 'fixed', rows)
    expect(result.budget.expenses).toEqual([...budget.expenses, { category: 'Health', merchant: 'NOT IN THESE ROWS', type: 'fixed', amount: 0, notes: '' }])
    expect(Object.keys(result.picks)).toHaveLength(1)
  })

  it('leaves a line picked the type it has as it is', () => {
    expect(retype(budget, 'QWZX PROPERTY MGMT', 'fixed', rows)).toEqual({ budget, picks: {} })
  })
})
