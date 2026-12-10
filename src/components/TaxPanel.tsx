import type { Transaction } from '../lib/types'
import type { TaxArea, TaxResult } from '../lib/lenses/types'
import { exportTaxCSV } from '../lib/lenses/export'
import { taxAreaName } from '../lib/lenses/taxAreas'
import { formatMoney } from '../lib/money'
import { TaxFlagPanel } from './TaxFlagPanel'

interface TaxPanelProps {
  /** The rows in view */
  rows: Transaction[]
  taxResults: TaxResult[]
  taxOverrides: Record<string, TaxArea>
  onOverride: (id: string, area: TaxArea) => void
  /** What the deductible areas add up to, as the chart draws them */
  deductible: number
  /** What spending with no tax benefit adds up to */
  nonDeductible: number
}

/**
 * Under the Tax deductions chart: what may be deductible and what isn't, the export for an
 * accountant, and the transactions Claude wasn't sure of
 */
export function TaxPanel({ rows, taxResults, taxOverrides, onOverride, deductible, nonDeductible }: TaxPanelProps) {
  return (
    <section className="tax-panel" aria-label="Tax deductions">
      <div className="tax-panel__head">
        <dl className="tax-panel__totals">
          <div className="tax-panel__total">
            <dt>Total deductible</dt>
            <dd className="tax-panel__value tax-panel__value--deductible">{formatMoney(deductible, { cents: true })}</dd>
          </div>
          <div className="tax-panel__total">
            <dt>{taxAreaName('non-deductible')}</dt>
            <dd className="tax-panel__value">{formatMoney(nonDeductible, { cents: true })}</dd>
          </div>
        </dl>
        <div className="tax-panel__export">
          <button type="button" className="tax-export-btn" onClick={() => exportTaxCSV(rows, taxResults, taxOverrides)}>
            Export for CPA
          </button>
          <span className="tax-export-hint">CSV sorted by tax area — share with your accountant</span>
        </div>
      </div>
      <TaxFlagPanel transactions={rows} taxResults={taxResults} taxOverrides={taxOverrides} onOverride={onOverride} />
    </section>
  )
}
