import { formatMoney } from '../lib/money'
import { toCents } from '../lib/spending'

interface MoneyTotalsProps {
  /** What came in, as flowTotals counts it */
  cameIn: number
  /** What went out, as flowTotals counts it */
  wentOut: number
}

/** To the nearest dollar, as the whole-dollar format rounds a total: half a dollar rounds up */
const wholeDollars = (amount: number) => Math.round(toCents(amount))

/**
 * What came in, what went out and what's left over, in whole dollars as the chart names them.
 * What's left over is the difference of the two shown, so the three always add up on screen.
 * When more went out than came in, it's below zero, and says so.
 */
export function MoneyTotals({ cameIn, wentOut }: MoneyTotalsProps) {
  const shownIn = wholeDollars(cameIn)
  const shownOut = wholeDollars(wentOut)
  const leftOver = shownIn - shownOut
  const short = leftOver < 0
  return (
    <dl className="money-totals">
      <div className="money-totals__item">
        <dt>Came in</dt>
        <dd className="money-totals__value money-totals__value--in">{formatMoney(shownIn, { cents: false })}</dd>
      </div>
      <div className="money-totals__item">
        <dt>Went out</dt>
        <dd className="money-totals__value">{formatMoney(shownOut, { cents: false })}</dd>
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
