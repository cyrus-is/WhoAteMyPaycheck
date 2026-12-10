import type { Transaction } from './types'
import { EXPENSE_CATEGORIES } from './types'
import type {
  Budget,
  BudgetLine,
  BudgetLineType,
  BudgetComparison,
  BudgetComparisonResult,
} from './budget-types'
import { monthlyEquivalent } from './recurring'
import { normalizeSource, isMerchantCredit } from './normalize'
import { displayCategory } from './classification'
import { localIso, monthKey, spendingAmount, toCents } from './spending'
import { formatMoney } from './money'
import { budgetStores, storeNamed, storeRows } from './budgetStores'
import type { BudgetStores } from './budgetStores'
import { pickedType } from './storeTypes'
import type { StoreTypes } from './storeTypes'

// ── Helpers ────────────────────────────────────────────────────────────────

function median(values: number[]): number {
  if (values.length === 0) return 0
  const sorted = [...values].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 === 0
    ? (sorted[mid - 1] + sorted[mid]) / 2
    : sorted[mid]
}

function mean(values: number[]): number {
  if (values.length === 0) return 0
  return values.reduce((s, v) => s + v, 0) / values.length
}

function stddev(values: number[], avg: number): number {
  if (values.length < 2) return 0
  const variance = values.reduce((s, v) => s + (v - avg) ** 2, 0) / (values.length - 1)
  return Math.sqrt(variance)
}

/** Parse an ISO date string as a local-time Date (avoids UTC-midnight offset issues) */
function parseLocalDate(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(y, m - 1, d)
}

/** Calendar months (fractional) from the start of day `s` to the end of day `e`: January 1–31 is 1. */
function monthsBetween(s: Date, e: Date): number {
  const after = new Date(e.getFullYear(), e.getMonth(), e.getDate() + 1)
  const years = after.getFullYear() - s.getFullYear()
  const months = after.getMonth() - s.getMonth()
  const days = after.getDate() - s.getDate()
  return years * 12 + months + days / 30
}

/**
 * Return the number of calendar months (fractional) between two ISO date strings, both included:
 * April 1 – June 30 is 3. Minimum 1 month even for partial data.
 */
export function countMonths(start: string, end: string): number {
  return Math.max(1, monthsBetween(parseLocalDate(start), parseLocalDate(end)))
}

/**
 * Whether a Sankey node's spending is over its budgeted amount: by more than half a cent, since
 * summing cents in floating point leaves noise (twelve $15.49 bills against 12 × $15.49).
 */
export function isOverBudget(spent: number, budgeted: number): boolean {
  return spent - budgeted > 0.005
}

/**
 * Net spending per calendar month ("YYYY-MM") with any purchase: debits added, refunds taken away
 * (spendingAmount), by each transaction's own category. A month whose refunds exceed its spending
 * counts as nothing spent, and a month holding only refunds is left out, as a month with no
 * spending is, rather than entering a median as a negative month.
 */
function monthlyTotals(transactions: Transaction[]): Map<string, number> {
  const byMonth = new Map<string, number>()
  const spentIn = new Set<string>()
  for (const tx of transactions) {
    const key = monthKey(tx.date)
    if (tx.type === 'debit') spentIn.add(key)
    byMonth.set(key, (byMonth.get(key) ?? 0) + spendingAmount(tx, tx.category))
  }
  return new Map([...byMonth].filter(([key]) => spentIn.has(key)).map(([key, net]) => [key, Math.max(0, net)]))
}

/**
 * What rows come to per month they were charged in: their net spending in those months (as
 * monthlyTotals counts it) over the number of months. A store's monthly figure, made a monthly line.
 */
function perMonthCharged(transactions: Transaction[]): number {
  return mean([...monthlyTotals(transactions).values()])
}

/** The category most of the rows have; the first one's, of those with as many */
function mostCommonCategory(transactions: Transaction[]): string {
  const counts = new Map<string, number>()
  for (const tx of transactions) counts.set(tx.category, (counts.get(tx.category) ?? 0) + 1)
  return [...counts].sort((a, b) => b[1] - a[1])[0][0]
}

