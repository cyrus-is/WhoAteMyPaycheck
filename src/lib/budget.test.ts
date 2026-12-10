import { describe, it, expect } from 'vitest'
import { generateBudget, compareBudgetToActual, countMonths, budgetSource, budgetOverlay, isOverBudget, retypeLine } from './budget'
import { budgetStores, storeKeys } from './budgetStores'
import { withPick } from './storeTypes'
import type { Budget } from './budget-types'
import type { Transaction } from './types'

let idSeq = 0
function makeTx(overrides: Partial<Transaction> & { date: Date }): Transaction {
  return {
    id: `tx-${++idSeq}`,
    description: 'TEST MERCHANT',
    amount: 100,
    type: 'debit',
    category: 'Shopping',
    subcategory: '',
    sourceFile: 'test.csv',
    ...overrides,
  }
}

/** Create n transactions spaced intervalDays apart */
function series(
  overrides: Partial<Transaction> & { date: Date },
  count: number,
  intervalDays = 30,
): Transaction[] {
  return Array.from({ length: count }, (_, i) => {
    const date = new Date(overrides.date)
    date.setDate(date.getDate() + i * intervalDays)
    return makeTx({ ...overrides, date, id: `tx-${++idSeq}` })
  })
}

// ── countMonths ─────────────────────────────────────────────────────────────

describe('countMonths', () => {
  it('returns 1 for same month', () => {
    expect(countMonths('2024-01-01', '2024-01-31')).toBeCloseTo(1, 0)
  })

  it('returns ~3 for 3-month range', () => {
    expect(countMonths('2024-01-01', '2024-04-01')).toBeCloseTo(3, 0)
  })

  it('returns minimum of 1 for very short ranges', () => {
    expect(countMonths('2024-01-01', '2024-01-05')).toBe(1)
  })

  it('counts the end day, so whole months come out whole', () => {
    expect(countMonths('2024-04-01', '2024-06-30')).toBe(3)
    expect(countMonths('2024-01-01', '2024-12-31')).toBe(12)
    expect(countMonths('2024-01-15', '2024-02-14')).toBe(1)
  })
})

// ── generateBudget ───────────────────────────────────────────────────────────

