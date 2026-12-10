import type { RecurringMerchant } from '../lib/budget-types'
import { monthlyEquivalent, DRIFT_THRESHOLD, driftFraction } from '../lib/recurring'
import { formatMoney } from '../lib/money'

interface RecurringPanelProps {
  merchants: RecurringMerchant[]
}

const CADENCE_LABELS: Record<RecurringMerchant['cadence'], string> = {
  weekly: 'Weekly',
  monthly: 'Monthly',
  quarterly: 'Quarterly',
}

/** The payments that repeat, in the Bills and subscriptions tab, whose name is the panel's title */
export function RecurringPanel({ merchants }: RecurringPanelProps) {
  if (merchants.length === 0) {
    return <p className="recurring-panel__empty">No bills or subscriptions found. They show here once the same payment repeats.</p>
  }

  // Total is built from averageAmount (not lastAmount) even for fixed merchants — intentionally
  // smooths one-off blips rather than jumping on a single payment; the per-row drift flag below
  // is what surfaces a sustained price change to the user.
  const monthlyTotal = merchants.reduce((sum, m) => sum + monthlyEquivalent(m), 0)
  const sorted = [...merchants].sort((a, b) => monthlyEquivalent(b) - monthlyEquivalent(a))

  return (
    <section className="recurring-panel">
      <p className="recurring-panel__header">
        Together they come to{' '}
        <span className="recurring-panel__total">
          {formatMoney(monthlyTotal, { cents: true })}
          <span className="recurring-panel__total-unit">/mo</span>
        </span>
      </p>

      {/* Scrolls on its own on a narrow screen, rather than widening the page */}
      <div className="recurring-table-scroll">
        <table className="recurring-table">
          <thead>
            <tr>
              <th>Merchant</th>
              <th>Cadence</th>
              <th>Average</th>
              <th>Last</th>
            </tr>
          </thead>
          <tbody>
            {sorted.map((m) => {
              const drift = driftFraction(m)
              const drifted = Math.abs(drift) > DRIFT_THRESHOLD
              return (
                <tr key={m.merchant} className={`recurring-row${drifted ? ' recurring-row--drift' : ''}`}>
                  <td>
                    <span className="recurring-row__merchant">{m.merchant}</span>
                    <span className="recurring-row__category">{m.category}</span>
                  </td>
                  <td>{CADENCE_LABELS[m.cadence]}</td>
                  <td>{formatMoney(m.averageAmount, { cents: true })}</td>
                  <td>
                    {formatMoney(m.lastAmount, { cents: true })}
                    {drifted && (
                      <span
                        className="recurring-row__drift-flag"
                        title={`${drift > 0 ? '+' : ''}${(drift * 100).toFixed(1)}% vs average`}
                      >
                        {drift > 0 ? '▲' : '▼'} {Math.abs(drift * 100).toFixed(0)}%
                      </span>
                    )}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </section>
  )
}