const ONE_TIME_NOTE = ' — excluded from monthly budget'

/** A store's one-time line: what its rows came to, in its note, and nothing in the monthly budget */
function oneTimeLine(category: string, merchant: string, transactions: Transaction[]): BudgetLine {
  const total = transactions.reduce((s, tx) => s + spendingAmount(tx, tx.category), 0)
  return { category, merchant, type: 'one-time', amount: 0, notes: `${formatMoney(total, { cents: false })}${ONE_TIME_NOTE}` }
}

/** Whether a note is the app's own on a one-time line ("$1,250 — excluded from monthly budget"), not one the user wrote */
function isOneTimeNote(notes: string): boolean {
  return notes.endsWith(ONE_TIME_NOTE) && /^\S+$/.test(notes.slice(0, -ONE_TIME_NOTE.length))
}

/** The monthly total of expense lines: one-time lines are left out */
function expenseTotal(lines: BudgetLine[]): number {
  return toCents(lines.filter((l) => l.type !== 'one-time').reduce((s, l) => s + l.amount, 0))
}

/** Sources normalizeSource gives that aren't income. */
const NON_INCOME_SOURCES = new Set(['Refunds', 'Peer Transfer'])

/**
 * The income source a credit counts under, given the category it shows as; undefined for one that
 * isn't income: a refund (an expense category), a transfer, a peer transfer, or a known merchant's
 * credit (a return mislabeled as Income).
 */
function incomeSource(tx: Transaction, category: string): string | undefined {
  if (tx.type !== 'credit' || EXPENSE_CATEGORIES.has(category) || category === 'Transfer') return undefined
  const source = normalizeSource(tx.description)
  if (NON_INCOME_SOURCES.has(source) || isMerchantCredit(tx.description)) return undefined
  return source
}

/**
 * The transactions a budget is generated from, in the categories they show as (displayCategory):
 * the user's overrides, and "Uncategorized" for rows no classification layer has touched, as in
 * the Sankey and the actuals. A still-unclassified debit is left out, so it doesn't book into the
 * Other line; a still-unclassified credit stays as income. A debit the user categorized stays,
 * even as Other.
 */
export function budgetSource(transactions: Transaction[], overrides: Record<string, string>): Transaction[] {
  const source: Transaction[] = []
  for (const tx of transactions) {
    const category = displayCategory(tx, overrides)
    if (category === 'Uncategorized' && overrides[tx.id] === undefined && tx.type === 'debit') continue
    source.push(category === tx.category ? tx : { ...tx, category })
  }
  return source
}

/**
 * Budgeted spending per category over a range of `months` (countMonths of the viewed range of
 * data), to set against the Sankey's totals for that range. One-time lines are left out.
 */
export function budgetOverlay(budget: Budget, months: number): Record<string, number> {
  const overlay: Record<string, number> = {}
  for (const line of budget.expenses) {
    if (line.type === 'one-time') continue
    overlay[line.category] = (overlay[line.category] ?? 0) + line.amount * months
  }
  return overlay
}

// ── Main: budget generation ────────────────────────────────────────────────

/**
 * Generate a monthly budget from a set of categorized transactions.
 *
 * A store the user picked a type for (`picks`) has its line in that type. One that isn't a
 * recurring merchant gets a line of its own, and its purchases leave its category's Flexible line:
 * a monthly type's line takes what it came to per month it was charged; a One-time line sets it
 * aside, as a store found to be one-time.
 *
 * @param transactions  All categorized transactions (should cover ≥1 month)
 * @param sourceRange   The date range represented by the transactions
 * @param picks         The types the user picked for stores' lines (storeTypes.ts)
 * @returns             A Budget document ready for display, editing, and export
 */
