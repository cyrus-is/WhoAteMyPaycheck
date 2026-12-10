import { describe, it, expect } from 'vitest'
import { formatMoney } from './money'

const cents = { cents: true }
const dollars = { cents: false }

describe('formatMoney', () => {
  it('separates thousands, with cents or in whole dollars', () => {
    expect(formatMoney(17520.55, cents)).toBe('$17,520.55')
    expect(formatMoney(73092, dollars)).toBe('$73,092')
    expect(formatMoney(12.5, cents)).toBe('$12.50')
    expect(formatMoney(999, dollars)).toBe('$999')
  })

  it('puts a minus sign, not a hyphen, before the dollar sign of a negative amount', () => {
    expect(formatMoney(-2818.63, cents)).toBe('−$2,818.63')
    expect(formatMoney(-2818.63, dollars)).toBe('−$2,819')
    expect(formatMoney(-2818.63, { cents: true, signed: true })).toBe('−$2,818.63')
  })

  it('puts + before an amount above zero only when asked', () => {
    expect(formatMoney(40, { cents: true, signed: true })).toBe('+$40.00')
    expect(formatMoney(40, cents)).toBe('$40.00')
  })

  it('gives zero, and an amount that rounds to it, no sign', () => {
    expect(formatMoney(0, cents)).toBe('$0.00')
    expect(formatMoney(-0, cents)).toBe('$0.00')
    expect(formatMoney(0, { cents: true, signed: true })).toBe('$0.00')
    expect(formatMoney(-0.004, cents)).toBe('$0.00')
    expect(formatMoney(0.004, { cents: true, signed: true })).toBe('$0.00')
    expect(formatMoney(-0.4, dollars)).toBe('$0')
  })

  it('rounds half a cent, or half a dollar, away from zero', () => {
    expect(formatMoney(1.005, cents)).toBe('$1.01')
    expect(formatMoney(2818.625, cents)).toBe('$2,818.63')
    expect(formatMoney(-0.005, cents)).toBe('−$0.01')
    expect(formatMoney(71694.5, dollars)).toBe('$71,695')
    expect(formatMoney(-0.5, dollars)).toBe('−$1')
  })

  it('formats large amounts in full', () => {
    expect(formatMoney(1234567.891, cents)).toBe('$1,234,567.89')
    expect(formatMoney(-1e12, dollars)).toBe('−$1,000,000,000,000')
  })
})