describe('generateBudget', () => {
  it('generates income lines from credit transactions', () => {
    const txns: Transaction[] = [
      makeTx({ description: 'ACME CORP PAYROLL', amount: 5000, type: 'credit', category: 'Income', date: new Date('2024-01-15') }),
      makeTx({ description: 'ACME CORP PAYROLL', amount: 5000, type: 'credit', category: 'Income', date: new Date('2024-02-15') }),
      makeTx({ description: 'ACME CORP PAYROLL', amount: 5000, type: 'credit', category: 'Income', date: new Date('2024-03-15') }),
    ]
    const budget = generateBudget(txns, { start: '2024-01-01', end: '2024-03-31' })
    const salaryLine = budget.income.find((l) => l.category === 'Salary')
    expect(salaryLine).toBeDefined()
    expect(salaryLine!.type).toBe('fixed')
    expect(salaryLine!.amount).toBeGreaterThan(0)
  })

  it('excludes Refunds and Peer Transfer credits from income', () => {
    const txns: Transaction[] = [
      // True income
      makeTx({ description: 'ACME PAYROLL', amount: 5000, type: 'credit', category: 'Income', date: new Date('2024-01-15') }),
      // Refund — normalizeSource identifies as 'Refunds'
      makeTx({ description: 'AMAZON REFUND', amount: 25, type: 'credit', category: 'Income', date: new Date('2024-01-20') }),
      // Peer transfer — normalizeSource identifies as 'Peer Transfer'
      makeTx({ description: 'VENMO PAYMENT FROM FRIEND', amount: 50, type: 'credit', category: 'Income', date: new Date('2024-01-22') }),
    ]
    const budget = generateBudget(txns, { start: '2024-01-01', end: '2024-01-31' })
    const incomeSources = budget.income.map((l) => l.category)
    expect(incomeSources).not.toContain('Refunds')
    expect(incomeSources).not.toContain('Peer Transfer')
    // True income still present
    expect(budget.income.length).toBeGreaterThan(0)
  })

  it('excludes known merchant credits from income (returns/refunds mislabeled as Income)', () => {
    const txns: Transaction[] = [
      // True income
      makeTx({ description: 'DIRECT DEPOSIT SALARY', amount: 4000, type: 'credit', category: 'Income', date: new Date('2024-01-15') }),
      // Amazon credit — likely a return, should NOT appear as income
      makeTx({ description: 'AMAZON.COM', amount: 30, type: 'credit', category: 'Income', date: new Date('2024-01-18') }),
      // Tesco credit — supermarket return, should NOT appear as income
      makeTx({ description: 'TESCO STORES', amount: 12, type: 'credit', category: 'Income', date: new Date('2024-01-19') }),
      // Generic "Restaurant" description (UK bank clean names) — not income
      makeTx({ description: 'Restaurant', amount: 16, type: 'credit', category: 'Income', date: new Date('2024-01-20') }),
      // M&S alone (UK bank abbreviation) — not income
      makeTx({ description: 'M&S', amount: 10, type: 'credit', category: 'Income', date: new Date('2024-01-21') }),
    ]
    const budget = generateBudget(txns, { start: '2024-01-01', end: '2024-01-31' })
    const incomeSources = budget.income.map((l) => l.category)
    expect(incomeSources).not.toContain('Amazon')
    expect(incomeSources).not.toContain('Tesco')
    expect(incomeSources).not.toContain('Restaurant')
    expect(incomeSources).not.toContain('M&S')
    expect(incomeSources).not.toContain('Marks & Spencer')
    // Salary still present
    expect(incomeSources).toContain('Salary')
  })

  it('excludes Transfer-category debits from recurring detection', () => {
    // Savings transfer happens monthly — should NOT appear as a fixed expense
    const txns: Transaction[] = [
      ...series({ description: 'TRANSFER TO SAVINGS', amount: 500, category: 'Transfer', date: new Date('2024-01-01') }, 3),
    ]
    const budget = generateBudget(txns, { start: '2024-01-01', end: '2024-03-31' })
    const transferLine = budget.expenses.find((l) => l.category === 'Transfer')
    expect(transferLine).toBeUndefined()
    // Also check no recurring merchant for it
    const savingsLine = budget.expenses.find((l) => l.merchant?.toLowerCase().includes('savings'))
    expect(savingsLine).toBeUndefined()
  })

  it('generates fixed expense lines from recurring merchants', () => {
    const txns: Transaction[] = [
      ...series({ description: 'NETFLIX.COM', amount: 15.99, category: 'Subscriptions', date: new Date('2024-01-10') }, 3),
    ]
    const budget = generateBudget(txns, { start: '2024-01-01', end: '2024-03-31' })
    const netflixLine = budget.expenses.find((l) => l.merchant === 'Netflix')
    expect(netflixLine).toBeDefined()
    expect(netflixLine!.type).toBe('fixed')
    expect(netflixLine!.amount).toBeCloseTo(15.99, 1)
  })

  it('generates variable-discretionary lines for non-recurring category spend', () => {
    // Irregular grocery shopping — different amounts each month, not recurring by merchant
    const txns: Transaction[] = [
      makeTx({ description: 'LOCAL GROCERY', amount: 200, category: 'Groceries', date: new Date('2024-01-05') }),
      makeTx({ description: 'LOCAL GROCERY', amount: 180, category: 'Groceries', date: new Date('2024-01-20') }),
      makeTx({ description: 'CORNER MARKET', amount: 150, category: 'Groceries', date: new Date('2024-02-10') }),
      makeTx({ description: 'LOCAL GROCERY', amount: 220, category: 'Groceries', date: new Date('2024-03-08') }),
    ]
    const budget = generateBudget(txns, { start: '2024-01-01', end: '2024-03-31' })
    const groceryLine = budget.expenses.find((l) => l.category === 'Groceries' && l.type === 'variable-discretionary')
    expect(groceryLine).toBeDefined()
    expect(groceryLine!.amount).toBeGreaterThan(0)
  })

  it('excludes Transfer category from expenses', () => {
    const txns: Transaction[] = [
      makeTx({ description: 'TRANSFER TO SAVINGS', amount: 1000, category: 'Transfer', date: new Date('2024-01-15') }),
      makeTx({ description: 'LOCAL STORE', amount: 50, category: 'Shopping', date: new Date('2024-01-20') }),
    ]
    const budget = generateBudget(txns, { start: '2024-01-01', end: '2024-01-31' })
    const transferLine = budget.expenses.find((l) => l.category === 'Transfer')
    expect(transferLine).toBeUndefined()
  })

  it('excludes Transfer category from income', () => {
    const txns: Transaction[] = [
      makeTx({ description: 'TRANSFER FROM CHECKING', amount: 500, type: 'credit', category: 'Transfer', date: new Date('2024-01-10') }),
      makeTx({ description: 'DIRECT DEPOSIT', amount: 3000, type: 'credit', category: 'Income', date: new Date('2024-01-15') }),
    ]
    const budget = generateBudget(txns, { start: '2024-01-01', end: '2024-01-31' })
    const transferLine = budget.income.find((l) => l.category === 'Transfer')
    expect(transferLine).toBeUndefined()
  })

  it('marks one-time expenses with amount 0 and a note', () => {
    // Use different stores each month so they don't trigger recurring detection.
    // Irregular intervals: no merchant appears 3+ times → none are "recurring".
    // Monthly totals: Jan $180, Feb $210, Mar $190 → median ≈ $190.
    // One-time purchase: $1,250 > 2×190 in Feb → flagged as one-time.
    const txns: Transaction[] = [
      makeTx({ description: 'GROCERY A', amount: 180, category: 'Groceries', date: new Date('2024-01-08') }),
      makeTx({ description: 'GROCERY B', amount: 210, category: 'Groceries', date: new Date('2024-02-12') }),
      makeTx({ description: 'GROCERY C', amount: 190, category: 'Groceries', date: new Date('2024-03-07') }),
      // One-time big purchase in February
      makeTx({ description: 'FANCY CATERER', amount: 1250, category: 'Groceries', date: new Date('2024-02-20') }),
    ]
    const budget = generateBudget(txns, { start: '2024-01-01', end: '2024-03-31' })
    const oneTimeLine = budget.expenses.find((l) => l.type === 'one-time')
    expect(oneTimeLine).toBeDefined()
    expect(oneTimeLine!.amount).toBe(0)
    expect(oneTimeLine!.notes).toBe('$1,250 — excluded from monthly budget')
  })

  it('expense lines sorted: fixed → variable-predictable → variable-discretionary → one-time', () => {
    const txns: Transaction[] = [
      // Fixed (recurring Netflix)
      ...series({ description: 'NETFLIX.COM', amount: 15.99, category: 'Subscriptions', date: new Date('2024-01-10') }, 3),
      // Variable-discretionary (irregular grocery)
      makeTx({ description: 'STORE A', amount: 100, category: 'Groceries', date: new Date('2024-01-15') }),
      makeTx({ description: 'STORE B', amount: 120, category: 'Groceries', date: new Date('2024-02-15') }),
      makeTx({ description: 'STORE C', amount: 90, category: 'Groceries', date: new Date('2024-03-15') }),
    ]
    const budget = generateBudget(txns, { start: '2024-01-01', end: '2024-03-31' })

    const typeOrder: Record<string, number> = {
      'fixed': 0, 'variable-predictable': 1, 'variable-discretionary': 2, 'one-time': 3,
    }
    for (let i = 1; i < budget.expenses.length; i++) {
      const prevOrder = typeOrder[budget.expenses[i - 1].type] ?? 4
      const currOrder = typeOrder[budget.expenses[i].type] ?? 4
      expect(prevOrder).toBeLessThanOrEqual(currOrder)
    }
  })

  it('totalIncome and totalExpenses are computed correctly', () => {
    const txns: Transaction[] = [
      makeTx({ description: 'PAYROLL', amount: 3000, type: 'credit', category: 'Income', date: new Date('2024-01-15') }),
      makeTx({ description: 'LOCAL STORE', amount: 200, category: 'Shopping', date: new Date('2024-01-20') }),
    ]
    const budget = generateBudget(txns, { start: '2024-01-01', end: '2024-01-31' })
    expect(budget.totalIncome).toBeGreaterThan(0)
    expect(budget.totalExpenses).toBeGreaterThan(0)
    expect(budget.totalIncome).toBe(budget.income.reduce((s, l) => s + l.amount, 0))
    expect(budget.totalExpenses).toBe(
      budget.expenses.filter((l) => l.type !== 'one-time').reduce((s, l) => s + l.amount, 0),
    )
  })

  it('budget name reflects the source date range', () => {
    const txns: Transaction[] = [
      makeTx({ description: 'PAYROLL', amount: 3000, type: 'credit', category: 'Income', date: new Date('2024-01-15') }),
    ]
    const budget = generateBudget(txns, { start: '2024-01-01', end: '2024-03-31' })
    expect(budget.name).toContain('Jan')
    expect(budget.name).toContain('Mar')
    expect(budget.name).toContain('2024')
  })

  it('returns empty income and expenses arrays for empty transactions', () => {
    const budget = generateBudget([], { start: '2024-01-01', end: '2024-01-31' })
    expect(budget.income).toEqual([])
    expect(budget.expenses).toEqual([])
    expect(budget.totalIncome).toBe(0)
    expect(budget.totalExpenses).toBe(0)
  })
})