export function generateBudget(
  transactions: Transaction[],
  sourceRange: { start: string; end: string },
  picks: StoreTypes = {},
): Budget {
  const numMonths = countMonths(sourceRange.start, sourceRange.end)

  // ── Income lines ──────────────────────────────────────────────────────────
  const incomeBySource = new Map<string, number[]>()
  for (const tx of transactions) {
    const source = incomeSource(tx, tx.category)
    if (source === undefined) continue
    if (!incomeBySource.has(source)) incomeBySource.set(source, [])
    incomeBySource.get(source)!.push(tx.amount)
  }

  const incomeLines: BudgetLine[] = []
  for (const [source, amounts] of incomeBySource) {
    const avg = mean(amounts)
    const cv = avg > 0 ? stddev(amounts, avg) / avg : 0
    const monthlyAmount = avg * (amounts.length / numMonths)
    incomeLines.push({
      category: source,
      type: cv < 0.1 ? 'fixed' : 'variable-predictable',
      amount: Math.round(monthlyAmount * 100) / 100,
      notes: '',
    })
  }

  // Sort income: fixed first, then by amount desc
  incomeLines.sort((a, b) => {
    if (a.type === 'fixed' && b.type !== 'fixed') return -1
    if (a.type !== 'fixed' && b.type === 'fixed') return 1
    return b.amount - a.amount
  })

  // ── Expense lines ─────────────────────────────────────────────────────────
  // Each row with spending (debits, and refunds, which net against their category), by its store
  const { recurring, storeOf, keysOf } = budgetStores(transactions)
  const rowsAt = new Map<string, Transaction[]>()
  for (const [tx, store] of storeOf) {
    const rows = rowsAt.get(store)
    if (rows) rows.push(tx)
    else rowsAt.set(store, [tx])
  }

  // Fixed and variable-predictable lines from recurring detection, in the type picked for the store
  const expenseLines: BudgetLine[] = []
  for (const r of recurring) {
    const picked = pickedType(picks, keysOf.get(r.merchant)!)
    expenseLines.push(picked === 'one-time'
      ? oneTimeLine(r.category, r.merchant, rowsAt.get(r.merchant) ?? [])
      : { category: r.category, merchant: r.merchant, type: picked ?? r.type, amount: toCents(monthlyEquivalent(r)), notes: '' })
  }

  // The stores with lines of their own: the recurring merchants, and the stores picked a type
  const ownLine = new Set(recurring.map((r) => r.merchant))
  for (const [store, rows] of rowsAt) {
    if (ownLine.has(store)) continue
    const picked = pickedType(picks, keysOf.get(store)!)
    const spent = rows.filter((tx) => EXPENSE_CATEGORIES.has(tx.category))
    // A store with only refunds here has no purchases to budget: they stay with their category
    if (picked === undefined || !spent.some((tx) => tx.type === 'debit')) continue
    ownLine.add(store)
    const category = mostCommonCategory(spent)
    expenseLines.push(picked === 'one-time'
      ? oneTimeLine(category, store, spent)
      : { category, merchant: store, type: picked, amount: toCents(perMonthCharged(spent)), notes: '' })
  }

  // Category-level variable-discretionary lines:
  // sum transactions NOT already covered by a store's own line, group by category
  const remainderByCategory = new Map<string, Transaction[]>()
  for (const [tx, store] of storeOf) {
    if (ownLine.has(store)) continue  // already in its store's line
    if (!EXPENSE_CATEGORIES.has(tx.category)) continue

    if (!remainderByCategory.has(tx.category)) remainderByCategory.set(tx.category, [])
    remainderByCategory.get(tx.category)!.push(tx)
  }

  // One-time detection: stores with 1–2 purchases AND amount > 2× category median
  // We compute the category median first, then flag outliers.
  for (const [category, categoryTxns] of remainderByCategory) {
    // Monthly totals for median calculation
    const monthMap = monthlyTotals(categoryTxns)
    const monthValues = [...monthMap.values()]
    const categoryMedian = median(monthValues)

    // Group remaining txns by store (every spelling of one store together) to find one-timers
    const byMerchant = new Map<string, Transaction[]>()
    for (const tx of categoryTxns) {
      const m = storeOf.get(tx)!
      if (!byMerchant.has(m)) byMerchant.set(m, [])
      byMerchant.get(m)!.push(tx)
    }

    // Stores with 1–2 purchases AND net total > 2× category median → one-time; refunds aren't purchases
    const oneTimeMerchants = new Set<string>()
    for (const [merchant, merchantTxns] of byMerchant) {
      const total = merchantTxns.reduce((s, tx) => s + spendingAmount(tx, tx.category), 0)
      const purchases = merchantTxns.filter((tx) => tx.type === 'debit').length
      if (purchases <= 2 && total > 2 * categoryMedian && categoryMedian > 0) {
        oneTimeMerchants.add(merchant)
        expenseLines.push(oneTimeLine(category, merchant, merchantTxns))
      }
    }

    // Budget amount = median of monthly totals of the non-one-time transactions
    const regularTxns = categoryTxns.filter((tx) => !oneTimeMerchants.has(storeOf.get(tx)!))
    if (regularTxns.length === 0) continue

    const regularMonthMap = monthlyTotals(regularTxns)
    const regularMonthValues = [...regularMonthMap.values()]
    const budgetAmount = median(regularMonthValues)
    if (budgetAmount <= 0) continue

    expenseLines.push({
      category,
      type: 'variable-discretionary',
      amount: Math.round(budgetAmount * 100) / 100,
      notes: '',
    })
  }

  // Sort expense lines: fixed → variable-predictable → variable-discretionary → one-time, then by amount desc within type
  const typeOrder: Record<string, number> = {
    'fixed': 0, 'variable-predictable': 1, 'variable-discretionary': 2, 'one-time': 3,
  }
  expenseLines.sort((a, b) => {
    const typeSort = (typeOrder[a.type] ?? 4) - (typeOrder[b.type] ?? 4)
    if (typeSort !== 0) return typeSort
    return b.amount - a.amount
  })

  const totalIncome = incomeLines.reduce((s, l) => s + l.amount, 0)

  // Generate a name from the date range
  const startLabel = formatMonthLabel(sourceRange.start)
  const endLabel = formatMonthLabel(sourceRange.end)
  const name = startLabel === endLabel ? `${startLabel} Budget` : `${startLabel}–${endLabel} Budget`

  return {
    id: `budget-${Date.now()}`,
    name,
    generatedAt: localIso(new Date()),
    sourceRange,
    income: incomeLines,
    expenses: expenseLines,
    totalIncome: Math.round(totalIncome * 100) / 100,
    totalExpenses: expenseTotal(expenseLines),
  }
}

