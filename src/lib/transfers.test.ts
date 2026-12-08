import { describe, it, expect } from 'vitest'
import { detectTransfers } from './transfers'
import type { Transaction } from './types'

function makeTx(overrides: Partial<Transaction>): Transaction {
  return {
    id: `tx-test-${Math.random()}`,
    date: new Date('2024-01-15'),
    description: 'Test',
    amount: 100,
    type: 'debit',
    category: 'Other',
    subcategory: '',
    sourceFile: 'test.csv',
    ...overrides,
  }
}

describe('detectTransfers', () => {
  it('flags Zelle transactions', () => {
    const txns = [
      makeTx({ id: 'z1', description: 'Zelle payment to John' }),
      makeTx({ id: 'z2', description: 'Grocery Store' }),
    ]
    const ids = detectTransfers(txns)
    expect(ids.has('z1')).toBe(true)
    expect(ids.has('z2')).toBe(false)
  })

  it('flags Venmo transactions', () => {
    const txns = [makeTx({ id: 'v1', description: 'Venmo - payment' })]
    const ids = detectTransfers(txns)
    expect(ids.has('v1')).toBe(true)
  })

  it('flags Transfer keyword', () => {
    const txns = [
      makeTx({ id: 't1', description: 'Online Transfer to Savings' }),
      makeTx({ id: 't2', description: 'Transfer from Checking' }),
    ]
    const ids = detectTransfers(txns)
    expect(ids.has('t1')).toBe(true)
    expect(ids.has('t2')).toBe(true)
  })

  it('does not flag regular transactions', () => {
    const txns = [
      makeTx({ id: 'r1', description: 'AMAZON.COM' }),
      makeTx({ id: 'r2', description: 'SHELL OIL 57442' }),
      makeTx({ id: 'r3', description: 'DIRECT DEPOSIT EMPLOYER' }),
    ]
    const ids = detectTransfers(txns)
    expect(ids.size).toBe(0)
  })

  it('matches cross-file debit/credit pairs by amount and date', () => {
    const txns = [
      makeTx({
        id: 'd1',
        type: 'debit',
        amount: 500,
        sourceFile: 'checking.csv',
        date: new Date('2024-01-15'),
        description: 'ONLINE PAYMENT',
      }),
      makeTx({
        id: 'c1',
        type: 'credit',
        amount: 500,
        sourceFile: 'savings.csv',
        date: new Date('2024-01-16'),
        description: 'DEPOSIT',
      }),
    ]
    const ids = detectTransfers(txns)
    expect(ids.has('d1')).toBe(true)
    expect(ids.has('c1')).toBe(true)
  })

  it('does not match same-file pairs', () => {
    const txns = [
      makeTx({ id: 's1', type: 'debit', amount: 500, sourceFile: 'same.csv', date: new Date('2024-01-15'), description: 'MOBILE PMT' }),
      makeTx({ id: 's2', type: 'credit', amount: 500, sourceFile: 'same.csv', date: new Date('2024-01-15'), description: 'DEPOSIT' }),
    ]
    const ids = detectTransfers(txns)
    expect(ids.size).toBe(0)
  })
})

describe('detectTransfers — card payments', () => {
  it.each([
    'PAYMENT THANK YOU',
    'ONLINE PAYMENT - THANK YOU',
    'AUTOMATIC PAYMENT - THANK YOU',
    'Payment Thank You-Mobile',
    'PAYMENT, THANK YOU',
    'MOBILE PAYMENT - THANKYOU',
    'THANK YOU FOR YOUR PAYMENT',
    'AUTOPAY PAYMENT - THANK YOU',
  ])('flags the card-side payment line %j', (description) => {
    const ids = detectTransfers([makeTx({ id: 'p', type: 'credit', description })])
    expect(ids.has('p')).toBe(true)
  })

  it.each(['PAYMENT TO DENTIST', 'INSURANCE AUTOPAY', 'THANK YOU CAFE'])(
    'does not flag %j on its own',
    (description) => {
      const ids = detectTransfers([makeTx({ id: 'x', description })])
      expect(ids.has('x')).toBe(false)
    },
  )

  it('pairs a checking-side payment that no Phase 1 pattern knows with the card-side credit', () => {
    // The card-side line is a Phase 1 match; it must still be eligible as a Phase 2 partner,
    // or the checking-side debit counts as spending on top of the charges it paid.
    const txns = [
      makeTx({ id: 'chk', type: 'debit', amount: 1834.27, sourceFile: 'checking.csv', date: new Date('2024-03-04'), description: 'NORTHWIND CRD AUTOPAY 0042' }),
      makeTx({ id: 'card', type: 'credit', amount: 1834.27, sourceFile: 'card.csv', date: new Date('2024-03-05'), description: 'PAYMENT THANK YOU' }),
    ]
    const ids = detectTransfers(txns)
    expect(ids.has('chk')).toBe(true)
    expect(ids.has('card')).toBe(true)
  })
})

