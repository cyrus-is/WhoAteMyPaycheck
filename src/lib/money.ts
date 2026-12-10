const WITH_CENTS = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})
const WHOLE_DOLLARS = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 })

/** The minus sign, not the hyphen: it lines up with the digits and reads as a sign */
const MINUS = '−'

export interface MoneyStyle {
  /** Show cents ($1,234.56), or round to whole dollars ($1,235) */
  cents: boolean
  /** Put + before an amount above zero, as a difference or money coming in shows */
  signed?: boolean
}

/**
 * An amount as the app shows it: $1,234.56, or $1,235 in whole dollars. A negative amount has its
 * sign before the dollar sign (−$2,818.63); one that rounds to zero has no sign. For text people
 * read, a notes column included. A number column in a file, and any value the app reads back,
 * stays a plain number.
 */
export function formatMoney(amount: number, { cents, signed = false }: MoneyStyle): string {
  const text = (cents ? WITH_CENTS : WHOLE_DOLLARS).format(Math.abs(amount))
  if (!/[1-9]/.test(text)) return text
  if (amount < 0) return `${MINUS}${text}`
  return signed ? `+${text}` : text
}