function formatMonthLabel(iso: string): string {
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
  const [year, month] = iso.split('-').map(Number)
  return `${MONTHS[month - 1]} ${year}`
}

// ── Changing a line's type ─────────────────────────────────────────────────

/**
 * What a One-time line made a monthly type is budgeted: for a store's line, what its rows came to
 * per month it was charged (perMonthCharged); for a category's, what its Flexible line is made
 * from, the median month of its rows at stores without a line of their own.
 */
function monthlyFigure(budget: Budget, line: BudgetLine, stores: BudgetStores): number {
  if (line.merchant !== undefined) {
    return perMonthCharged(storeRows(stores, line.merchant).filter((tx) => EXPENSE_CATEGORIES.has(tx.category)))
  }
  const ownLine = new Set(budget.expenses.flatMap((l) => (l.merchant === undefined ? [] : [storeNamed(stores, l.merchant) ?? l.merchant])))
  const rows = [...stores.storeOf].filter(([tx, store]) => tx.category === line.category && !ownLine.has(store)).map(([tx]) => tx)
  return median([...monthlyTotals(rows).values()])
}

/**
 * The budget with expense line `index` changed to `type`, and its total to match. Made One-time,
 * a line's amount is set aside (0, as a one-time line found is), and its notes stay. A One-time
 * line made a monthly type takes its monthly figure from the budget's rows (`stores`, of its
 * budgetSource), and loses the app's note that it was left out. Between monthly types only the
 * type changes.
 */
