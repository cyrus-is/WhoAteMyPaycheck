import type { AnomalyResult } from '../lib/anomaly'
import type { BudgetState } from '../hooks/useBudget'
import { AnomalyInsights } from './AnomalyInsights'
import { BudgetPanel } from './BudgetPanel'
import { ErrorBoundary } from './ErrorBoundary'

interface BudgetTabProps {
  /** The categories whose spending in view stands out from their history */
  insights: AnomalyResult[]
  budget: BudgetState
  /** Whether any row is categorized: a budget is made from categorized rows only */
  categorized: boolean
  /** One person's rows are shown: the budget, which covers everyone, is hidden */
  onePerson: boolean
  /** The chart shown is Where it went, the one the budget's limits are drawn on */
  spendingView: boolean
  /** The example is shown or loading: no budget is made from it */
  example: boolean
}

/**
 * The Budget tab: how this period's spending compares with the months before it, then the budget,
 * with the switch that draws its limits on the chart. The switch stays as it's left when another
 * tab is opened, so the limits stay drawn.
 */
export function BudgetTab({ insights, budget, categorized, onePerson, spendingView, example }: BudgetTabProps) {
  return (
    <div className="budget-tab">
      <AnomalyInsights anomalies={insights} />
      {onePerson ? (
        <p className="budget-tab__note">The budget covers everyone&apos;s spending: choose Everyone to see it.</p>
      ) : budget.budget && categorized && (
        <div className="budget-tab__overlay">
          <label className="budget-overlay-label">
            <input type="checkbox" checked={budget.showBudgetOverlay} onChange={(e) => budget.setShowBudgetOverlay(e.target.checked)} />
            Show budget limits on chart
          </label>
          {!spendingView && <span className="budget-tab__note">They&apos;re drawn in Where it went.</span>}
        </div>
      )}
      {/* Hidden rather than removed while one person is shown, so it stays as the user left it */}
      <div hidden={onePerson}>
        <ErrorBoundary>
          <BudgetPanel
            budget={budget.budget}
            comparison={budget.budgetComparison}
            canGenerate={categorized && !example}
            hasEnoughHistory={budget.hasEnoughHistory}
            sampleData={example}
            onGenerate={budget.handleGenerateBudget}
            onUpdate={budget.handleUpdateBudget}
            onRetype={budget.handleRetypeLine}
            onImport={budget.handleImportBudget}
            onClear={budget.handleClearBudget}
          />
        </ErrorBoundary>
      </div>
    </div>
  )
}
