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
  /** Change an expense line's type (useBudget's handleRetypeLine), as Regenerate Budget would then have it, and keep the type for the next budget */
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

/**
 * The budget's income and expense lines, with their totals. The tables say their roles outright:
 * on a phone their rows are laid out as grids (global.css), which drops a table's own roles in
 * some browsers, and the hidden headings still name the columns.
 */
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
      <table className="budget-table" role="table">
        <thead role="rowgroup">
          <tr role="row">
            <th role="columnheader">Source</th>
            <th role="columnheader">Type</th>
            <th role="columnheader">Monthly</th>
            <th role="columnheader">Notes</th>
          </tr>
        </thead>
        <tbody role="rowgroup">
          {budget.income.map((line, i) => (
            <tr role="row" key={`income-${i}`} className={`budget-row budget-row--${line.type}`}>
              <td role="cell">{decodeEntities(line.category)}</td>
              <td role="cell"><span className="budget-type-badge">{TYPE_LABELS[line.type]}</span></td>
              <td role="cell"><EditableAmount value={line.amount} onChange={(v) => handleIncomeAmount(i, v)} /></td>
              <td role="cell"><EditableNotes value={line.notes} onChange={(v) => handleIncomeNotes(i, v)} /></td>
            </tr>
          ))}
        </tbody>
        <tfoot role="rowgroup">
          <tr role="row" className="budget-total-row">
            <td role="cell" colSpan={2}><strong>Total Income</strong></td>
            <td role="cell"><strong>{formatMoney(totalIncome, { cents: true })}</strong></td>
            <td role="cell" />
          </tr>
        </tfoot>
      </table>

      <h3 className="budget-section-title">Expenses</h3>
      <table className="budget-table" role="table">
        <thead role="rowgroup">
          <tr role="row">
            <th role="columnheader">Category / Merchant</th>
            <th role="columnheader">Type</th>
            <th role="columnheader">Monthly</th>
            <th role="columnheader">Notes</th>
          </tr>
        </thead>
        <tbody role="rowgroup">
          {budget.expenses.map((line, i) => {
            const name = decodeEntities(line.merchant ?? categoryLabel(line.category))
            return (
              <tr role="row" key={`expense-${i}`} className={`budget-row budget-row--${line.type}`}>
                <td role="cell">{name}</td>
                <td role="cell"><LineTypeSelect name={name} type={line.type} onChange={(type) => onRetype(i, type)} /></td>
                <td role="cell">
                  <EditableAmount
                    value={line.amount}
                    onChange={(v) => handleExpenseAmount(i, v)}
                    disabled={line.type === 'one-time'}
                  />
                </td>
                <td role="cell"><EditableNotes value={line.notes} onChange={(v) => handleExpenseNotes(i, v)} /></td>
              </tr>
            )
          })}
        </tbody>
        <tfoot role="rowgroup">
          <tr role="row" className="budget-total-row">
            <td role="cell" colSpan={2}><strong>Total Expenses</strong></td>
            <td role="cell"><strong>{formatMoney(totalExpenses, { cents: true })}</strong></td>
            <td role="cell" />
          </tr>
          <tr role="row" className={`budget-surplus-row ${surplus >= 0 ? 'budget-surplus-row--positive' : 'budget-surplus-row--negative'}`}>
            <td role="cell" colSpan={2}><strong>{surplus >= 0 ? 'Monthly Surplus' : 'Monthly Deficit'}</strong></td>
            <td role="cell"><strong>{formatMoney(surplus, { cents: true, signed: true })}</strong></td>
            <td role="cell" />
          </tr>
        </tfoot>
      </table>
    </div>
  )
}