// ── compareBudgetToActual ────────────────────────────────────────────────────

describe('compareBudgetToActual', () => {
  it('computes per-month actual amounts', () => {
    // 2 months of data, $400 total groceries → $200/month actual
    const txns: Transaction[] = [
      makeTx({ description: 'STORE', amount: 200, category: 'Groceries', date: new Date('2024-01-15') }),
      makeTx({ description: 'STORE', amount: 200, category: 'Groceries', date: new Date('2024-02-15') }),
    ]

    // Build a minimal budget with a Groceries expense line
    const budget = generateBudget(txns, { start: '2024-01-01', end: '2024-02-28' })

    const result = compareBudgetToActual(budget, txns, {}, { start: '2024-01-01', end: '2024-02-28' })
    const groceryLine = result.lines.find((l) => l.category === 'Groceries' && l.section === 'expenses')
    expect(groceryLine).toBeDefined()
    // $400 / ~1.9 months ≈ 210; allow a wider window since countMonths uses days/30 proration
    expect(groceryLine!.actual).toBeGreaterThan(195)
    expect(groceryLine!.actual).toBeLessThan(225)
  })

  it('applies category overrides before computing actuals', () => {
    const tx = makeTx({ description: 'SOME STORE', amount: 100, category: 'Shopping', date: new Date('2024-01-10') })
    const budget = generateBudget([tx], { start: '2024-01-01', end: '2024-01-31' })

    // Override the transaction from Shopping → Dining
    const result = compareBudgetToActual(budget, [tx], { [tx.id]: 'Dining' }, { start: '2024-01-01', end: '2024-01-31' })

    const shoppingLine = result.lines.find((l) => l.category === 'Shopping' && l.section === 'expenses')
    const diningLine = result.lines.find((l) => l.category === 'Dining' && l.section === 'expenses')

    // Shopping should have 0 actual (overridden away)
    if (shoppingLine) {
      expect(shoppingLine.actual).toBe(0)
    }
    // Dining should have the $100
    expect(diningLine).toBeDefined()
    expect(diningLine!.actual).toBeCloseTo(100, 0)
  })

  it('difference is positive for income when actual > budgeted', () => {
    const txns: Transaction[] = [
      makeTx({ description: 'ACME CORP PAYROLL', amount: 5000, type: 'credit', category: 'Income', date: new Date('2024-01-15') }),
    ]
    const budget = generateBudget(txns, { start: '2024-01-01', end: '2024-01-31' })

    // Actual is higher than budget
    const moreTxns: Transaction[] = [
      makeTx({ description: 'ACME CORP PAYROLL', amount: 6000, type: 'credit', category: 'Income', date: new Date('2024-02-15') }),
    ]
    const result = compareBudgetToActual(budget, moreTxns, {}, { start: '2024-02-01', end: '2024-02-28' })
    const salaryLine = result.lines.find((l) => l.section === 'income')
    expect(salaryLine).toBeDefined()
    // difference = actual - budgeted; positive means earned more (good)
    expect(salaryLine!.difference).toBeGreaterThan(0)
  })

  it('difference is positive for expenses when under budget', () => {
    const txns: Transaction[] = [
      makeTx({ description: 'STORE', amount: 300, category: 'Groceries', date: new Date('2024-01-15') }),
    ]
    const budget = generateBudget(txns, { start: '2024-01-01', end: '2024-01-31' })

    // Spend less than budgeted
    const actualTxns: Transaction[] = [
      makeTx({ description: 'STORE', amount: 100, category: 'Groceries', date: new Date('2024-02-15') }),
    ]
    const result = compareBudgetToActual(budget, actualTxns, {}, { start: '2024-02-01', end: '2024-02-28' })
    const groceryLine = result.lines.find((l) => l.category === 'Groceries' && l.section === 'expenses')
    expect(groceryLine).toBeDefined()
    // difference = budgeted - actual; positive means under budget (good)
    expect(groceryLine!.difference).toBeGreaterThan(0)
  })

  it('includes summary totals', () => {
    const txns: Transaction[] = [
      makeTx({ description: 'PAYROLL', amount: 4000, type: 'credit', category: 'Income', date: new Date('2024-01-15') }),
      makeTx({ description: 'STORE', amount: 200, category: 'Groceries', date: new Date('2024-01-20') }),
    ]
    const budget = generateBudget(txns, { start: '2024-01-01', end: '2024-01-31' })
    const result = compareBudgetToActual(budget, txns, {}, { start: '2024-01-01', end: '2024-01-31' })

    expect(result.totalBudgetedIncome).toBeGreaterThanOrEqual(0)
    expect(result.totalActualIncome).toBeGreaterThanOrEqual(0)
    expect(result.totalBudgetedExpenses).toBeGreaterThanOrEqual(0)
    expect(result.totalActualExpenses).toBeGreaterThanOrEqual(0)
    expect(typeof result.netBudgeted).toBe('number')
    expect(typeof result.netActual).toBe('number')
  })

  it('excludes Transfer transactions from actuals', () => {
    const txns: Transaction[] = [
      makeTx({ description: 'TRANSFER OUT', amount: 500, category: 'Transfer', date: new Date('2024-01-10') }),
    ]
    const budget = generateBudget([], { start: '2024-01-01', end: '2024-01-31' })
    const result = compareBudgetToActual(budget, txns, {}, { start: '2024-01-01', end: '2024-01-31' })
    const transferLine = result.lines.find((l) => l.category === 'Transfer')
    expect(transferLine).toBeUndefined()
  })
})

