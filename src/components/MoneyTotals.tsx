import { formatMoney } from '../lib/money'
import { toCents } from '../lib/spending'

interface MoneyTotalsProps {
  /** What came in, as flowTotals counts it */
  cameIn: number
  /** What went out, as flowTotals counts it */
  wentOut: number
}

/**
 * What came in, what went out and what's left over, in whole dollars as the chart names them.
 * When more went out than came in, what's left over is below zero, and says so.
 */
export function MoneyTotals({ cameIn, wentOut }: MoneyTotalsProps) {
  const leftOver = toCents(cameIn - wentOut)
  const short = leftOver < 0
  return (
    <dl className="money-totals">
      <div className="money-totals__item">
        <dt>Came in</dt>
        <dd className="money-totals__value money-totals__value--in">{formatMoney(cameIn, { cents: false })}</dd>
      </div>
      <div className="money-totals__item">
        <dt>Went out</dt>
        <dd className="money-totals__value">{formatMoney(wentOut, { cents: false })}</dd>
      </div>
      <div className="money-totals__item">
        <dt>Left over</dt>
        <dd className={`money-totals__value money-totals__value--${short ? 'short' : 'in'}`}>
          {formatMoney(leftOver, { cents: false })}
        </dd>
        {short && <dd className="money-totals__note">Spent more than came in</dd>}
      </div>
    </dl>
  )
}