export function retypeLine(budget: Budget, index: number, type: BudgetLineType, stores: BudgetStores): Budget {
  const line = budget.expenses[index]
  if (line === undefined || line.type === type) return budget
  const changed: BudgetLine =
    type === 'one-time' ? { ...line, type, amount: 0 }
    : line.type !== 'one-time' ? { ...line, type }
    : {
      ...line,
      type,
      amount: toCents(monthlyFigure(budget, line, stores)),
      notes: isOneTimeNote(line.notes) ? '' : line.notes,
    }
  const expenses = budget.expenses.map((l, i) => (i === index ? changed : l))
  return { ...budget, expenses, totalExpenses: expenseTotal(expenses) }
}

// ── Budget vs. Actual comparison ──────────────────────────────────────────

/**
 * Mean monthly amounts over the full history, counted as the actuals are: income per source
 * (keyed as the budget's income lines are), and net spending per category as it shows. Divided by
 * the months the history spans, first to last transaction, as the actuals divide by their range's.
 */
function historicalMonthlyAverages(
  transactions: Transaction[],
  overrides: Record<string, string>,
): { income: Map<string, number>; expenses: Map<string, number> } {
  const months = new Set<string>()
  const income = new Map<string, number>()
  const expenses = new Map<string, number>()
  let first: Date | undefined
  let last: Date | undefined
  for (const tx of transactions) {
    // The span counts every row, transfers too, as the actuals' range (the loaded data's) does
    if (!first || tx.date < first) first = tx.date
    if (!last || tx.date > last) last = tx.date
    const category = displayCategory(tx, overrides)
    if (category === 'Transfer') continue
    months.add(monthKey(tx.date))
    const source = incomeSource(tx, category)
    if (source !== undefined) income.set(source, (income.get(source) ?? 0) + tx.amount)
    const spent = spendingAmount(tx, category)
    if (spent !== 0) expenses.set(category, (expenses.get(category) ?? 0) + spent)
  }
  if (months.size < 2 || !first || !last) return { income: new Map(), expenses: new Map() }
  const span = Math.max(1, monthsBetween(first, last))
  const perMonth = (totals: Map<string, number>): Map<string, number> =>
    new Map([...totals].map(([key, total]) => [key, Math.max(0, total) / span]))
  return { income: perMonth(income), expenses: perMonth(expenses) }
}

/**
 * Compare a budget against actual transactions for a given date range.
 * Actuals are normalized to a per-month rate.
 *
 * @param allTransactions  Full history used to compute historical monthly averages (optional).
 *                         Pass undefined to omit the avgPerMonth column.
 */