// ── Refunds, overrides and unclassified spending ────────────────────────────

describe('budget math: refunds, overrides, unclassified spending', () => {
  const jan = { start: '2024-01-01', end: '2024-01-31' }

  it('nets a refund against its category in the actuals', () => {
    const txns = [
      makeTx({ description: 'STORE', amount: 200, category: 'Groceries', date: new Date('2024-01-10') }),
      makeTx({ description: 'STORE REFUND', amount: 50, type: 'credit', category: 'Groceries', date: new Date('2024-01-12') }),
    ]
    const result = compareBudgetToActual(generateBudget([], jan), txns, {}, jan)
    expect(result.lines.find((l) => l.category === 'Groceries')!.actual).toBeCloseTo(150, 2)
  })

  it('shows a still-unclassified debit as Uncategorized, not as Other spending', () => {
    const txns = [makeTx({ description: 'MYSTERY', amount: 80, category: 'Other', subcategory: '', date: new Date('2024-01-10') })]
    const result = compareBudgetToActual(generateBudget([], jan), txns, {}, jan)
    expect(result.lines.find((l) => l.category === 'Other')).toBeUndefined()
    expect(result.lines.find((l) => l.category === 'Uncategorized')!.actual).toBeCloseTo(80, 2)
  })

  it('gives income lines their historical average, by source', () => {
    const all = [
      makeTx({ description: 'STORE', amount: 10, category: 'Groceries', date: new Date(2024, 0, 1) }),
      makeTx({ description: 'ACME CORP PAYROLL', amount: 4000, type: 'credit', category: 'Income', subcategory: 'Salary', date: new Date(2024, 0, 15) }),
      makeTx({ description: 'ACME CORP PAYROLL', amount: 4000, type: 'credit', category: 'Income', subcategory: 'Salary', date: new Date(2024, 1, 15) }),
      makeTx({ description: 'STORE', amount: 10, category: 'Groceries', date: new Date(2024, 1, 29) }),
    ]
    const range = { start: '2024-01-01', end: '2024-02-29' }
    const result = compareBudgetToActual(generateBudget(all, range), all, {}, range, all)
    const income = result.lines.find((l) => l.section === 'income')!
    expect(income.avgPerMonth).toBeCloseTo(4000, 2)
  })

  it('averages spending history net of refunds, without income', () => {
    const all = [
      makeTx({ description: 'STORE', amount: 100, category: 'Groceries', date: new Date('2024-01-10') }),
      makeTx({ description: 'STORE', amount: 100, category: 'Groceries', date: new Date('2024-02-10') }),
      makeTx({ description: 'STORE REFUND', amount: 40, type: 'credit', category: 'Groceries', date: new Date('2024-02-12') }),
      makeTx({ description: 'ACME CORP PAYROLL', amount: 4000, type: 'credit', category: 'Income', subcategory: 'Salary', date: new Date('2024-02-15') }),
      // The history runs January 1 to February 29: two months
      makeTx({ description: 'INTEREST PAYMENT', amount: 1, type: 'credit', category: 'Income', subcategory: 'Interest', date: new Date(2024, 0, 1) }),
      makeTx({ description: 'INTEREST PAYMENT', amount: 1, type: 'credit', category: 'Income', subcategory: 'Interest', date: new Date(2024, 1, 29) }),
    ]
    const result = compareBudgetToActual(generateBudget([], jan), all, {}, jan, all)
    expect(result.lines.find((l) => l.category === 'Groceries')!.avgPerMonth).toBeCloseTo(80, 2)
    expect(result.lines.find((l) => l.section === 'expenses' && l.category === 'Income')).toBeUndefined()
  })

  it('nets refunds in a generated category budget', () => {
    const txns = [1, 2, 3].flatMap((m) => [
      makeTx({ description: `SHOP ${m}A`, amount: 100, category: 'Shopping', date: new Date(2024, m - 1, 5) }),
      makeTx({ description: `SHOP ${m}B RETURN`, amount: 20, type: 'credit', category: 'Shopping', date: new Date(2024, m - 1, 9) }),
    ])
    const budget = generateBudget(txns, { start: '2024-01-01', end: '2024-03-31' })
    expect(budget.expenses.find((l) => l.category === 'Shopping' && l.type === 'variable-discretionary')!.amount).toBeCloseTo(80, 2)
  })

  it('leaves a month holding only a refund out of the category median', () => {
    const txns = [
      makeTx({ description: 'SOFA WORLD', amount: 300, category: 'Shopping', date: new Date(2024, 0, 10) }),
      makeTx({ description: 'SOFA WORLD RETURN', amount: 20, type: 'credit', category: 'Shopping', date: new Date(2024, 2, 10) }),
    ]
    const budget = generateBudget(txns, { start: '2024-01-01', end: '2024-03-31' })
    expect(budget.expenses.filter((l) => l.type === 'one-time')).toEqual([])
    expect(budget.expenses.find((l) => l.category === 'Shopping')!.amount).toBe(300)
  })

  it('still calls a big purchase one-time when it has partial refunds', () => {
    const txns = [
      ...[0, 1, 2].map((m) => makeTx({ description: `STORE ${m}`, amount: 100, category: 'Shopping', date: new Date(2024, m, 5) })),
      makeTx({ description: 'BIG TV', amount: 2000, category: 'Shopping', date: new Date(2024, 1, 10) }),
      makeTx({ description: 'BIG TV', amount: 100, type: 'credit', category: 'Shopping', date: new Date(2024, 1, 20) }),
      makeTx({ description: 'BIG TV', amount: 100, type: 'credit', category: 'Shopping', date: new Date(2024, 2, 20) }),
    ]
    const budget = generateBudget(txns, { start: '2024-01-01', end: '2024-03-31' })
    expect(budget.expenses.filter((l) => l.type === 'one-time').map((l) => l.merchant)).toHaveLength(1)
  })

  it('averages history over the months it spans, as the actuals are', () => {
    // An export from Sep 9 to Dec 8, viewed whole: the average and the actual are the same rate
    const all = [8, 9, 10, 11].map((m) =>
      makeTx({ description: 'STORE', amount: 100, category: 'Groceries', date: new Date(2024, m, m === 8 ? 9 : 8) }))
    const range = { start: '2024-09-09', end: '2024-12-08' }
    const groceries = compareBudgetToActual(generateBudget([], range), all, {}, range, all).lines.find((l) => l.category === 'Groceries')!
    expect(groceries.avgPerMonth).toBeCloseTo(groceries.actual, 2)
  })

  it('shows no row for a category with nothing budgeted and only refunds in the range', () => {
    const txns = [makeTx({ description: 'STORE REFUND', amount: 30, type: 'credit', category: 'Shopping', date: new Date('2024-01-10') })]
    const result = compareBudgetToActual(generateBudget([], jan), txns, {}, jan)
    expect(result.lines.find((l) => l.category === 'Shopping')).toBeUndefined()
  })

  it("generates from the user's categories, leaving out debits still unclassified", () => {
    const moved = makeTx({ description: 'CORNER SHOP', category: 'Shopping', date: new Date('2024-01-10') })
    const unclassified = makeTx({ description: 'MYSTERY', category: 'Other', subcategory: '', date: new Date('2024-01-11') })
    const kept = makeTx({ description: 'MYSTERY 2', category: 'Other', subcategory: '', date: new Date('2024-01-12') })
    const source = budgetSource([moved, unclassified, kept], { [moved.id]: 'Groceries', [kept.id]: 'Other' })
    expect(source.map((t) => [t.id, t.category])).toEqual([
      [moved.id, 'Groceries'],
      [kept.id, 'Other'],
    ])
  })

  it('budgets a still-unclassified credit as income, as the Sankey and the actuals count it', () => {
    const range = { start: '2024-01-01', end: '2024-02-29' }
    const all = [1, 2].flatMap((m) => [
      makeTx({ description: 'STORE', amount: 300, category: 'Groceries', date: new Date(2024, m - 1, 5) }),
      makeTx({ description: 'ACME CORP PAYROLL', amount: 2000, type: 'credit', category: 'Other', subcategory: '', date: new Date(2024, m - 1, 15) }),
    ])
    const budget = generateBudget(budgetSource(all, {}), range)
    expect(budget.expenses.find((l) => l.category === 'Groceries')!.amount).toBeCloseTo(300, 2)
    const result = compareBudgetToActual(budget, all, {}, range)
    const income = result.lines.filter((l) => l.section === 'income')
    expect(income).toHaveLength(1)
    expect(income[0].budgeted).toBeGreaterThan(0)
    expect(income[0].actual).toBeGreaterThan(0)
  })

  it('scales the Sankey overlay to the months viewed', () => {
    const budget = generateBudget([], jan)
    budget.expenses = [
      { category: 'Groceries', type: 'variable-discretionary', amount: 100, notes: '' },
      { category: 'Groceries', merchant: 'BIG TV', type: 'one-time', amount: 0, notes: '' },
    ]
    expect(budgetOverlay(budget, countMonths('2024-01-01', '2024-03-31'))).toEqual({ Groceries: 300 })
    // A range shorter than a month still shows a month's budget, so a bill due in it isn't over
    expect(budgetOverlay(budget, countMonths('2024-01-31', '2024-01-31'))).toEqual({ Groceries: 100 })
  })

  it('calls a node over budget only past floating-point noise', () => {
    const bills = Array.from({ length: 12 }, () => 15.49).reduce((a, b) => a + b, 0)
    expect(isOverBudget(bills, 12 * 15.49)).toBe(false)
    expect(isOverBudget(185.89, 185.88)).toBe(true)
  })

  it('averages history over a span that counts transfers, as the actuals range does', () => {
    const all = [
      makeTx({ description: 'TO SAVINGS', amount: 500, category: 'Transfer', date: new Date(2024, 0, 1) }),
      makeTx({ description: 'STORE', amount: 100, category: 'Groceries', date: new Date(2024, 0, 20) }),
      makeTx({ description: 'STORE', amount: 100, category: 'Groceries', date: new Date(2024, 1, 20) }),
      makeTx({ description: 'TO SAVINGS', amount: 500, category: 'Transfer', date: new Date(2024, 1, 29) }),
    ]
    const range = { start: '2024-01-01', end: '2024-02-29' }
    const groceries = compareBudgetToActual(generateBudget([], range), all, {}, range, all).lines.find((l) => l.category === 'Groceries')!
    expect(groceries.avgPerMonth).toBeCloseTo(100, 2)
    expect(groceries.actual).toBeCloseTo(100, 2)
  })
})

