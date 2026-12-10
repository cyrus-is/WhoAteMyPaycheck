import type { Budget, BudgetLine, BudgetLineType } from './budget-types'
import { EXPENSE_CATEGORIES } from './types'
import { budgetExpenses, expenseTotal, isOneTimeNote } from './budget'
import { storeKeys, storeNamed } from './budgetStores'
import type { BudgetStores } from './budgetStores'
import { categoryKeys, withPick, withoutPick } from './storeTypes'
import type { StoreTypes } from './storeTypes'

/** The rows a budget is made from, as a changed line is worked out again from them */
export interface BudgetRows {
  /** The stores of the rows (budgetStores of budgetSource) */
  stores: BudgetStores
  /** The months they cover, as Regenerate Budget divides by (countMonths of its source range) */
  months: number
}

/** A line's type changed: the budget after, and the picks to keep */
export interface Retyped {
  budget: Budget
  picks: StoreTypes
}

/** The notes a line worked out again keeps: the user's own, or else the app's for it now */
function keptNotes(before: string, after: string): string {
  return before === '' || isOneTimeNote(before) ? after : before
}

/**
 * Expense line `index` changed to `type`, as Regenerate Budget would then have it.
 *
 * The type is picked for the line's store (every spelling of it), or for a category's line, its
 * category; picking the type the rows give it anyway drops the pick, so the line follows its rows
 * again. The budget's lines are made again with the picks (budgetExpenses), and those in the
 * categories the change reaches (the line's, and those of its store's rows) take their place: the
 * store's lines become what it has now, one line once it is picked a type, in the changed line's
 * place; a Flexible line takes the amount its rows give it now. Other lines there keep the user's
 * changes, while their type stays. Elsewhere nothing changes. Notes the user wrote stay.
 *
 * A store the rows don't have (a budget loaded from a file) changes alone: its amount is set aside
 * made One-time, and $0 to be typed in made monthly from One-time.
 */
export function retypeLine(budget: Budget, index: number, type: BudgetLineType, rows: BudgetRows, picks: StoreTypes): Retyped {
  const line = budget.expenses[index]
  if (line === undefined || line.type === type) return { budget, picks }
  const { stores, months } = rows
  const retyped = (expenses: BudgetLine[]): Budget => ({ ...budget, expenses, totalExpenses: expenseTotal(expenses) })
  const alone: BudgetLine = { ...line, type, amount: type === 'one-time' || line.type === 'one-time' ? 0 : line.amount }

  const store = line.merchant === undefined ? undefined : storeNamed(stores, line.merchant)
  if (line.merchant !== undefined && store === undefined) {
    return {
      budget: retyped(budget.expenses.map((l, i) => (i === index ? alone : l))),
      picks: withPick(picks, storeKeys(stores, line.merchant), type),
    }
  }

  const keys = store === undefined ? categoryKeys(line.category) : stores.keysOf.get(store)!
  const storeOf = (l: BudgetLine): string | undefined => (l.merchant === undefined ? undefined : storeNamed(stores, l.merchant) ?? l.merchant)
  /** Whether a line is the changed line's: its store's, or its category's own line */
  const isLine = (l: BudgetLine): boolean => (store === undefined
    ? l.merchant === undefined && l.category === line.category
    : storeOf(l) === store)
  const sameLine = (a: BudgetLine, b: BudgetLine): boolean => a.category === b.category && storeOf(a) === storeOf(b)

  const found = budgetExpenses(stores, months, withoutPick(picks, keys)).filter(isLine)
  const nextPicks = found.some((l) => l.type === type) ? withoutPick(picks, keys) : withPick(picks, keys, type)
  const remade = budgetExpenses(stores, months, nextPicks)

  const reached = new Set([line.category, ...budget.expenses.filter(isLine).map((l) => l.category), ...remade.filter(isLine).map((l) => l.category)])
  for (const [tx, s] of stores.storeOf) if (s === store && EXPENSE_CATEGORIES.has(tx.category)) reached.add(tx.category)
  const remadeHere = remade.filter((l) => reached.has(l.category))
  const used = new Set<BudgetLine>()

  const expenses: BudgetLine[] = []
  budget.expenses.forEach((l, i) => {
    if (i === index) {
      const own = remadeHere.filter(isLine)
      for (const r of own) used.add(r)
      expenses.push(...(own.length === 0 ? [alone] : own.map((r) => ({ ...r, notes: keptNotes(l.notes, r.notes) }))))
    } else if (isLine(l)) {
      // Another line of the store's: in the one changed
    } else if (!reached.has(l.category)) {
      expenses.push(l)
    } else {
      const r = remadeHere.find((candidate) => !used.has(candidate) && sameLine(candidate, l))
      // Gone, as the rows have it now
      if (r === undefined) return
      used.add(r)
      expenses.push(l.merchant === undefined || r.type !== l.type ? { ...r, notes: keptNotes(l.notes, r.notes) } : l)
    }
  })
  expenses.push(...remadeHere.filter((r) => !used.has(r)))
  return { budget: retyped(expenses), picks: nextPicks }
}