describe('detectTransfers — cross-file pairing', () => {
  it('requires the exact amount, so a card payment cannot cancel a similar-sized row', () => {
    const txns = [
      makeTx({ id: 'pay', type: 'debit', amount: 2300, sourceFile: 'checking.csv', date: new Date('2024-01-15'), description: 'CARD SVCS EPAYMENT' }),
      makeTx({ id: 'near', type: 'credit', amount: 2310, sourceFile: 'other.csv', date: new Date('2024-01-15'), description: 'DEPOSIT' }),
    ]
    const ids = detectTransfers(txns)
    expect(ids.has('pay')).toBe(false)
    expect(ids.has('near')).toBe(false)
  })

  it('never pairs a paycheck, even at the exact amount', () => {
    const txns = [
      makeTx({ id: 'pay', type: 'debit', amount: 2300, sourceFile: 'checking.csv', date: new Date('2024-01-15'), description: 'CARD SVCS EPAYMENT' }),
      makeTx({ id: 'salary', type: 'credit', amount: 2300, sourceFile: 'joint.csv', date: new Date('2024-01-16'), description: 'ACH DEP ACME CORP PAYROLL' }),
    ]
    const ids = detectTransfers(txns)
    expect(ids.has('salary')).toBe(false)
  })

  it('pairs one-to-one, closest date first', () => {
    const txns = [
      makeTx({ id: 'out', type: 'debit', amount: 500, sourceFile: 'checking.csv', date: new Date('2024-01-10'), description: 'MOBILE PMT' }),
      makeTx({ id: 'far', type: 'credit', amount: 500, sourceFile: 'savings.csv', date: new Date('2024-01-12'), description: 'DEPOSIT' }),
      makeTx({ id: 'near', type: 'credit', amount: 500, sourceFile: 'brokerage.csv', date: new Date('2024-01-11'), description: 'DEPOSIT' }),
    ]
    const ids = detectTransfers(txns)
    expect([...ids].sort()).toEqual(['near', 'out'])
  })

  it('does not pair rows that share an amount when neither reads like a transfer', () => {
    const txns = [
      makeTx({ id: 'shop', type: 'debit', amount: 42.17, sourceFile: 'checking.csv', date: new Date('2024-02-01'), description: 'GROCERY OUTLET 112' }),
      makeTx({ id: 'refund', type: 'credit', amount: 42.17, sourceFile: 'card.csv', date: new Date('2024-02-02'), description: 'GADGET NOOK RETURN' }),
    ]
    expect(detectTransfers(txns).size).toBe(0)
  })

  it('does not let a card-side payment claim a same-amount purchase on another card', () => {
    const txns = [
      makeTx({ id: 'pay', type: 'credit', amount: 250, sourceFile: 'card-a.csv', date: new Date('2024-04-01'), description: 'PAYMENT THANK YOU' }),
      makeTx({ id: 'buy', type: 'debit', amount: 250, sourceFile: 'card-b.csv', date: new Date('2024-04-03'), description: 'BEST BUY 00123' }),
    ]
    const ids = detectTransfers(txns)
    expect(ids.has('pay')).toBe(true)
    expect(ids.has('buy')).toBe(false)
  })

  it('does not pair a bill payment with an unrelated reimbursement', () => {
    const txns = [
      makeTx({ id: 'bill', type: 'debit', amount: 200, sourceFile: 'card.csv', date: new Date('2024-04-01'), description: 'PAYMENT TO DENTIST' }),
      makeTx({ id: 'reimb', type: 'credit', amount: 200, sourceFile: 'checking.csv', date: new Date('2024-04-04'), description: 'DELTA DENTAL REIMB' }),
    ]
    expect(detectTransfers(txns).size).toBe(0)
  })

  it('counts calendar days, so a week that spans a clock change still pairs', () => {
    // Local midnights a week apart across the US autumn change are 7 days and 1 hour apart.
    const txns = [
      makeTx({ id: 'out', type: 'debit', amount: 750, sourceFile: 'joint.csv', date: new Date('2024-11-01T00:00:00-07:00'), description: 'EXT TRNSFR' }),
      makeTx({ id: 'in', type: 'credit', amount: 750, sourceFile: 'personal.csv', date: new Date('2024-11-08T00:00:00-08:00'), description: 'DEPOSIT' }),
    ]
    expect(detectTransfers(txns).has('in')).toBe(true)
  })

  it('pairs up to seven days apart and no further', () => {
    const debit = makeTx({ id: 'out', type: 'debit', amount: 750, sourceFile: 'joint.csv', date: new Date('2024-05-01'), description: 'EXT TRNSFR' })
    const within = makeTx({ id: 'in', type: 'credit', amount: 750, sourceFile: 'personal.csv', date: new Date('2024-05-08'), description: 'DEPOSIT' })
    const beyond = { ...within, date: new Date('2024-05-09') }
    expect(detectTransfers([debit, within]).has('in')).toBe(true)
    expect(detectTransfers([debit, beyond]).has('in')).toBe(false)
  })
})