// ── Store lines: one store's spellings, the types picked for stores, changing a line's type ────────

describe('store lines', () => {
  const half = { start: '2024-01-01', end: '2024-06-30' }
  // Six months of small Entertainment spending, a place a month: a Flexible line of $30 (the median)
  const venues = ['MOVIE HOUSE', 'BOWLING ALLEY', 'ARCADE CITY', 'MINI GOLF', 'ESCAPE ROOM', 'COMEDY CLUB']
  const fun = [30, 25, 40, 35, 30, 28]
  const outings = () => venues.map((description, m) => makeTx({ description, amount: fun[m], category: 'Entertainment', date: new Date(2024, m, 12) }))
  /** A climbing gym's monthly charge: seen only in the last months, it reads as one-time */
  const gym = (m: number, description = 'PEBBLEWORKS CLIMBING', day = 2) =>
    makeTx({ description, amount: 89, category: 'Entertainment', date: new Date(2024, m, day) })
  const rent = () => series({ description: 'QWZX PROPERTY MGMT', amount: 1800, category: 'Housing', date: new Date(2024, 0, 1) }, 6, 30)
  const flexible = (budget: Budget, category: string) => budget.expenses.find((l) => l.category === category && l.merchant === undefined)
  const line = (budget: Budget, merchant: string) => budget.expenses.find((l) => l.merchant === merchant)
  /** The picks after the user picks `type` for the line of `merchant`, as useBudget keeps them */
  const pick = (txns: Transaction[], merchant: string, type: Budget['expenses'][number]['type']) =>
    withPick({}, storeKeys(budgetStores(txns), merchant), type)

  it('makes one one-time line of a store the bank spells two ways', () => {
    const txns = [...outings(), gym(4), gym(5, 'PEBBLEWORKS CLIMBING TACOMA WA')]
    const oneTime = generateBudget(txns, half).expenses.filter((l) => l.type === 'one-time')
    expect(oneTime).toEqual([{
      category: 'Entertainment', merchant: 'PEBBLEWORKS CLIMBING', type: 'one-time', amount: 0, notes: '$178 — excluded from monthly budget',
    }])
  })

  it('gives a store picked a monthly type its own line, at what it came to a month it was charged, out of the Flexible line', () => {
    const txns = [...outings(), gym(4), gym(5)]
    const budget = generateBudget(txns, half, pick(txns, 'PEBBLEWORKS CLIMBING', 'fixed'))
    expect(line(budget, 'PEBBLEWORKS CLIMBING')).toEqual({ category: 'Entertainment', merchant: 'PEBBLEWORKS CLIMBING', type: 'fixed', amount: 89, notes: '' })
    expect(flexible(budget, 'Entertainment')!.amount).toBe(30)
    expect(budget.expenses.filter((l) => l.type === 'one-time')).toEqual([])
    expect(budget.totalExpenses).toBe(119)

    // Charged twice in one month: what it came to over the two months it was charged in
    const twice = [...outings(), gym(4), gym(4, 'PEBBLEWORKS CLIMBING', 20), gym(5)]
    expect(line(generateBudget(twice, half, pick(twice, 'PEBBLEWORKS CLIMBING', 'variable-discretionary')), 'PEBBLEWORKS CLIMBING'))
      .toMatchObject({ type: 'variable-discretionary', amount: 133.5 })
  })

  it("finds the type picked for a store under a spelling it didn't have then", () => {
    const before = [...outings(), gym(4), gym(5, 'PEBBLEWORKS CLIMBING TACOMA WA')]
    const picks = pick(before, 'PEBBLEWORKS CLIMBING', 'fixed')
    const after = [...outings(), gym(4, 'PEBBLEWORKS CLIMBING TACOMA WA'), gym(5, 'PEBBLEWORKS CLIMBING TACOMA WA')]
    expect(line(generateBudget(after, half, picks), 'PEBBLEWORKS CLIMBING TACOMA')).toMatchObject({ type: 'fixed', amount: 89 })
  })

  it('sets aside a store picked One-time, a monthly bill or a Flexible purchase, as a store found to be one-time', () => {
    const txns = [...rent(), ...outings()]
    expect(line(generateBudget(txns, half), 'QWZX PROPERTY MGMT')!.type).toBe('fixed')
    const noRent = generateBudget(txns, half, pick(txns, 'QWZX PROPERTY MGMT', 'one-time'))
    expect(line(noRent, 'QWZX PROPERTY MGMT')).toEqual({
      category: 'Housing', merchant: 'QWZX PROPERTY MGMT', type: 'one-time', amount: 0, notes: '$10,800 — excluded from monthly budget',
    })
    expect(noRent.totalExpenses).toBe(30)

    const noArcade = generateBudget(txns, half, pick(txns, 'ARCADE CITY', 'one-time'))
    expect(line(noArcade, 'ARCADE CITY')).toMatchObject({ type: 'one-time', amount: 0, notes: '$40 — excluded from monthly budget' })
    // The Flexible line is the median month of the other five: $25, $28, $30, $30, $35
    expect(flexible(noArcade, 'Entertainment')!.amount).toBe(30)
    expect(noArcade.expenses.filter((l) => l.category === 'Entertainment')).toHaveLength(2)
  })

  it('keeps the type picked for a store when the budget is made again, either way', () => {
    const txns = [...rent(), ...outings(), gym(4), gym(5)]
    const first = generateBudget(txns, half)
    const stores = budgetStores(txns)
    const gymIndex = first.expenses.findIndex((l) => l.merchant === 'PEBBLEWORKS CLIMBING')
    const rentIndex = first.expenses.findIndex((l) => l.merchant === 'QWZX PROPERTY MGMT')
    expect([first.expenses[gymIndex].type, first.expenses[rentIndex].type]).toEqual(['one-time', 'fixed'])

    let picks = withPick({}, storeKeys(stores, 'PEBBLEWORKS CLIMBING'), 'fixed')
    picks = withPick(picks, storeKeys(stores, 'QWZX PROPERTY MGMT'), 'one-time')
    const edited = retypeLine(retypeLine(first, gymIndex, 'fixed', stores), rentIndex, 'one-time', stores)
    const again = generateBudget(txns, half, picks)
    for (const merchant of ['PEBBLEWORKS CLIMBING', 'QWZX PROPERTY MGMT']) {
      expect(line(again, merchant)).toMatchObject({ type: line(edited, merchant)!.type, amount: line(edited, merchant)!.amount })
    }
    expect(again.totalExpenses).toBe(edited.totalExpenses)
  })
})

