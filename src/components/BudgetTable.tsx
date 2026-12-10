import { decodeEntities } from '../lib/htmlEntities'
import { categoryLabel } from '../lib/classification'
import type { Budget, BudgetLine, BudgetLineType } from '../lib/budget-types'
import { formatMoney } from '../lib/money'
import { EditableAmount } from './EditableAmount'
import { EditableNotes } from './EditableNotes'
import { LineTypeSelect } from './LineTypeSelect'

interface BudgetTableProps {
  budget: Budget
  onUpdate: (updated: Budget) => void
  /** Change an expense line's type (useBudget's handleRetypeLine): it fills in or sets aside the amount, and keeps a store's type for the next budget */
  onRetype: (index: number, type: BudgetLineType) => void
}

/** Income lines' types, as a badge */
const TYPE_LABELS: Record<BudgetLineType, string> = {
  'fixed': 'Fixed',
  'variable-predictable': 'Variable',
  'variable-discretionary': 'Discretionary',
  'one-time': 'One-time',
}

function updateLine(lines: BudgetLine[], index: number, patch: Partial<BudgetLine>): BudgetLine[] {
  return lines.map((l, i) => (i === index ? { ...l, ...patch } : l))
}

export function BudgetTable({ budget, onUpdate, onRetype }: BudgetTableProps) {
  function handleIncomeAmount(index: number, amount: number) {
    const income = updateLine(budget.income, index, { amount })
    const totalIncome = income.reduce((s, l) => s + l.amount, 0)
    onUpdate({ ...budget, income, totalIncome: Math.round(totalIncome * 100) / 100 })
  }

  function handleIncomeNotes(index: number, notes: string) {
    const income = updateLine(budget.income, index, { notes })
    onUpdate({ ...budget, income })
  }

  function handleExpenseAmount(index: number, amount: number) {
    const expenses = updateLine(budget.expenses, index, { amount })
    const totalExpenses = expenses
      .filter((l) => l.type !== 'one-time')
      .reduce((s, l) => s + l.amount, 0)
    onUpdate({ ...budget, expenses, totalExpenses: Math.round(totalExpenses * 100) / 100 })
  }

  function handleExpenseNotes(index: number, notes: string) {
    const expenses = updateLine(budget.expenses, index, { notes })
    onUpdate({ ...budget, expenses })
  }

  const totalIncome = budget.income.reduce((s, l) => s + l.amount, 0)
  const totalExpenses = budget.expenses
    .filter((l) => l.type !== 'one-time')
    .reduce((s, l) => s + l.amount, 0)
  // To the cent, so float noise can't make a balanced budget a deficit of $0.00
  const surplus = Math.round((totalIncome - totalExpenses) * 100) / 100

  return (
    <div className="budget-table-wrap">
      <h3 className="budget-section-title">Income</h3>
      <table className="budget-table">
        <thead>
          <tr>
            <th>Source</th>
            <th>Type</th>
            <th>Monthly</th>
            <th>Notes</th>
          </tr>
        </thead>
        <tbody>
          {budget.income.map((line, i) => (
            <tr key={`income-${i}`} className={`budget-row budget-row--${line.type}`}>
              <td>{decodeEntities(line.category)}</td>
              <td><span className="budget-type-badge">{TYPE_LABELS[line.type]}</span></td>
              <td><EditableAmount value={line.amount} onChange={(v) => handleIncomeAmount(i, v)} /></td>
              <td><EditableNotes value={line.notes} onChange={(v) => handleIncomeNotes(i, v)} /></td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="budget-total-row">
            <td colSpan={2}><strong>Total Income</strong></td>
            <td><strong>{formatMoney(totalIncome, { cents: true })}</strong></td>
            <td />
          </tr>
        </tfoot>
      </table>

      <h3 className="budget-section-title">Expenses</h3>
      <table className="budget-table">
        <thead>
          <tr>
            <th>Category / Merchant</th>
            <th>Type</th>
            <th>Monthly</th>
            <th>Notes</th>
          </tr>
        </thead>
        <tbody>
          {budget.expenses.map((line, i) => {
            const name = decodeEntities(line.merchant ?? categoryLabel(line.category))
            return (
              <tr key={`expense-${i}`} className={`budget-row budget-row--${line.type}`}>
                <td>{name}</td>
                <td><LineTypeSelect name={name} type={line.type} onChange={(type) => onRetype(i, type)} /></td>
                <td>
                  <EditableAmount
                    value={line.amount}
                    onChange={(v) => handleExpenseAmount(i, v)}
                    disabled={line.type === 'one-time'}
                  />
                </td>
                <td><EditableNotes value={line.notes} onChange={(v) => handleExpenseNotes(i, v)} /></td>
              </tr>
            )
          })}
        </tbody>
        <tfoot>
          <tr className="budget-total-row">
            <td colSpan={2}><strong>Total Expenses</strong></td>
            <td><strong>{formatMoney(totalExpenses, { cents: true })}</strong></td>
            <td />
          </tr>
          <tr className={`budget-surplus-row ${surplus >= 0 ? 'budget-surplus-row--positive' : 'budget-surplus-row--negative'}`}>
            <td colSpan={2}><strong>{surplus >= 0 ? 'Monthly Surplus' : 'Monthly Deficit'}</strong></td>
            <td><strong>{formatMoney(surplus, { cents: true, signed: true })}</strong></td>
            <td />
          </tr>
        </tfoot>
      </table>
    </div>
  )
}