export function compareBudgetToActual(
  budget: Budget,
  transactions: Transaction[],
  overrides: Record<string, string>,
  dateRange: { start: string; end: string },
  allTransactions?: Transaction[],
): BudgetComparisonResult {
  const numMonths = countMonths(dateRange.start, dateRange.end)

  // Historical averages from full transaction history (if provided)
  const historical = allTransactions
    ? historicalMonthlyAverages(allTransactions, overrides)
    : { income: new Map<string, number>(), expenses: new Map<string, number>() }

  // Categories as the user sees them (overrides, then "Uncategorized" for unclassified rows, as
  // in the Sankey). Income: the same sources as generateBudget. Expenses: debits, net of refunds.
  const actualIncomeBySource = new Map<string, number>()
  const actualExpenseByCategory = new Map<string, number>()
  for (const tx of transactions) {
    const category = displayCategory(tx, overrides)
    const source = incomeSource(tx, category)
    if (source !== undefined) actualIncomeBySource.set(source, (actualIncomeBySource.get(source) ?? 0) + tx.amount)
    const spent = spendingAmount(tx, category)
    if (spent !== 0) actualExpenseByCategory.set(category, (actualExpenseByCategory.get(category) ?? 0) + spent)
  }

  const lines: BudgetComparison[] = []

  // Income comparisons
  for (const line of budget.income) {
    const actualTotal = actualIncomeBySource.get(line.category) ?? 0
    const actual = actualTotal / numMonths
    const difference = actual - line.amount  // positive = earned more than budgeted (good)
    const avg = historical.income.get(line.category)
    lines.push({
      category: line.category,
      type: line.type,
      budgeted: line.amount,
      actual: Math.round(actual * 100) / 100,
      difference: Math.round(difference * 100) / 100,
      percentUsed: line.amount > 0 ? Math.round((actual / line.amount) * 100) : Infinity,
      section: 'income',
      ...(avg !== undefined ? { avgPerMonth: Math.round(avg * 100) / 100 } : {}),
    })
  }

  // Expense comparisons — aggregate by category for variable-discretionary,
  // use category for fixed/variable-predictable merchant lines too
  const expenseLinesByCategory = new Map<string, BudgetLine[]>()
  for (const line of budget.expenses) {
    if (line.type === 'one-time') continue
    const key = line.category
    if (!expenseLinesByCategory.has(key)) expenseLinesByCategory.set(key, [])
    expenseLinesByCategory.get(key)!.push(line)
  }

  // Collect all unique categories from both budget and actuals
  const allExpenseCategories = new Set([
    ...expenseLinesByCategory.keys(),
    ...actualExpenseByCategory.keys(),
  ])

  for (const category of allExpenseCategories) {
    if (category === 'Transfer') continue
    const budgetedLines = expenseLinesByCategory.get(category) ?? []
    // A category with nothing budgeted and only refunds in the range has nothing to show
    if (budgetedLines.length === 0 && (actualExpenseByCategory.get(category) ?? 0) <= 0) continue
    const budgeted = budgetedLines.reduce((s, l) => s + l.amount, 0)
    // Refunds larger than the period's spending leave nothing spent, not a negative amount
    const actualTotal = Math.max(0, actualExpenseByCategory.get(category) ?? 0)
    const actual = actualTotal / numMonths
    const difference = budgeted - actual  // positive = under budget (good for expenses)

    // Use the most specific type for display
    const type = budgetedLines[0]?.type ?? 'variable-discretionary'
    const avg = historical.expenses.get(category)

    lines.push({
      category,
      type,
      budgeted: Math.round(budgeted * 100) / 100,
      actual: Math.round(actual * 100) / 100,
      difference: Math.round(difference * 100) / 100,
      percentUsed: budgeted > 0 ? Math.round((actual / budgeted) * 100) : Infinity,
      section: 'expenses',
      ...(avg !== undefined ? { avgPerMonth: Math.round(avg * 100) / 100 } : {}),
    })
  }

  const incomeLines = lines.filter((l) => l.section === 'income')
  const expenseLines = lines.filter((l) => l.section === 'expenses')

  const totalBudgetedIncome = incomeLines.reduce((s, l) => s + l.budgeted, 0)
  const totalActualIncome = incomeLines.reduce((s, l) => s + l.actual, 0)
  const totalBudgetedExpenses = expenseLines.reduce((s, l) => s + l.budgeted, 0)
  const totalActualExpenses = expenseLines.reduce((s, l) => s + l.actual, 0)

  return {
    lines,
    totalBudgetedIncome: Math.round(totalBudgetedIncome * 100) / 100,
    totalActualIncome: Math.round(totalActualIncome * 100) / 100,
    totalBudgetedExpenses: Math.round(totalBudgetedExpenses * 100) / 100,
    totalActualExpenses: Math.round(totalActualExpenses * 100) / 100,
    netBudgeted: Math.round((totalBudgetedIncome - totalBudgetedExpenses) * 100) / 100,
    netActual: Math.round((totalActualIncome - totalActualExpenses) * 100) / 100,
  }
}