describe('retypeLine', () => {
  const half = { start: '2024-01-01', end: '2024-06-30' }
  const txns = [
    ...series({ description: 'QWZX PROPERTY MGMT', amount: 1800, category: 'Housing', date: new Date(2024, 0, 1) }, 6, 30),
    ...[30, 25, 40, 35, 30, 28].map((amount, m) => makeTx({ description: `OUTING ${'ABCDEF'[m]}`, amount, category: 'Entertainment', date: new Date(2024, m, 12) })),
    makeTx({ description: 'PEBBLEWORKS CLIMBING', amount: 89, category: 'Entertainment', date: new Date(2024, 4, 2) }),
    makeTx({ description: 'PEBBLEWORKS CLIMBING', amount: 89, category: 'Entertainment', date: new Date(2024, 5, 2) }),
  ]
  const stores = budgetStores(txns)
  const budget = generateBudget(txns, half)
  const at = (merchant: string | undefined, category?: string) =>
    budget.expenses.findIndex((l) => l.merchant === merchant && (category === undefined || l.category === category))
  const gym = at('PEBBLEWORKS CLIMBING')
  const rent = at('QWZX PROPERTY MGMT')
  const outings = at(undefined, 'Entertainment')

  it("fills a One-time line made monthly with what its store came to a month it was charged, dropping the app's note", () => {
    expect(budget.expenses[gym]).toMatchObject({ type: 'one-time', amount: 0, notes: '$178 — excluded from monthly budget' })
    const changed = retypeLine(budget, gym, 'fixed', stores)
    expect(changed.expenses[gym]).toEqual({ category: 'Entertainment', merchant: 'PEBBLEWORKS CLIMBING', type: 'fixed', amount: 89, notes: '' })
    expect(changed.totalExpenses).toBe(budget.totalExpenses + 89)
    // The rest as they were
    expect(changed.expenses.filter((_, i) => i !== gym)).toEqual(budget.expenses.filter((_, i) => i !== gym))
  })

  it('keeps a note the user wrote', () => {
    const noted = { ...budget, expenses: budget.expenses.map((l, i) => (i === gym ? { ...l, notes: 'started in May' } : l)) }
    expect(retypeLine(noted, gym, 'variable-predictable', stores).expenses[gym]).toMatchObject({ amount: 89, notes: 'started in May' })
  })

  it('sets the amount of a line made One-time aside, keeping its note', () => {
    const noted = { ...budget, expenses: budget.expenses.map((l, i) => (i === rent ? { ...l, notes: 'lease ends in July' } : l)) }
    const changed = retypeLine(noted, rent, 'one-time', stores)
    expect(changed.expenses[rent]).toMatchObject({ type: 'one-time', amount: 0, notes: 'lease ends in July' })
    expect(changed.totalExpenses).toBe(budget.totalExpenses - 1800)
  })

  it('changes only the type between monthly types', () => {
    const changed = retypeLine(budget, rent, 'variable-discretionary', stores)
    expect(changed.expenses[rent]).toEqual({ ...budget.expenses[rent], type: 'variable-discretionary' })
    expect(changed.totalExpenses).toBe(budget.totalExpenses)
    expect(retypeLine(budget, rent, 'fixed', stores)).toBe(budget)
  })

  it("gives a category's line made monthly again its Flexible amount, without stores that have lines of their own", () => {
    const aside = retypeLine(budget, outings, 'one-time', stores)
    expect(aside.totalExpenses).toBe(1800)
    expect(retypeLine(aside, outings, 'variable-discretionary', stores).expenses[outings]).toEqual(budget.expenses[outings])
  })

  it("budgets $0 for a store that isn't in the rows, to be typed in", () => {
    const imported = { ...budget, expenses: [{ category: 'Health', merchant: 'NOT IN THESE ROWS', type: 'one-time' as const, amount: 0, notes: '' }] }
    expect(retypeLine(imported, 0, 'fixed', stores).expenses[0]).toMatchObject({ type: 'fixed', amount: 0 })
  })
})
