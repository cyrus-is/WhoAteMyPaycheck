import { describe, it, expect } from 'vitest'
import { detectTransfers, isCardStatementLine, isPeerReturned, issuerIn } from './transfers'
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
  it('flags Zelle payments received', () => {
    const txns = [
      makeTx({ id: 'z1', type: 'credit', description: 'Zelle payment from John' }),
      makeTx({ id: 'z2', description: 'Grocery Store' }),
    ]
    const ids = detectTransfers(txns)
    expect(ids.has('z1')).toBe(true)
    expect(ids.has('z2')).toBe(false)
  })

  it('flags Venmo payments received', () => {
    const txns = [makeTx({ id: 'v1', type: 'credit', description: 'Venmo - payment' })]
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
      makeTx({ id: 'd1', type: 'debit', amount: 500, sourceFile: 'checking.csv', date: new Date('2024-01-15'), description: 'EXT TRNSFR TO SAV 4821' }),
      makeTx({ id: 'c1', type: 'credit', amount: 500, sourceFile: 'savings.csv', date: new Date('2024-01-16'), description: 'DEPOSIT' }),
    ]
    const ids = detectTransfers(txns)
    expect(ids.has('d1')).toBe(true)
    expect(ids.has('c1')).toBe(true)
  })

  it('does not match same-file pairs', () => {
    const txns = [
      makeTx({ id: 's1', type: 'debit', amount: 500, sourceFile: 'same.csv', date: new Date('2024-01-15'), description: 'EXT TRNSFR' }),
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

  it('keeps an unpaired card payment from a bank account as spending', () => {
    // Without the card's own statement loaded, this debit is the only record of that spending.
    const ids = detectTransfers([makeTx({ id: 'chk', type: 'debit', amount: 1834.27, description: 'CREDIT CARD PAYMENT' })])
    expect(ids.has('chk')).toBe(false)
  })

  it('pairs a checking-side card payment with the card-side credit', () => {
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

  it('pairs the card payment, not a closer same-amount bill', () => {
    const txns = [
      makeTx({ id: 'bill', type: 'debit', amount: 200, sourceFile: 'checking.csv', date: new Date('2024-04-02'), description: 'PAYMENT TO DENTIST' }),
      makeTx({ id: 'autopay', type: 'debit', amount: 200, sourceFile: 'checking.csv', date: new Date('2024-04-04'), description: 'NORTHWIND CREDIT CRD AUTOPAY' }),
      makeTx({ id: 'card', type: 'credit', amount: 200, sourceFile: 'card.csv', date: new Date('2024-04-02'), description: 'PAYMENT THANK YOU' }),
    ]
    expect([...detectTransfers(txns)].sort()).toEqual(['autopay', 'card'])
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
  it('pairs the card payment, not a same-amount utility e-payment', () => {
    const txns = [
      makeTx({ id: 'phone', type: 'debit', amount: 200, sourceFile: 'checking.csv', date: new Date('2024-04-02'), description: 'VERIZON WIRELESS EPAY' }),
      makeTx({ id: 'autopay', type: 'debit', amount: 200, sourceFile: 'checking.csv', date: new Date('2024-04-05'), description: 'NORTHWIND CRD AUTOPAY' }),
      makeTx({ id: 'card', type: 'credit', amount: 200, sourceFile: 'card.csv', date: new Date('2024-04-02'), description: 'PAYMENT THANK YOU' }),
    ]
    expect([...detectTransfers(txns)].sort()).toEqual(['autopay', 'card'])
  })

  it('pairs a card payment with card-side wording no Phase 1 pattern knows', () => {
    const txns = [
      makeTx({ id: 'chk', type: 'debit', amount: 1200, sourceFile: 'checking.csv', date: new Date('2024-04-02'), description: 'NORTHWIND BANK CRCARDPMT' }),
      makeTx({ id: 'card', type: 'credit', amount: 1200, sourceFile: 'card.csv', date: new Date('2024-04-03'), description: 'MOBILE PYMT' }),
    ]
    expect([...detectTransfers(txns)].sort()).toEqual(['card', 'chk'])
  })

  it('flags "PAYMENT RECEIVED - THANK YOU" on the card side', () => {
    const ids = detectTransfers([makeTx({ id: 'p', type: 'credit', description: 'PAYMENT RECEIVED - THANK YOU' })])
    expect(ids.has('p')).toBe(true)
  })

  it('does not read a UK debit-card purchase ("CARD PAYMENT TO") as a card bill payment', () => {
    const txns = [
      makeTx({ id: 'shop', type: 'debit', amount: 50, sourceFile: 'current.csv', date: new Date('2024-04-02'), description: 'CARD PAYMENT TO TESCO' }),
      makeTx({ id: 'friend', type: 'credit', amount: 50, sourceFile: 'savings.csv', date: new Date('2024-04-03'), description: 'PAYMENT FROM SAM' }),
    ]
    expect(detectTransfers(txns).size).toBe(0)
  })
  it('pairs a big-bank checking-side payment ("Payment to Chase card ending in ...")', () => {
    const txns = [
      makeTx({ id: 'chk', type: 'debit', amount: 812.4, sourceFile: 'checking.csv', date: new Date('2024-03-04'), description: 'Payment to Chase card ending in 1234' }),
      makeTx({ id: 'card', type: 'credit', amount: 812.4, sourceFile: 'card.csv', date: new Date('2024-03-05'), description: 'PAYMENT THANK YOU' }),
    ]
    expect([...detectTransfers(txns)].sort()).toEqual(['card', 'chk'])
  })

  it('does not pair a card-side payment with a bill that merely says payment', () => {
    const txns = [
      makeTx({ id: 'card', type: 'credit', amount: 200, sourceFile: 'card.csv', date: new Date('2024-04-02'), description: 'PAYMENT THANK YOU' }),
      makeTx({ id: 'dentist', type: 'debit', amount: 200, sourceFile: 'checking.csv', date: new Date('2024-04-04'), description: 'PAYMENT TO DENTIST' }),
    ]
    expect(detectTransfers(txns).has('dentist')).toBe(false)
  })

  it('pairs a card payment that names the issuer after the payment word ("ACH PMT AMEX")', () => {
    const txns = [
      makeTx({ id: 'chk', type: 'debit', amount: 925.1, sourceFile: 'checking.csv', date: new Date('2024-04-02'), description: 'ACH PMT AMEX EPAYMENT' }),
      makeTx({ id: 'card', type: 'credit', amount: 925.1, sourceFile: 'amex.csv', date: new Date('2024-04-03'), description: 'AUTOPAY PAYMENT - THANK YOU' }),
    ]
    expect([...detectTransfers(txns)].sort()).toEqual(['card', 'chk'])
  })

  it.each([
    'DISCOVER AUTO PAYMENT',
    'TARGET CARD SRVC PAYMENT',
    'CHASE CREDIT CRD AUTOPAY',
    'CHASE CREDIT CRD DES:AUTOPAY ID:123 INDN:ALEX DOE PPD',
    'BK OF AMER VISA ONLINE PMT',
    'CAPITAL ONE ONLINE PMT',
    'ONLINE PAYMENT TO CREDIT CARD 1234',
  ])(
    'pairs the card payment %j with the card statement',
    (description) => {
      const txns = [
        makeTx({ id: 'chk', type: 'debit', amount: 925.1, sourceFile: 'checking.csv', date: new Date('2024-04-02'), description }),
        makeTx({ id: 'card', type: 'credit', amount: 925.1, sourceFile: 'card.csv', date: new Date('2024-04-03'), description: 'PAYMENT THANK YOU' }),
      ]
      expect([...detectTransfers(txns)].sort()).toEqual(['card', 'chk'])
    },
  )

  it('never treats a loan, lending, escrow or insurance payment as a card payment', () => {
    for (const description of [
      'DISCOVER STUDENT LOANS PAYMENT',
      'CHASE HOME LENDING PMT',
      'WELLS FARGO HOME EQUITY PMT',
      'USAA P&C INS PAYMENT',
      'USAA P&C AUTOPAY',
      'CITI BIKE AUTOPAY',
    ]) {
      const txns = [
        makeTx({ id: 'loan', type: 'debit', amount: 350, sourceFile: 'checking.csv', date: new Date('2024-04-02'), description }),
        makeTx({ id: 'card', type: 'credit', amount: 350, sourceFile: 'card.csv', date: new Date('2024-04-03'), description: 'PAYMENT RECEIVED - THANK YOU' }),
      ]
      expect(detectTransfers(txns).has('loan')).toBe(false)
    }
  })

  it('gives the card line to a card payment, not to a closer bank payment that may be a car loan', () => {
    const txns = [
      makeTx({ id: 'card', type: 'credit', amount: 350, sourceFile: 'card.csv', date: new Date('2024-04-03'), description: 'PAYMENT THANK YOU' }),
      makeTx({ id: 'loan', type: 'debit', amount: 350, sourceFile: 'checking.csv', date: new Date('2024-04-02'), description: 'CAPITAL ONE AUTO PAY 1234' }),
      makeTx({ id: 'crd', type: 'debit', amount: 350, sourceFile: 'joint.csv', date: new Date('2024-04-06'), description: 'NORTHWIND CRD AUTOPAY' }),
    ]
    expect([...detectTransfers(txns)].sort()).toEqual(['card', 'crd'])
  })

  it('does not read a refund or income worded "ONLINE PAYMENT" as the card side of a payment', () => {
    for (const description of ['REFUND ONLINE PAYMENT ACME', 'FROM NORTHWIND CLIENT ONLINE PMT']) {
      const txns = [
        makeTx({ id: 'chk', type: 'debit', amount: 412.5, sourceFile: 'checking.csv', date: new Date('2024-04-02'), description: 'CHASE CREDIT CRD AUTOPAY' }),
        makeTx({ id: 'in', type: 'credit', amount: 412.5, sourceFile: 'joint.csv', date: new Date('2024-04-04'), description }),
      ]
      expect(detectTransfers(txns).has('in')).toBe(false)
    }
  })

  it('does not let a card line hide a transfer-worded debit nothing else claimed', () => {
    const txns = [
      makeTx({ id: 'rent', type: 'debit', amount: 1200, sourceFile: 'checking.csv', date: new Date('2024-04-02'), description: 'WEB TFR TO A LEE' }),
      makeTx({ id: 'card', type: 'credit', amount: 1200, sourceFile: 'card.csv', date: new Date('2024-04-05'), description: 'PAYMENT THANK YOU' }),
    ]
    expect(detectTransfers(txns).has('rent')).toBe(false)
  })

  it('flags a thank-you debit only as the bare card line', () => {
    // A light-use card file can have its sign misread; a biller puts its own name first.
    expect(detectTransfers([makeTx({ id: 'card', type: 'debit', description: 'AUTOPAY PAYMENT - THANK YOU' })]).has('card')).toBe(true)
    expect(detectTransfers([makeTx({ id: 'bill', type: 'debit', description: 'COMCAST PAYMENT THANK YOU' })]).size).toBe(0)
    expect(detectTransfers([makeTx({ id: 'bill', type: 'debit', description: 'ONLINE PAYMENT TO CITY WATER - THANK YOU' })]).size).toBe(0)
    expect(detectTransfers([makeTx({ id: 'in', type: 'credit', description: 'THANK YOU FOR YOUR PAYMENT FROM ACME' })]).size).toBe(0)
  })

  it.each(['CAPITAL ONE AUTOPAY PYMT', 'Payment Received'])(
    'pairs the terse card-side line %j with a card-payment debit',
    (description) => {
      const txns = [
        makeTx({ id: 'chk', type: 'debit', amount: 410.5, sourceFile: 'checking.csv', date: new Date('2024-04-02'), description: 'NORTHWIND CRCARDPMT' }),
        makeTx({ id: 'card', type: 'credit', amount: 410.5, sourceFile: 'card.csv', date: new Date('2024-04-03'), description }),
      ]
      expect([...detectTransfers(txns)].sort()).toEqual(['card', 'chk'])
    },
  )

  it('does not let a reference number make a person transfer look like an account transfer', () => {
    const txns = [
      makeTx({ id: 'rent', type: 'debit', amount: 1200, sourceFile: 'checking.csv', date: new Date('2024-04-02'), description: 'WEB TFR TO A LEE CONF 123456' }),
      makeTx({ id: 'partner', type: 'credit', amount: 1200, sourceFile: 'joint.csv', date: new Date('2024-04-03'), description: 'TFR FROM PARTNER 998877' }),
    ]
    expect(detectTransfers(txns).size).toBe(0)
  })

  it('reads long, awkward descriptions quickly', () => {
    // Each would backtrack for seconds in a regex that can split a long run more than one way.
    const awkward = [
      `ONLINE PAYMENT ${'A1234567890123 '.repeat(40)}XYZ`,
      `MOBILE PYMT ${'1-'.repeat(60)}1 x`,
      `${'BANK '.repeat(60)}x`,
      `CHASE ${'CARD '.repeat(60)}x`,
      `${'PAYMENT '.repeat(60)}THANK X`,
      `TFR TO ${'A1 '.repeat(60)}x`,
      `${'DEPOSIT '.repeat(60)}x`,
      `ZELLE ${'TO '.repeat(60)}x`,
      `ZELLE TO JANE RETURNED${' 1#1#1#1#1#1#1#1#1#1#'.repeat(300)} x`,
      `ZELLE TO ${"A '".repeat(300)}RETURNED`,
      `VENMO ${'1#1#1#1#1# '.repeat(300)}x`,
      `ZELLE ${'RETURNED '.repeat(300)}x`,
    ]
    const txns = [
      makeTx({ id: 'cardDebit', type: 'debit', amount: 99, sourceFile: 'checking.csv', date: new Date('2024-04-02'), description: 'NORTHWIND CRCARDPMT' }),
      makeTx({ id: 'tfrDebit', type: 'debit', amount: 99, sourceFile: 'checking.csv', date: new Date('2024-04-02'), description: 'TRANSFER TO SAVINGS' }),
      makeTx({ id: 'cardCredit', type: 'credit', amount: 99, sourceFile: 'card.csv', date: new Date('2024-04-03'), description: 'MOBILE PYMT' }),
      makeTx({ id: 'depCredit', type: 'credit', amount: 99, sourceFile: 'savings.csv', date: new Date('2024-04-03'), description: 'DEPOSIT' }),
      ...awkward.flatMap((description, i) => [
        makeTx({ id: `c${i}`, type: 'credit', amount: 99, sourceFile: `in${i}.csv`, date: new Date('2024-04-03'), description }),
        makeTx({ id: `d${i}`, type: 'debit', amount: 99, sourceFile: `out${i}.csv`, date: new Date('2024-04-03'), description }),
      ]),
    ]
    const start = performance.now()
    detectTransfers(txns)
    // Well above normal (a few ms) so a busy CI runner can't fail it; a regex that backtracks
    // exponentially on these takes far longer.
    expect(performance.now() - start).toBeLessThan(3000)
  })

  it('does not read a debit-card purchase at a venue named for a bank as a card payment', () => {
    for (const description of ['VISA DDA PUR 469216 CAPITAL ONE ARENA WASHINGTON DC', 'CHASE BANK VISA DEBIT 1234 STARBUCKS']) {
      const txns = [
        makeTx({ id: 'buy', type: 'debit', amount: 87.5, sourceFile: 'checking.csv', date: new Date('2024-01-02'), description }),
        makeTx({ id: 'card', type: 'credit', amount: 87.5, sourceFile: 'card.csv', date: new Date('2024-01-03'), description: 'PAYMENT THANK YOU' }),
      ]
      expect(detectTransfers(txns).has('buy')).toBe(false)
    }
  })

  it('does not read a payer named before "DEPOSIT" as a plain deposit', () => {
    const txns = [
      makeTx({ id: 'out', type: 'debit', amount: 500, sourceFile: 'checking.csv', date: new Date('2024-01-02'), description: 'EXT TRNSFR TO BROKERAGE' }),
      makeTx({ id: 'in', type: 'credit', amount: 500, sourceFile: 'joint.csv', date: new Date('2024-01-03'), description: 'ACME CORP DEPOSIT' }),
    ]
    expect(detectTransfers(txns).has('in')).toBe(false)
  })

  it('reads a card line cut short at "THANK", and BofA\'s card-side wording', () => {
    expect(detectTransfers([makeTx({ id: 'p', type: 'credit', description: 'AUTOMATIC PAYMENT - THANK' })]).has('p')).toBe(true)
    const txns = [
      makeTx({ id: 'chk', type: 'debit', amount: 640, sourceFile: 'checking.csv', date: new Date('2024-01-02'), description: 'BK OF AMER VISA ONLINE PMT' }),
      makeTx({ id: 'card', type: 'credit', amount: 640, sourceFile: 'card.csv', date: new Date('2024-01-03'), description: 'BA ELECTRONIC PAYMENT' }),
    ]
    expect([...detectTransfers(txns)].sort()).toEqual(['card', 'chk'])
  })

  it('pairs a card payment with a card side worded as a transfer from your account', () => {
    const txns = [
      makeTx({ id: 'chk', type: 'debit', amount: 812.4, sourceFile: 'checking.csv', date: new Date('2024-03-04'), description: 'APPLECARD GSBANK PAYMENT 1234' }),
      makeTx({ id: 'card', type: 'credit', amount: 812.4, sourceFile: 'apple.csv', date: new Date('2024-03-05'), description: 'ACH DEPOSIT INTERNET TRANSFER FROM ACCOUNT ENDING IN 1234' }),
    ]
    expect([...detectTransfers(txns)].sort()).toEqual(['card', 'chk'])
  })

  it('does not let any transfer in take an unpaired card payment', () => {
    const txns = [
      makeTx({ id: 'chk', type: 'debit', amount: 500, sourceFile: 'checking.csv', date: new Date('2024-03-04'), description: 'CHASE CREDIT CRD AUTOPAY' }),
      makeTx({ id: 'sav', type: 'credit', amount: 500, sourceFile: 'savings.csv', date: new Date('2024-03-06'), description: 'TRANSFER FROM BROKERAGE' }),
    ]
    expect(detectTransfers(txns).has('chk')).toBe(false)
  })

  it.each([
    ['Online Banking payment to CRD 1234 Confirmation# 1234567890', 'PAYMENT - THANK YOU'],
    ['TD BANK CARD PAYMENT', 'PAYMENT RECEIVED - THANK YOU'],
    ['PNC CARD PAYMENT 1234', 'ONLINE PAYMENT THANK YOU'],
  ])('pairs the bank-side card payment %j with the card line %j', (out, into) => {
    const txns = [
      makeTx({ id: 'chk', type: 'debit', amount: 500, sourceFile: 'checking.csv', date: new Date('2024-03-04'), description: out }),
      makeTx({ id: 'card', type: 'credit', amount: 500, sourceFile: 'card.csv', date: new Date('2024-03-05'), description: into }),
    ]
    expect([...detectTransfers(txns)].sort()).toEqual(['card', 'chk'])
  })

  it('pairs a real transfer before a same-amount card payment can take its deposit', () => {
    const txns = [
      makeTx({ id: 'pay', type: 'debit', amount: 300, sourceFile: 'checking.csv', date: new Date('2024-03-04'), description: 'APPLECARD GSBANK PAYMENT' }),
      makeTx({ id: 'out', type: 'debit', amount: 300, sourceFile: 'checking.csv', date: new Date('2024-03-04'), description: 'ONLINE TRANSFER TO SAVINGS' }),
      makeTx({ id: 'in', type: 'credit', amount: 300, sourceFile: 'savings.csv', date: new Date('2024-03-05'), description: 'TRANSFER FROM CHECKING' }),
    ]
    expect(detectTransfers(txns).has('pay')).toBe(false)
  })

  it('reads Discover\'s DIRECTPAY line as the card side of a payment', () => {
    const txns = [
      makeTx({ id: 'chk', type: 'debit', amount: 455, sourceFile: 'checking.csv', date: new Date('2024-03-04'), description: 'DISCOVER E-PAYMENT 7788' }),
      makeTx({ id: 'card', type: 'credit', amount: 455, sourceFile: 'discover.csv', date: new Date('2024-03-05'), description: 'DIRECTPAY FULL BALANCE' }),
    ]
    expect([...detectTransfers(txns)].sort()).toEqual(['card', 'chk'])
  })

  it('reads a name that is also an account word, or a number after a name, as a person', () => {
    for (const description of ['WEB TFR TO IRA COHEN', 'WEB TFR TO A LEE ...1234']) {
      const txns = [
        makeTx({ id: 'rent', type: 'debit', amount: 1200, sourceFile: 'checking.csv', date: new Date('2024-04-02'), description }),
        makeTx({ id: 'dep', type: 'credit', amount: 1200, sourceFile: 'savings.csv', date: new Date('2024-04-04'), description: 'DEPOSIT' }),
      ]
      expect(detectTransfers(txns).size).toBe(0)
    }
    const own = [
      makeTx({ id: 'out', type: 'debit', amount: 1200, sourceFile: 'checking.csv', date: new Date('2024-04-02'), description: 'ONLINE TFR TO XXXXXX1234' }),
      makeTx({ id: 'dep', type: 'credit', amount: 1200, sourceFile: 'savings.csv', date: new Date('2024-04-04'), description: 'DEPOSIT' }),
    ]
    expect(detectTransfers(own).has('dep')).toBe(true)
  })

  it('hides a loosely worded thank-you credit only when it pairs with a card payment', () => {
    const alone = [makeTx({ id: 'in', type: 'credit', amount: 2400, description: 'INVOICE 1042 PAYMENT - THANK YOU' })]
    expect(detectTransfers(alone).size).toBe(0)
    const paired = [
      makeTx({ id: 'chk', type: 'debit', amount: 2400, sourceFile: 'checking.csv', date: new Date('2024-04-02'), description: 'CHASE CREDIT CRD AUTOPAY' }),
      makeTx({ id: 'card', type: 'credit', amount: 2400, sourceFile: 'card.csv', date: new Date('2024-04-03'), description: 'AUTOPAY 4421 PAYMENT - THANK YOU' }),
    ]
    expect([...detectTransfers(paired)].sort()).toEqual(['card', 'chk'])
    expect(detectTransfers([makeTx({ id: 'c', type: 'credit', description: 'CHASE PAYMENT THANK YOU' })]).has('c')).toBe(true)
  })

  it.each(['PAYMENT THANK YOU REF IB12AB', 'CHASE CARD PAYMENT THANK YOU', 'E-PAYMENT - THANK YOU'])(
    'flags the card line %j on its own, as a credit',
    (description) => {
      expect(detectTransfers([makeTx({ id: 'c', type: 'credit', description })]).has('c')).toBe(true)
    },
  )

  it.each(['ONLINE TFR TO SAV9876', 'TFR TO SHARE 01', 'ONLINE TRANSFER TO CHK1234'])(
    'reads %j as a transfer to your own account',
    (description) => {
      const txns = [
        makeTx({ id: 'out', type: 'debit', amount: 500, sourceFile: 'checking.csv', date: new Date('2024-04-02'), description }),
        makeTx({ id: 'dep', type: 'credit', amount: 500, sourceFile: 'savings.csv', date: new Date('2024-04-03'), description: 'E-DEPOSIT' }),
      ]
      expect(detectTransfers(txns).has('dep')).toBe(true)
    },
  )

  it('does not pair a returned Apple Card payment', () => {
    const txns = [
      makeTx({ id: 'chk', type: 'debit', amount: 300, sourceFile: 'checking.csv', date: new Date('2024-03-04'), description: 'APPLECARD GSBANK PAYMENT' }),
      makeTx({ id: 'card', type: 'credit', amount: 300, sourceFile: 'apple.csv', date: new Date('2024-03-05'), description: 'RETURNED ACH DEPOSIT INTERNET TRANSFER FROM ACCOUNT ENDING IN 1234' }),
    ]
    expect(detectTransfers(txns).has('chk')).toBe(false)
  })

  it.each([
    ['Withdrawal to 360 Performance Savings XXXXXXX1234', 'Deposit from 360 Checking XXXXXXX9876'],
    ['WITHDRAWAL TO SAVINGS 1234', 'DEPOSIT FROM CHECKING 9876'],
    ['TRANSFER 4321 TO 9876', 'TRANSFER FROM 4321 ON 01/10'],
  ])('pairs %j with %j: both name the user\'s own accounts', (out, into) => {
    const txns = [
      makeTx({ id: 'out', type: 'debit', amount: 500, sourceFile: 'checking.csv', date: new Date('2024-01-10'), description: out }),
      makeTx({ id: 'in', type: 'credit', amount: 500, sourceFile: 'savings.csv', date: new Date('2024-01-10'), description: into }),
    ]
    expect([...detectTransfers(txns)].sort()).toEqual(['in', 'out'])
  })

  it('does not pair a withdrawal and a deposit that name no account', () => {
    const txns = [
      makeTx({ id: 'out', type: 'debit', amount: 500, sourceFile: 'checking.csv', date: new Date('2024-01-10'), description: 'WITHDRAWAL TO A LEE' }),
      makeTx({ id: 'in', type: 'credit', amount: 500, sourceFile: 'savings.csv', date: new Date('2024-01-10'), description: 'DEPOSIT FROM CHECKING 9876' }),
    ]
    expect(detectTransfers(txns).size).toBe(0)
  })

  it('does not pair loose thank-you income with a bank payment that may be a loan', () => {
    const txns = [
      makeTx({ id: 'loan', type: 'debit', amount: 350, sourceFile: 'checking.csv', date: new Date('2024-04-02'), description: 'CAPITAL ONE ONLINE PMT' }),
      makeTx({ id: 'in', type: 'credit', amount: 350, sourceFile: 'joint.csv', date: new Date('2024-04-03'), description: 'INVOICE 1042 PAYMENT - THANK YOU' }),
    ]
    expect(detectTransfers(txns).size).toBe(0)
  })

  it('does not pair a returned transfer as the user moving money', () => {
    const txns = [
      makeTx({ id: 'out', type: 'debit', amount: 300, sourceFile: 'checking.csv', date: new Date('2024-03-04'), description: 'ONLINE TRANSFER TO SAV' }),
      makeTx({ id: 'back', type: 'credit', amount: 300, sourceFile: 'apple.csv', date: new Date('2024-03-05'), description: 'RETURNED ACH DEPOSIT INTERNET TRANSFER FROM ACCOUNT ENDING IN 1234' }),
      makeTx({ id: 'dep', type: 'credit', amount: 300, sourceFile: 'other.csv', date: new Date('2024-03-08'), description: 'DEPOSIT' }),
    ]
    // The transfer out pairs with the plain deposit, not with the returned line.
    const ids = detectTransfers(txns)
    expect(ids.has('dep')).toBe(true)
  })

  it.each(['TFR FROM CHK TO A LEE', 'WEB TFR FROM CHECKING TO JANE ROE', 'TRNSFR TO NORTHWIND BANK LOAN', 'TFR TO ACCT OF JANE ROE'])(
    'reads %j as paying someone else, not moving your own money',
    (description) => {
      const txns = [
        makeTx({ id: 'out', type: 'debit', amount: 500, sourceFile: 'checking.csv', date: new Date('2024-04-02'), description }),
        makeTx({ id: 'dep', type: 'credit', amount: 500, sourceFile: 'savings.csv', date: new Date('2024-04-03'), description: 'DEPOSIT' }),
      ]
      expect(detectTransfers(txns).has('dep')).toBe(false)
    },
  )

  it('does not read a reversed or returned deposit as a plain deposit', () => {
    for (const description of ['DEPOSIT REVERSAL', 'DEPOSIT RETURNED']) {
      const txns = [
        makeTx({ id: 'out', type: 'debit', amount: 500, sourceFile: 'checking.csv', date: new Date('2024-04-02'), description: 'TFR TO CHK' }),
        makeTx({ id: 'dep', type: 'credit', amount: 500, sourceFile: 'savings.csv', date: new Date('2024-04-03'), description }),
      ]
      expect(detectTransfers(txns).has('dep')).toBe(false)
    }
  })

  it('reads "ONLINE PAYMENT RECEIVED" as the card side of a payment', () => {
    const txns = [
      makeTx({ id: 'chk', type: 'debit', amount: 640, sourceFile: 'checking.csv', date: new Date('2024-01-02'), description: 'AMEX EPAYMENT' }),
      makeTx({ id: 'card', type: 'credit', amount: 640, sourceFile: 'amex.csv', date: new Date('2024-01-02'), description: 'ONLINE PAYMENT RECEIVED' }),
    ]
    expect([...detectTransfers(txns)].sort()).toEqual(['card', 'chk'])
  })

  it('does not pair two transfers that each name a person', () => {
    const txns = [
      makeTx({ id: 'rent', type: 'debit', amount: 1200, sourceFile: 'checking.csv', date: new Date('2024-04-02'), description: 'WEB TFR TO A LEE' }),
      makeTx({ id: 'partner', type: 'credit', amount: 1200, sourceFile: 'joint.csv', date: new Date('2024-04-03'), description: 'TFR FROM PARTNER' }),
    ]
    expect(detectTransfers(txns).size).toBe(0)
  })

  it('does not read client income worded "ONLINE PAYMENT ..." as the card side of a payment', () => {
    const txns = [
      makeTx({ id: 'chk', type: 'debit', amount: 412.5, sourceFile: 'checking.csv', date: new Date('2024-04-02'), description: 'CHASE CREDIT CRD AUTOPAY' }),
      makeTx({ id: 'in', type: 'credit', amount: 412.5, sourceFile: 'joint.csv', date: new Date('2024-04-04'), description: 'ONLINE PAYMENT NORTHWIND CLIENT' }),
    ]
    expect(detectTransfers(txns).size).toBe(0)
  })

  it('does not hide a reversed card payment as a transfer', () => {
    for (const description of ['CREDIT CARD PAYMENT REVERSAL', 'RETURNED CREDIT CARD PAYMENT', 'PAYMENT THANK YOU - RETURNED']) {
      expect(detectTransfers([makeTx({ id: 'back', type: 'credit', description })]).has('back')).toBe(false)
    }
  })

  it('does not read a debit-card purchase at a bank-named merchant as a card payment', () => {
    const txns = [
      makeTx({ id: 'cafe', type: 'debit', amount: 25, sourceFile: 'checking.csv', date: new Date('2024-04-02'), description: 'DEBIT CARD PURCHASE CAPITAL ONE CAFE' }),
      makeTx({ id: 'card', type: 'credit', amount: 25, sourceFile: 'card.csv', date: new Date('2024-04-03'), description: 'PAYMENT THANK YOU' }),
    ]
    expect(detectTransfers(txns).has('cafe')).toBe(false)
  })

  it('pairs a bank card payment with the card\'s terse line only when both name the bank', () => {
    const pair = (out: string, into: string) =>
      detectTransfers([
        makeTx({ id: 'chk', type: 'debit', amount: 410.5, sourceFile: 'checking.csv', date: new Date('2024-04-02'), description: out }),
        makeTx({ id: 'card', type: 'credit', amount: 410.5, sourceFile: 'card.csv', date: new Date('2024-04-03'), description: into }),
      ]).has('chk')
    expect(pair('CAPITAL ONE MOBILE PMT', 'CAPITAL ONE MOBILE PYMT')).toBe(true)
    expect(pair('CAPITAL ONE MOBILE PMT', 'NORTHWIND ONLINE PAYMENT')).toBe(false)
  })

  it('does not flag income worded "PAYMENT FROM ... THANK YOU" as a card payment', () => {
    const txns = [makeTx({ id: 'in', type: 'credit', amount: 2000, description: 'PAYMENT FROM ACME CORP - THANK YOU' })]
    expect(detectTransfers(txns).size).toBe(0)
  })

  it('does not flag a bank-account credit worded "ONLINE PAYMENT" on its own', () => {
    const txns = [makeTx({ id: 'in', type: 'credit', amount: 75, description: 'ONLINE PAYMENT NORTHWIND CLIENT' })]
    expect(detectTransfers(txns).size).toBe(0)
  })

  it('does not let a closer transfer take the card payment\'s partner', () => {
    const txns = [
      makeTx({ id: 'card', type: 'credit', amount: 300, sourceFile: 'card.csv', date: new Date('2024-03-05'), description: 'PAYMENT THANK YOU' }),
      makeTx({ id: 'toSav', type: 'debit', amount: 300, sourceFile: 'checking.csv', date: new Date('2024-03-05'), description: 'EXT TRNSFR TO SAV' }),
      makeTx({ id: 'autopay', type: 'debit', amount: 300, sourceFile: 'checking.csv', date: new Date('2024-03-03'), description: 'NORTHWIND CRD AUTOPAY' }),
      makeTx({ id: 'fromChk', type: 'credit', amount: 300, sourceFile: 'savings.csv', date: new Date('2024-03-06'), description: 'DEPOSIT' }),
    ]
    expect([...detectTransfers(txns)].sort()).toEqual(['autopay', 'card', 'fromChk', 'toSav'])
  })

  it('does not pair a card payment with a peer payment received', () => {
    const txns = [
      makeTx({ id: 'citi', type: 'debit', amount: 200, sourceFile: 'checking.csv', date: new Date('2024-04-02'), description: 'CITI AUTOPAY PAYMENT' }),
      makeTx({ id: 'friend', type: 'credit', amount: 200, sourceFile: 'joint.csv', date: new Date('2024-04-03'), description: 'ZELLE PAYMENT FROM SAM' }),
    ]
    expect(detectTransfers(txns).has('citi')).toBe(false)
  })

})

describe('detectTransfers — cross-file pairing', () => {
  it('requires the exact amount, so a payment cannot cancel a similar-sized row', () => {
    const txns = [
      makeTx({ id: 'out', type: 'debit', amount: 2300, sourceFile: 'checking.csv', date: new Date('2024-01-15'), description: 'EXT TRNSFR' }),
      makeTx({ id: 'near', type: 'credit', amount: 2310, sourceFile: 'other.csv', date: new Date('2024-01-15'), description: 'DEPOSIT' }),
    ]
    const ids = detectTransfers(txns)
    expect(ids.has('out')).toBe(false)
    expect(ids.has('near')).toBe(false)
  })

  it.each(['ACME CORP DIRECT DEPOSIT', 'ACH DEP ACME CORP PAYROLL', 'ACME CORP PAYCHECK ACH'])(
    'never pairs a paycheck (%j), even at the exact amount',
    (description) => {
      const txns = [
        makeTx({ id: 'out', type: 'debit', amount: 2300, sourceFile: 'checking.csv', date: new Date('2024-01-15'), description: 'EXT TRNSFR ACH' }),
        makeTx({ id: 'salary', type: 'credit', amount: 2300, sourceFile: 'joint.csv', date: new Date('2024-01-16'), description }),
      ]
      expect(detectTransfers(txns).has('salary')).toBe(false)
    },
  )

  it('pairs one-to-one, closest date first', () => {
    const txns = [
      makeTx({ id: 'out', type: 'debit', amount: 500, sourceFile: 'checking.csv', date: new Date('2024-01-10'), description: 'EXT TRNSFR' }),
      makeTx({ id: 'far', type: 'credit', amount: 500, sourceFile: 'savings.csv', date: new Date('2024-01-12'), description: 'DEPOSIT' }),
      makeTx({ id: 'near', type: 'credit', amount: 500, sourceFile: 'brokerage.csv', date: new Date('2024-01-11'), description: 'DEPOSIT' }),
    ]
    const ids = detectTransfers(txns)
    expect([...ids].sort()).toEqual(['near', 'out'])
  })

  it('leaves no transfer unpaired when a choice of partners allows a full pairing', () => {
    const txns = [
      makeTx({ id: 'a', type: 'debit', amount: 500, sourceFile: 'checking.csv', date: new Date(2024, 0, 10), description: 'EXT TRNSFR' }),
      makeTx({ id: 'b', type: 'debit', amount: 500, sourceFile: 'joint.csv', date: new Date(2024, 0, 12), description: 'EXT TRNSFR' }),
      makeTx({ id: 'x', type: 'credit', amount: 500, sourceFile: 'savings.csv', date: new Date(2024, 0, 11), description: 'DEPOSIT' }),
      makeTx({ id: 'y', type: 'credit', amount: 500, sourceFile: 'brokerage.csv', date: new Date(2024, 0, 4), description: 'DEPOSIT' }),
    ]
    expect([...detectTransfers(txns)].sort()).toEqual(['a', 'b', 'x', 'y'])
  })

  it('does not pair a bill and income just because both say ACH', () => {
    const txns = [
      makeTx({ id: 'ins', type: 'debit', amount: 500, sourceFile: 'checking.csv', date: new Date('2024-02-01'), description: 'ACH DEBIT PROGRESSIVE INS' }),
      makeTx({ id: 'refund', type: 'credit', amount: 500, sourceFile: 'joint.csv', date: new Date('2024-02-03'), description: 'ACH CREDIT IRS TREAS 310 TAX REF' }),
    ]
    expect(detectTransfers(txns).size).toBe(0)
  })

  it('pairs a plain withdrawal with a transfer-worded credit at another bank', () => {
    const txns = [
      makeTx({ id: 'out', type: 'debit', amount: 500, sourceFile: 'joint.csv', date: new Date('2024-02-01'), description: 'ONLINE WITHDRAWAL NORTHWIND CU' }),
      makeTx({ id: 'in', type: 'credit', amount: 500, sourceFile: 'personal.csv', date: new Date('2024-02-03'), description: 'TRANSFER FROM NORTHWIND CU' }),
    ]
    expect([...detectTransfers(txns)].sort()).toEqual(['in', 'out'])
  })

  it('does not let a transfer out absorb a check, cash or bonus deposit', () => {
    for (const description of ['MOBILE DEPOSIT CHECK 1042', 'CASH DEPOSIT', 'REWARDS BONUS DEPOSIT', 'ACH DEPOSIT ACME CONSULTING']) {
      const txns = [
        makeTx({ id: 'out', type: 'debit', amount: 500, sourceFile: 'checking.csv', date: new Date('2024-02-01'), description: 'EXT TRNSFR TO BROKERAGE' }),
        makeTx({ id: 'in', type: 'credit', amount: 500, sourceFile: 'savings.csv', date: new Date('2024-02-04'), description }),
      ]
      expect(detectTransfers(txns).has('in')).toBe(false)
    }
  })

  it('does not pair peer payments to and from different people who share a surname', () => {
    const pair = (out: string, into: string) =>
      detectTransfers([
        makeTx({ id: 'out', type: 'debit', amount: 100, sourceFile: 'checking.csv', date: new Date('2024-02-01'), description: out }),
        makeTx({ id: 'in', type: 'credit', amount: 100, sourceFile: 'savings.csv', date: new Date('2024-02-02'), description: into }),
      ])
    // A peer payment received is a transfer on its own; the one sent must stay spending.
    expect(pair('SQUARE CASH TO JOHN SMITH', 'SQUARE CASH FROM JANE SMITH').has('out')).toBe(false)
    expect([...pair('SQUARE CASH TO ALEX DOE', 'SQUARE CASH FROM ALEX DOE')].sort()).toEqual(['in', 'out'])
  })

  it('pairs a peer payment sent only with one received from the same person on the same service', () => {
    const paired = (out: string, into: string) =>
      detectTransfers([
        makeTx({ id: 'out', type: 'debit', amount: 60, sourceFile: 'joint.csv', date: new Date('2024-02-01'), description: out }),
        makeTx({ id: 'in', type: 'credit', amount: 60, sourceFile: 'personal.csv', date: new Date('2024-02-02'), description: into }),
      ]).has('out')
    expect(paired('Zelle payment to Alex Doe JPM99AB12', 'Zelle payment from ALEX DOE BAC7Q2Z')).toBe(true)
    expect(paired('SQUARE CASH TO ALEX DOE', 'SQUARE CASH FROM ALEX DOE')).toBe(true)
    expect(paired('ZELLE TO JANE SITTER', 'ZELLE FROM ROOMMATE')).toBe(false)
    expect(paired('Zelle payment to Sitter JPM99A1', 'Zelle payment from Roommate JPM99B2')).toBe(false)
    expect(paired('ZELLE TO ALEX DOE', 'VENMO FROM ALEX DOE')).toBe(false)
  })

  it('does not let a peer payment take a transfer-worded credit', () => {
    const txns = [
      makeTx({ id: 'zelle', type: 'debit', amount: 1200, sourceFile: 'checking.csv', date: new Date('2024-02-01'), description: 'ZELLE TO LANDLORD' }),
      makeTx({ id: 'tfr', type: 'credit', amount: 1200, sourceFile: 'joint.csv', date: new Date('2024-02-02'), description: 'TFR FROM PARTNER' }),
    ]
    expect(detectTransfers(txns).has('tfr')).toBe(false)
  })

  it('does not let a one-sided transfer absorb an ACH bill or ACH income', () => {
    const income = [
      makeTx({ id: 'out', type: 'debit', amount: 500, sourceFile: 'checking.csv', date: new Date('2024-02-01'), description: 'EXT TRNSFR TO BROKERAGE' }),
      makeTx({ id: 'in', type: 'credit', amount: 500, sourceFile: 'joint.csv', date: new Date('2024-02-03'), description: 'UPWORK ESCROW ACH' }),
    ]
    expect(detectTransfers(income).has('in')).toBe(false)
    const rent = [
      makeTx({ id: 'rent', type: 'debit', amount: 1200, sourceFile: 'checking.csv', date: new Date('2024-02-01'), description: 'ACH DEBIT GREENVIEW APTS' }),
      makeTx({ id: 'in', type: 'credit', amount: 1200, sourceFile: 'joint.csv', date: new Date('2024-02-02'), description: 'TFR FROM PARTNER' }),
    ]
    expect(detectTransfers(rent).has('rent')).toBe(false)
  })

  it('gives a contested partner to the closer of two debits', () => {
    const txns = [
      makeTx({ id: 'far', type: 'debit', amount: 500, sourceFile: 'checking.csv', date: new Date(2024, 0, 5), description: 'EXT TRNSFR' }),
      makeTx({ id: 'near', type: 'debit', amount: 500, sourceFile: 'joint.csv', date: new Date(2024, 0, 10), description: 'EXT TRNSFR' }),
      makeTx({ id: 'in', type: 'credit', amount: 500, sourceFile: 'savings.csv', date: new Date(2024, 0, 11), description: 'DEPOSIT' }),
    ]
    expect([...detectTransfers(txns)].sort()).toEqual(['in', 'near'])
  })

  it('pairs every weekly transfer when one posts late into the next week\'s window', () => {
    const txns = [
      makeTx({ id: 'd1', type: 'debit', amount: 500, sourceFile: 'checking.csv', date: new Date(2024, 0, 1), description: 'EXT TRNSFR TO SAV' }),
      makeTx({ id: 'c1', type: 'credit', amount: 500, sourceFile: 'savings.csv', date: new Date(2024, 0, 6), description: 'DEPOSIT' }),
      makeTx({ id: 'd2', type: 'debit', amount: 500, sourceFile: 'checking.csv', date: new Date(2024, 0, 7), description: 'EXT TRNSFR TO SAV' }),
      makeTx({ id: 'c2', type: 'credit', amount: 500, sourceFile: 'savings.csv', date: new Date(2024, 0, 9), description: 'DEPOSIT' }),
    ]
    expect([...detectTransfers(txns)].sort()).toEqual(['c1', 'c2', 'd1', 'd2'])
  })

  it('does not let a card-side payment take a transfer\'s real deposit', () => {
    const txns = [
      makeTx({ id: 'card', type: 'credit', amount: 300, sourceFile: 'card.csv', date: new Date('2024-03-05'), description: 'PAYMENT THANK YOU' }),
      makeTx({ id: 'toSav', type: 'debit', amount: 300, sourceFile: 'checking.csv', date: new Date('2024-03-05'), description: 'EXT TRNSFR TO SAV' }),
      makeTx({ id: 'dep', type: 'credit', amount: 300, sourceFile: 'savings.csv', date: new Date('2024-03-06'), description: 'DEPOSIT' }),
    ]
    expect([...detectTransfers(txns)].sort()).toEqual(['card', 'dep', 'toSav'])
  })

  it('does not pair rows that share an amount when neither reads like a transfer', () => {
    const txns = [
      makeTx({ id: 'shop', type: 'debit', amount: 42.17, sourceFile: 'checking.csv', date: new Date('2024-02-01'), description: 'GROCERY OUTLET 112' }),
      makeTx({ id: 'refund', type: 'credit', amount: 42.17, sourceFile: 'card.csv', date: new Date('2024-02-02'), description: 'GADGET NOOK RETURN' }),
    ]
    expect(detectTransfers(txns).size).toBe(0)
  })

  it('does not let a transfer-in claim a same-amount purchase or bill', () => {
    const txns = [
      makeTx({ id: 'in', type: 'credit', amount: 200, sourceFile: 'savings.csv', date: new Date('2024-04-02'), description: 'ONLINE TRANSFER FROM CHK' }),
      makeTx({ id: 'buy', type: 'debit', amount: 200, sourceFile: 'card.csv', date: new Date('2024-04-02'), description: 'DEBIT CARD PURCHASE BEST BUY' }),
      makeTx({ id: 'bill', type: 'debit', amount: 200, sourceFile: 'card.csv', date: new Date('2024-04-02'), description: 'PAYMENT TO DENTIST' }),
      makeTx({ id: 'out', type: 'debit', amount: 200, sourceFile: 'checking.csv', date: new Date('2024-04-05'), description: 'EXT TRNSFR TO SAV' }),
    ]
    expect([...detectTransfers(txns)].sort()).toEqual(['in', 'out'])
  })

  it('does not pair an ATM withdrawal with a check deposit', () => {
    const txns = [
      makeTx({ id: 'atm', type: 'debit', amount: 200, sourceFile: 'checking.csv', date: new Date('2024-05-01'), description: 'ATM WITHDRAWAL 0042' }),
      makeTx({ id: 'check', type: 'credit', amount: 200, sourceFile: 'savings.csv', date: new Date('2024-05-06'), description: 'MOBILE DEPOSIT' }),
    ]
    expect(detectTransfers(txns).size).toBe(0)
  })

  it('does not pair a bill payment with an unrelated reimbursement', () => {
    const txns = [
      makeTx({ id: 'bill', type: 'debit', amount: 200, sourceFile: 'card.csv', date: new Date('2024-04-01'), description: 'PAYMENT TO DENTIST' }),
      makeTx({ id: 'reimb', type: 'credit', amount: 200, sourceFile: 'checking.csv', date: new Date('2024-04-04'), description: 'DELTA DENTAL REIMB' }),
    ]
    expect(detectTransfers(txns).size).toBe(0)
  })

  it("does not let a friend's peer payment claim a same-amount bill", () => {
    const txns = [
      makeTx({ id: 'friend', type: 'credit', amount: 50, sourceFile: 'checking.csv', date: new Date('2024-03-01'), description: 'ZELLE FROM SAM' }),
      makeTx({ id: 'phone', type: 'debit', amount: 50, sourceFile: 'card.csv', date: new Date('2024-03-03'), description: 'VERIZON AUTOPAY' }),
    ]
    expect(detectTransfers(txns).has('phone')).toBe(false)
  })

  it('counts calendar days, so a week that spans a clock change still pairs', () => {
    // Local midnights a week apart across the US autumn change are 7 days and 1 hour apart.
    const txns = [
      makeTx({ id: 'out', type: 'debit', amount: 750, sourceFile: 'joint.csv', date: new Date('2024-11-01T00:00:00-07:00'), description: 'EXT TRNSFR' }),
      makeTx({ id: 'in', type: 'credit', amount: 750, sourceFile: 'personal.csv', date: new Date('2024-11-08T00:00:00-08:00'), description: 'DEPOSIT' }),
    ]
    expect(detectTransfers(txns).has('in')).toBe(true)
  })

  it('counts calendar days, not hours, when dates carry a time of day', () => {
    const txns = [
      makeTx({ id: 'out', type: 'debit', amount: 750, sourceFile: 'joint.csv', date: new Date(2024, 4, 1, 20), description: 'EXT TRNSFR' }),
      makeTx({ id: 'in', type: 'credit', amount: 750, sourceFile: 'personal.csv', date: new Date(2024, 4, 9, 7), description: 'DEPOSIT' }),
    ]
    expect(detectTransfers(txns).has('in')).toBe(false)
  })

  it('pairs up to seven days apart and no further', () => {
    const debit = makeTx({ id: 'out', type: 'debit', amount: 750, sourceFile: 'joint.csv', date: new Date(2024, 4, 1), description: 'EXT TRNSFR' })
    const within = makeTx({ id: 'in', type: 'credit', amount: 750, sourceFile: 'personal.csv', date: new Date(2024, 4, 8), description: 'DEPOSIT' })
    const beyond = { ...within, date: new Date(2024, 4, 9) }
    expect(detectTransfers([debit, within]).has('in')).toBe(true)
    expect(detectTransfers([debit, beyond]).has('in')).toBe(false)
  })
})

describe('detectTransfers — peer payments', () => {
  it('treats a peer payment received as a transfer, and one sent as spending', () => {
    const txns = [
      makeTx({ id: 'in', type: 'credit', description: 'ZELLE FROM SAM' }),
      makeTx({ id: 'out', type: 'debit', description: 'ZELLE*JANE SITTER' }),
    ]
    const ids = detectTransfers(txns)
    expect(ids.has('in')).toBe(true)
    expect(ids.has('out')).toBe(false)
  })

  it('treats a peer payment sent as spending even when worded as a transfer', () => {
    const txns = [
      makeTx({ id: 'zelle', type: 'debit', description: 'ZELLE TRANSFER TO JANE SITTER' }),
      makeTx({ id: 'venmo', type: 'debit', description: 'VENMO XFER 1024' }),
    ]
    expect(detectTransfers(txns).size).toBe(0)
  })

  it('pairs a peer transfer to yourself only on the full name, which may be short', () => {
    const paired = (out: string, into: string) =>
      detectTransfers([
        makeTx({ id: 'out', type: 'debit', amount: 2000, sourceFile: 'checking.csv', date: new Date('2024-02-01'), description: out }),
        makeTx({ id: 'in', type: 'credit', amount: 2000, sourceFile: 'savings.csv', date: new Date('2024-02-01'), description: into }),
      ]).has('out')
    // A first name alone could be anyone: the full name must be on both sides.
    expect(paired('Zelle payment to Alex JPM99', 'ZELLE FROM ALEX DOE')).toBe(false)
    expect(paired('ZELLE TO JOHN LI', 'ZELLE FROM JOHN LI')).toBe(true)
  })

  it('pairs a payment to a peer app\'s credit card with the card statement', () => {
    const txns = [
      makeTx({ id: 'chk', type: 'debit', amount: 1200, sourceFile: 'checking.csv', date: new Date('2024-02-01'), description: 'VENMO CREDIT CARD PMT' }),
      makeTx({ id: 'card', type: 'credit', amount: 1200, sourceFile: 'venmo-card.csv', date: new Date('2024-02-02'), description: 'PAYMENT THANK YOU' }),
    ]
    expect([...detectTransfers(txns)].sort()).toEqual(['card', 'chk'])
  })

  it('reads the counterparty only after TO or FROM, not from bank fields or a shared memo', () => {
    const paired = (out: string, into: string) =>
      detectTransfers([
        makeTx({ id: 'out', type: 'debit', amount: 50, sourceFile: 'checking.csv', date: new Date('2024-02-01'), description: out }),
        makeTx({ id: 'in', type: 'credit', amount: 50, sourceFile: 'savings.csv', date: new Date('2024-02-03'), description: into }),
      ]).has('out')
    expect(paired('SQUARE CASH DES:PAYMENT ID:X1 INDN:ALEX DOE', 'SQUARE CASH DES:CASHOUT ID:Y2 INDN:ALEX DOE')).toBe(false)
    expect(paired('ZELLE TO JOHN SMITH for "pizza night"', 'ZELLE FROM JANE DOE for "pizza night"')).toBe(false)
    expect(paired('ZELLE TO ALEX DOE for "rent share"', 'ZELLE FROM ALEX DOE')).toBe(true)
  })

  it('reads a name with an apostrophe whole, and one after "*" or ";"', () => {
    const paired = (out: string, into: string) =>
      detectTransfers([
        makeTx({ id: 'out', type: 'debit', amount: 100, sourceFile: 'checking.csv', date: new Date('2024-02-01'), description: out }),
        makeTx({ id: 'in', type: 'credit', amount: 100, sourceFile: 'savings.csv', date: new Date('2024-02-03'), description: into }),
      ]).has('out')
    expect(paired("ZELLE TO PAT O'BRIEN", 'ZELLE FROM PAT SMITH')).toBe(false)
    expect(paired('ZELLE TO ALEX', 'ZELLE FROM ALEX JONES')).toBe(false)
    expect(paired('Zelle Transfer Conf# abc; Jane Doe', 'Zelle payment from JANE DOE')).toBe(true)
    expect(paired('CASH APP*JANE DOE', 'CASH APP FROM JANE DOE')).toBe(true)
  })

  it('treats topping up your own peer-app balance as a transfer', () => {
    const txns = [
      makeTx({ id: 'venmo', type: 'debit', description: 'VENMO *ADDFUNDS' }),
      makeTx({ id: 'cash', type: 'debit', description: 'CASH APP*ADD CASH' }),
    ]
    expect([...detectTransfers(txns)].sort()).toEqual(['cash', 'venmo'])
  })

  it('pairs a peer transfer to yourself worded without TO or FROM', () => {
    const txns = [
      makeTx({ id: 'out', type: 'debit', amount: 2000, sourceFile: 'checking.csv', date: new Date('2024-02-01'), description: 'ZELLE PAYMENT ALEX DOE' }),
      makeTx({ id: 'in', type: 'credit', amount: 2000, sourceFile: 'savings.csv', date: new Date('2024-02-02'), description: 'ZELLE FROM ALEX DOE' }),
    ]
    expect([...detectTransfers(txns)].sort()).toEqual(['in', 'out'])
    const other = [
      makeTx({ id: 'out', type: 'debit', amount: 2000, sourceFile: 'checking.csv', date: new Date('2024-02-01'), description: 'ZELLE PAYMENT JOHN SMITH' }),
      makeTx({ id: 'in', type: 'credit', amount: 2000, sourceFile: 'savings.csv', date: new Date('2024-02-02'), description: 'ZELLE FROM JANE SMITH' }),
    ]
    expect(detectTransfers(other).has('out')).toBe(false)
  })

  it('pairs a transfer to yourself when your surname is also a state code', () => {
    const txns = [
      makeTx({ id: 'out', type: 'debit', amount: 2000, sourceFile: 'checking.csv', date: new Date('2024-02-01'), description: 'ZELLE TO WEI MA' }),
      makeTx({ id: 'in', type: 'credit', amount: 2000, sourceFile: 'savings.csv', date: new Date('2024-02-02'), description: 'ZELLE FROM WEI MA' }),
    ]
    expect([...detectTransfers(txns)].sort()).toEqual(['in', 'out'])
  })

  it('treats a peer payment to a payee named like an issuer as a peer payment', () => {
    const txns = [
      makeTx({ id: 'out', type: 'debit', amount: 300, sourceFile: 'checking.csv', date: new Date('2024-02-01'), description: 'Zelle payment to Citi Garcia JPM99' }),
      makeTx({ id: 'card', type: 'credit', amount: 300, sourceFile: 'card.csv', date: new Date('2024-02-02'), description: 'PAYMENT THANK YOU' }),
    ]
    expect(detectTransfers(txns).has('out')).toBe(false)
  })

  it('does not pair peer lines that name a place, not a person', () => {
    const pair = (out: string, into: string) =>
      detectTransfers([
        makeTx({ id: 'out', type: 'debit', amount: 75, sourceFile: 'a.csv', date: new Date('2024-02-01'), description: out }),
        makeTx({ id: 'in', type: 'credit', amount: 75, sourceFile: 'b.csv', date: new Date('2024-02-01'), description: into }),
      ]).has('out')
    expect(pair('VENMO PAYMENT NEW YORK NY', 'VENMO CASHOUT NEW YORK NY')).toBe(false)
    expect(pair('ZELLE TO ST JOHN US', 'ZELLE FROM JANE JOHN ST US')).toBe(false)
  })

  it('nets a returned peer payment with the payment it undoes, and leaves a lone return visible', () => {
    const txns = [
      makeTx({ id: 'out', type: 'debit', amount: 100, description: 'ZELLE TO JANE DOE' }),
      makeTx({ id: 'ret', type: 'credit', amount: 100, description: 'ZELLE PAYMENT RETURNED JANE DOE' }),
    ]
    expect(detectTransfers(txns)).toEqual(new Set(['out', 'ret']))
    expect(detectTransfers([txns[1]]).size).toBe(0)
  })

  it('reads card wording in a peer payment memo as the memo, not a card payment', () => {
    const txns = [
      makeTx({ id: 'o', type: 'debit', amount: 300, sourceFile: 'chk.csv', date: new Date('2024-02-01'), description: 'ZELLE TO JANE DOE FOR CARD PMT' }),
      makeTx({ id: 'c', type: 'credit', amount: 300, sourceFile: 'card.csv', date: new Date('2024-02-01'), description: 'PAYMENT THANK YOU' }),
    ]
    expect(detectTransfers(txns).has('o')).toBe(false)
  })

  it('reads refund and top-up words in a peer memo as the memo', () => {
    const txns = [
      makeTx({ id: 'back', type: 'credit', amount: 40, description: 'VENMO FROM JANE "refund for dinner"' }),
      makeTx({ id: 'sent', type: 'debit', amount: 25, description: 'ZELLE TO JANE DOE FOR PHONE TOP UP' }),
      makeTx({ id: 'ret', type: 'credit', amount: 100, description: 'ZELLE PAYMENT RETURNED JANE DOE' }),
    ]
    const flagged = detectTransfers(txns)
    expect(flagged.has('back')).toBe(true)
    expect(flagged.has('sent')).toBe(false)
    expect(flagged.has('ret')).toBe(false)
  })

  it('needs two name words of three or more letters, unless both sides match exactly', () => {
    const pair = (out: string, into: string) =>
      detectTransfers([
        makeTx({ id: 'out', type: 'debit', amount: 100, sourceFile: 'a.csv', date: new Date('2024-02-01'), description: out }),
        makeTx({ id: 'in', type: 'credit', amount: 100, sourceFile: 'b.csv', date: new Date('2024-02-01'), description: into }),
      ]).has('out')
    expect(pair('ZELLE TO DOE NY', 'ZELLE FROM JOHN DOE NY')).toBe(false)
    expect(pair('ZELLE TO WEI MA', 'ZELLE FROM WEI MA')).toBe(true)
  })

  it('hides a received peer payment taken back, as it hides the payment', () => {
    const txns = [
      makeTx({ id: 'got', type: 'credit', amount: 100, description: 'ZELLE FROM JANE DOE' }),
      makeTx({ id: 'back', type: 'debit', amount: 100, description: 'ZELLE REVERSAL FROM JANE DOE' }),
    ]
    expect([...detectTransfers(txns)].sort()).toEqual(['back', 'got'])
  })

  it("reads a bank's return word after the payee, but not a refund", () => {
    const txns = [
      makeTx({ id: 'ret', type: 'credit', amount: 100, description: 'ZELLE PAYMENT TO JANE DOE RETURNED' }),
      makeTx({ id: 'back', type: 'credit', amount: 30, description: 'ZELLE FROM JOHN DOE REFUND' }),
    ]
    const flagged = detectTransfers(txns)
    expect(flagged.has('ret')).toBe(false)
    expect(flagged.has('back')).toBe(true)
  })

  it('reads RETURN as a return, an apostrophe in a name as part of it, and a return fee as spending', () => {
    const txns = [
      makeTx({ id: 'return', type: 'credit', amount: 100, description: 'ZELLE PAYMENT RETURN JANE DOE' }),
      makeTx({ id: 'obrien', type: 'credit', amount: 60, description: "ZELLE PAYMENT TO PAT O'BRIEN RETURNED" }),
      makeTx({ id: 'fee', type: 'debit', amount: 15, description: 'ZELLE RETURNED PAYMENT FEE' }),
    ]
    expect(detectTransfers(txns).size).toBe(0)
  })

  it('pairs a card payment made from savings with the card line', () => {
    const txns = [
      makeTx({ id: 'pay', type: 'debit', amount: 500, sourceFile: 'savings.csv', date: new Date('2024-02-01'), description: 'ONLINE PAYMENT TO CHASE CARD FROM SAVINGS' }),
      makeTx({ id: 'card', type: 'credit', amount: 500, sourceFile: 'card.csv', date: new Date('2024-02-02'), description: 'PAYMENT THANK YOU' }),
    ]
    expect([...detectTransfers(txns)].sort()).toEqual(['card', 'pay'])
  })

  it('reads a return word after the payee only as the last word, and REFUND never', () => {
    const txns = [
      makeTx({ id: 'trip', type: 'debit', amount: 200, description: 'ZELLE TO JANE DOE RETURN TRIP' }),
      makeTx({ id: 'ref', type: 'credit', amount: 30, description: 'ZELLE REFUND FROM JOHN DOE' }),
      makeTx({ id: 'conf', type: 'credit', amount: 60, description: 'ZELLE PAYMENT TO JANE DOE RETURNED CONF 4X9Q2' }),
    ]
    const flagged = detectTransfers(txns)
    expect(flagged.has('trip')).toBe(false)
    expect(flagged.has('ref')).toBe(true)
    expect(flagged.has('conf')).toBe(false)
  })

  it('reads return words after a name as a memo, and a fee in the memo as the memo', () => {
    const txns = [
      makeTx({ id: 'cash', type: 'debit', amount: 200, description: 'CASH APP*JANE DOE RETURN TRIP' }),
      makeTx({ id: 'zelle', type: 'debit', amount: 210, description: 'ZELLE PAYMENT JANE DOE RETURN FLIGHT' }),
      makeTx({ id: 'late', type: 'credit', amount: 100, description: 'ZELLE PAYMENT RETURNED JANE DOE FOR LATE FEE' }),
    ]
    expect(detectTransfers(txns).size).toBe(0)
  })

  it('still pairs a transfer whose memo says RETURN', () => {
    const txns = [
      makeTx({ id: 'out', type: 'debit', amount: 900, sourceFile: 'checking.csv', date: new Date('2024-04-01'), description: 'TRANSFER TO SAVINGS TAX RETURN' }),
      makeTx({ id: 'in', type: 'credit', amount: 900, sourceFile: 'savings.csv', date: new Date('2024-04-01'), description: 'DEPOSIT' }),
    ]
    expect(detectTransfers(txns).has('in')).toBe(true)
  })

  it.each(['ZELLE PAYMENT TO JANE DOE RETURNED ON 01/10', 'ZELLE SEND RETURNED JANE DOE', 'P2P ZELLE RETURNED JANE DOE', 'ZELLE PMT RTN JANE DOE', 'WF ZELLE RETURNED TO JANE DOE'])(
    'reads %j as a returned payment, not money received',
    (description) => {
      expect(detectTransfers([makeTx({ id: 'r', type: 'credit', amount: 100, description })]).size).toBe(0)
    },
  )

  it.each(['ZELLE TO JOHN DOE FOR RENT RETURNED', 'ZELLE PAYMENT TO JANE DOE CANCELLED', 'ZELLE PAYMENT CANCELED JANE DOE'])(
    'reads %j as a returned payment',
    (description) => {
      expect(detectTransfers([makeTx({ id: 'r', type: 'credit', amount: 100, description })]).size).toBe(0)
    },
  )

  it.each(['SP *ZELLE RETURNED TO JANE DOE', 'CASH APP*RETURN JANE DOE'])('reads %j as a returned payment', (description) => {
    expect(detectTransfers([makeTx({ id: 'r', type: 'credit', amount: 100, description })]).size).toBe(0)
  })

  it('reads a memo ending in RETURN as a memo, in either direction', () => {
    const txns = [
      makeTx({ id: 'cpa', type: 'debit', amount: 400, description: 'ZELLE TO CPA JOHN DOE TAX RETURN' }),
      makeTx({ id: 'out', type: 'debit', amount: 50, description: 'ZELLE TO JANE DOE RETURN' }),
      makeTx({ id: 'in', type: 'credit', amount: 75, description: 'ZELLE FROM JOHN DOE TAX RETURN' }),
    ]
    expect([...detectTransfers(txns)]).toEqual(['in'])
  })

  it('reads a quoted memo, or CANCELLED after FOR, as a memo', () => {
    const txns = [
      makeTx({ id: 'sent', type: 'debit', amount: 60, description: 'VENMO TO JANE DOE "concert cancelled"' }),
      makeTx({ id: 'got', type: 'credit', amount: 45, description: 'ZELLE FROM JANE DOE "ticket cancelled"' }),
      makeTx({ id: 'got2', type: 'credit', amount: 30, description: 'ZELLE FROM JANE DOE FOR FLIGHT CANCELLED' }),
    ]
    expect([...detectTransfers(txns)].sort()).toEqual(['got', 'got2'])
  })

  it('reads a return word just before a memo as a return', () => {
    expect(detectTransfers([makeTx({ id: 'r', type: 'credit', amount: 100, description: 'ZELLE PAYMENT TO JANE DOE RETURNED FOR RENT' })]).size).toBe(0)
  })

  it.each([
    ['CASH APP*JANE DOE*4155551234', 'CASH APP FROM JANE DOE'],
    ['ZELLE TO JANE DOE/REF123', 'ZELLE FROM JANE DOE'],
    ['ZELLE SEND FROM CHK 1234 TO ALEX DOE', 'ZELLE FROM ALEX DOE'],
    ['ZELLE TRANSFER FROM SHARE 01 TO ALEX DOE', 'ZELLE FROM ALEX DOE'],
  ])('pairs %j with %j: the name stops at a reference, and an account named first is skipped', (out, into) => {
    const txns = [
      makeTx({ id: 'out', type: 'debit', amount: 250, description: out, sourceFile: 'checking.csv', date: new Date('2024-01-15') }),
      makeTx({ id: 'in', type: 'credit', amount: 250, description: into, sourceFile: 'savings.csv', date: new Date('2024-01-16') }),
    ]
    expect(detectTransfers(txns)).toEqual(new Set(['out', 'in']))
  })

  describe('assessment: peer returns net with the payment they undo, in one file', () => {
    const pair = (out: string, back: string, extra: Partial<Transaction> = {}) => [
      makeTx({ id: 'out', type: 'debit', amount: 125, description: out, sourceFile: 'chk.csv', date: new Date('2024-03-01') }),
      makeTx({ id: 'back', type: 'credit', amount: 125, description: back, sourceFile: 'chk.csv', date: new Date('2024-03-08'), ...extra }),
    ]
    it.each([
      ['Zelle payment to JANE DOE JPM99B1C2D3E4', 'Zelle payment to JANE DOE JPM99B1C2D3E4'],
      ['ZELLE TO JANE DOE FOR RENT', 'ZELLE PAYMENT RETURNED JANE DOE'],
      ['ZELLE TO JANE DOE', 'Zelle payment to JANE DOE expired'],
      ['ZELLE TO JANE DOE', 'ZELLE FUNDS RETURNED JANE DOE'],
      ['VENMO *JANE DOE', 'POS REFUND VENMO*JANE DOE'],
      ['CASH APP*JANE DOE*4155551234', 'CASH APP*JANE DOE*4155551234'],
    ])('nets %j with %j', (out, back) => {
      expect(detectTransfers(pair(out, back))).toEqual(new Set(['out', 'back']))
    })
    it('does not net across files, amounts, people or more than 30 days', () => {
      const ach = 'VENMO PAYMENT 1023456789 WEB ID: 3264681992'
      expect(detectTransfers(pair(ach, ach)).has('out')).toBe(true)
      expect(detectTransfers(pair(ach, ach, { sourceFile: 'sav.csv' })).has('out')).toBe(false)
      // A line that names nobody could be anyone's payment.
      expect(detectTransfers(pair('ZELLE PAYMENT', 'ZELLE PAYMENT')).has('out')).toBe(false)
      expect(detectTransfers(pair('ZELLE TO JANE DOE', 'ZELLE TO JANE DOE', { amount: 126 })).has('out')).toBe(false)
      expect(detectTransfers(pair('ZELLE TO JANE DOE', 'ZELLE FROM JOHN ROE')).has('out')).toBe(false)
      expect(detectTransfers(pair('ZELLE TO JANE DOE', 'ZELLE TO JANE DOE', { date: new Date('2024-04-15') })).has('out')).toBe(false)
    })
  })

  describe('assessment, second pass: netting', () => {
    const row = (id: string, type: 'debit' | 'credit', day: number, description: string, extra: Partial<Transaction> = {}) =>
      makeTx({ id, type, amount: 100, description, sourceFile: 'chk.csv', date: new Date(2024, 2, day), ...extra })
    it('nets a worded return with the payment it undoes, not a receipt in between', () => {
      const txns = [
        row('in', 'credit', 1, 'ZELLE FROM JANE DOE'),
        row('out', 'debit', 3, 'ZELLE TO JANE DOE'),
        row('back', 'credit', 4, 'ZELLE PAYMENT TO JANE DOE RETURNED'),
      ]
      const flagged = detectTransfers(txns)
      expect(flagged.has('out')).toBe(true)
      expect(flagged.has('back')).toBe(true)
    })
    it('nets a return naming part of the payee, and a nameless ACH reversal sharing its company ID', () => {
      expect(detectTransfers([row('o', 'debit', 1, 'ZELLE TO NORTHWIND MORTGAGE LLC'), row('r', 'credit', 5, 'ZELLE RETURNED TO NORTHWIND LLC')])).toEqual(new Set(['o', 'r']))
      expect(detectTransfers([row('o', 'debit', 1, 'VENMO PAYMENT 1023456789 WEB ID: 3264681992'), row('r', 'credit', 5, 'VENMO PAYMENT 1023456790 WEB ID: 3264681992')])).toEqual(new Set(['o', 'r']))
    })
    it('nets a bill or card payment reversed with its own text', () => {
      for (const d of ['MR COOPER ACH DEBIT', 'AMEX EPAYMENT ACH PMT W1234', 'TARGET CARD PMT', 'CHASE CREDIT CRD AUTOPAY PPD ID: 4760039224']) {
        expect(detectTransfers([row('o', 'debit', 1, d), row('r', 'credit', 6, d)]), d).toEqual(new Set(['o', 'r']))
      }
    })
    it('does not net a bill line that names no payee', () => {
      expect(detectTransfers([row('o', 'debit', 1, 'ACH PAYMENT'), row('r', 'credit', 6, 'ACH PAYMENT')]).has('o')).toBe(false)
      expect(detectTransfers([row('o', 'debit', 1, 'CARD PMT'), row('r', 'credit', 6, 'CARD PMT')]).has('o')).toBe(false)
    })
    it('does not net different people, one-word names, or a nameless line with no shared reference', () => {
      expect(detectTransfers([row('o', 'debit', 1, 'ZELLE TO MARY ANN'), row('r', 'credit', 5, 'ZELLE FROM MARY ANN LEE')]).has('o')).toBe(false)
      expect(detectTransfers([row('o', 'debit', 1, 'ZELLE TO JESSICA'), row('r', 'credit', 5, 'ZELLE FROM JESSICA')]).has('o')).toBe(false)
      expect(detectTransfers([row('o', 'debit', 1, 'ZELLE PAYMENT CONF 1234'), row('r', 'credit', 5, 'ZELLE PAYMENT CONF 9876')]).has('o')).toBe(false)
    })
    it('reads failure wording and a bare RETURN after an entry code on a line that names nobody', () => {
      for (const d of ['VENMO CASHOUT FAILED', 'VENMO PAYMENT 1023456789 WEB ID: 3264681992 FAILED', 'ZELLE PAYMENT EXPIRED', 'VENMO DES:PAYMENT ID:1023456789 INDN:ALEX DOE CO ID:3264681992 WEB RETURN']) {
        expect(detectTransfers([makeTx({ id: 'x', type: 'credit', amount: 5, description: d })]).has('x'), d).toBe(false)
      }
    })
    it.each([
      ['VENMO TOP UP', 'VENMO REFUND'],
      ['CASH APP ADD CASH', 'CASH APP REVERSAL'],
      ['ADD MONEY TO VENMO', 'VENMO RETURNED'],
    ])('nets a top-up %j with the app sending it back, %j', (out, back) => {
      expect(detectTransfers([row('up', 'debit', 5, out), row('back', 'credit', 6, back)])).toEqual(new Set(['up', 'back']))
    })
    it('leaves a top-up alone when a payment the return could undo is nearby', () => {
      const netted = detectTransfers([
        row('pay', 'debit', 3, 'VENMO PAYMENT 1023456789 WEB ID: 3264681992'),
        row('up', 'debit', 4, 'VENMO ADDFUNDS 1029999999 WEB ID: 3264681992'),
        row('back', 'credit', 6, 'VENMO PAYMENT 1023456789 WEB ID: 3264681992 RETURNED'),
      ])
      expect(netted.has('back')).toBe(false)
      expect(netted.has('pay')).toBe(false)
    })
    it('leaves a top-up alone when the payment the return could undo is in another file', () => {
      const netted = detectTransfers([
        row('pay', 'debit', 1, 'VENMO *JANE DOE', { sourceFile: 'card.csv' }),
        row('up', 'debit', 3, 'VENMO TOP UP'),
        row('back', 'credit', 5, 'VENMO REFUND'),
      ])
      expect(netted.has('back')).toBe(false)
    })
    it('nets a top-up with its refund when the nearby payment is a transfer between two other files', () => {
      const netted = detectTransfers([
        row('up', 'debit', 1, 'VENMO TOP UP'),
        row('back', 'credit', 5, 'VENMO REFUND'),
        row('out', 'debit', 10, 'VENMO TO ALEX DOE', { sourceFile: 'card.csv' }),
        row('in', 'credit', 11, 'VENMO FROM ALEX DOE', { sourceFile: 'sav.csv' }),
      ])
      expect(netted).toEqual(new Set(['up', 'back', 'out', 'in']))
    })
    it('sends a top-up back once', () => {
      const netted = detectTransfers([row('up', 'debit', 1, 'VENMO TOP UP'), row('a', 'credit', 5, 'VENMO REFUND'), row('b', 'credit', 6, 'VENMO REFUND')])
      expect([netted.has('a'), netted.has('b')].filter(Boolean)).toHaveLength(1)
    })
    it('does not net a top-up with a return from someone', () => {
      expect(detectTransfers([row('up', 'debit', 5, 'VENMO TOP UP'), row('back', 'credit', 6, 'VENMO RETURNED FROM JANE DOE')]).has('back')).toBe(false)
      expect(detectTransfers([row('up', 'debit', 5, 'VENMO TOP UP'), row('back', 'credit', 6, 'VENMO RETURNED TO AL')]).has('back')).toBe(false)
    })
    it('nets a receipt with the payment sending it back', () => {
      expect(detectTransfers([row('in', 'credit', 1, 'P2P ZELLE RECEIVE JANE DOE'), row('back', 'debit', 4, 'P2P ZELLE STOP PAYMENT JANE DOE')])).toEqual(new Set(['in', 'back']))
    })
    it.each(['CANCEL', 'RVSL', 'ADJUSTMENT', 'STOP PAYMENT', 'UNCLAIMED'])('nets a payment with its reversal worded %j', (word) => {
      const d = 'Zelle payment to JANE DOE JPM99B1C2D3E4'
      expect(detectTransfers([row('o', 'debit', 1, d), row('r', 'credit', 5, `${d} ${word}`)])).toEqual(new Set(['o', 'r']))
    })
    it.each(['REFUND VENMO PAYMENT 1023456789 WEB ID: 3264681992', 'VENMO REFUNDED CASHOUT', 'VENMO STOP PAYMENT DES:PAYMENT ID:1023456789 CO ID:3264681992 WEB', 'VENMO DES:STOP PAYMENT ID:1023456789 CO ID:3264681992 WEB', 'CASH APP* STOP PAYMENT CASH OUT'])(
      'reads %j, which names nobody, as a return',
      (description) => {
        expect(isPeerReturned(description)).toBe(true)
      },
    )
    it('still reads REFUND from someone as them paying the user back', () => {
      expect(isPeerReturned('ZELLE REFUND FROM JOHN DOE', 'credit')).toBe(false)
      expect(isPeerReturned('ZELLE FROM JOHN DOE REFUND', 'credit')).toBe(false)
      for (const d of ['ZELLE REFUND FROM AL', 'ZELLE REFUND FROM J', 'ZELLE FROM AL REFUND', 'CASH APP*AL REFUND', 'ZELLE REFUND FROM J.D.', 'ZELLE PAYMENT FROM JO REFUNDED']) {
        expect(isPeerReturned(d, 'credit')).toBe(false)
      }
      expect(isPeerReturned('CASH APP*REFUNDED', 'credit')).toBe(true)
      // A card-rail line's trailing state isn't a payee.
      expect(isPeerReturned('VENMO *REFUND NY', 'credit')).toBe(true)
      expect(isPeerReturned('POS REFUND VENMO* NY', 'credit')).toBe(true)
      // Two letters that aren't a state are initials.
      expect(isPeerReturned('CASH APP*REFUND JD', 'credit')).toBe(false)
      expect(isPeerReturned('VENMO *REFUND PR', 'credit')).toBe(true)
    })
    it('reads a cancelled nameless cash-out sent back', () => {
      expect(detectTransfers([makeTx({ id: 'x', type: 'debit', amount: 5, description: 'CANCEL CASH APP*CASH OUT' })]).has('x')).toBe(true)
    })
    it('reads a failed nameless payment, and a punctuated RETURN', () => {
      for (const d of ['RVSL OF VENMO PAYMENT 1023456789 WEB ID: 3264681992', 'VENMO REV DES:PAYMENT ID:1023456789 INDN:ALEX DOE CO ID:3264681992 WEB', 'VENMO DES:PAYMENT ID:1023456789 INDN:ALEX DOE CO ID:3264681992 WEB RETURNED ITEM', 'VENMO PAYMENT 1023456789 WEB ID: 3264681992 RETURN OF FUNDS', 'VENMO CASHOUT STOP PAYMENT', 'FAILED VENMO CASHOUT', 'VENMO CASHOUT RVSL', 'VENMO DES:PAYMENT ID:1023456789 INDN:ALEX DOE CO ID:3264681992 WEB - RETURN', 'VENMO DES:PAYMENT ID:1023456789 INDN:ALEX DOE CO ID:3264681992 WEB (RETURN)']) {
        expect(detectTransfers([makeTx({ id: 'x', type: 'credit', amount: 5, description: d })]).has('x'), d).toBe(false)
      }
    })
    it('leaves a lone reversal to Claude, and nets a bill only after it was paid', () => {
      // A lone reversal may take back income or a refund: it goes to Claude, as on main.
      expect(detectTransfers([makeTx({ id: 'x', type: 'debit', amount: 5, description: 'PAYMENT REVERSAL', sourceFile: 'chk.csv' })]).has('x')).toBe(false)
      expect(detectTransfers([row('in', 'credit', 1, 'NORTHWIND LLC ACH PAYMENT'), row('bill', 'debit', 10, 'NORTHWIND LLC ACH PAYMENT')]).has('bill')).toBe(false)
    })
    it('reads a long run of punctuation quickly', () => {
      const start = performance.now()
      for (const d of ['CASH APP*' + '\u2013'.repeat(10000) + 'Z', 'VENMO' + '*'.repeat(10000) + 'Z', 'CITI AUTOPAY PAYMENT RETURNED' + '\u2013'.repeat(10000) + 'Z']) {
        detectTransfers([
          makeTx({ id: 'a', type: 'debit', amount: 5, description: d, sourceFile: 'a.csv' }),
          makeTx({ id: 'b', type: 'credit', amount: 5, description: 'CHASE CREDIT CRD AUTOPAY RETURN', sourceFile: 'b.csv' }),
        ])
      }
      expect(performance.now() - start).toBeLessThan(500)
    })
    it('reads the side a name follows, not the first TO', () => {
      expect(detectTransfers([makeTx({ id: 'x', type: 'debit', amount: 5, description: 'ZELLE RECEIVE TO CHK 1234 FROM JANE DOE REVERSAL' })]).has('x')).toBe(true)
    })
    it('nets a row quickly however many same-amount payments one file has', () => {
      const many = Array.from({ length: 5000 }, (_, i) =>
        makeTx({ id: `m${i}`, type: i % 2 ? 'credit' : 'debit', amount: 20, sourceFile: 'one.csv', date: new Date('2024-01-05'), description: `ZELLE ${i % 2 ? 'FROM' : 'TO'} PERSON${String.fromCharCode(65 + (i % 26))}${String.fromCharCode(65 + Math.floor(i / 26) % 26)} DOE${String.fromCharCode(65 + Math.floor(i / 676) % 26)}` }),
      )
      const start = performance.now()
      detectTransfers(many)
      expect(performance.now() - start).toBeLessThan(2000)
    })
  })

  describe('assessment, second pass: pairing and top-ups', () => {
    const across = (out: string, into: string) => [
      makeTx({ id: 'out', type: 'debit', amount: 250, description: out, sourceFile: 'chk.csv', date: new Date('2024-01-15') }),
      makeTx({ id: 'in', type: 'credit', amount: 250, description: into, sourceFile: 'sav.csv', date: new Date('2024-01-16') }),
    ]
    it.each([
      ['ZELLE PAYMENT 24010512345 ALEX DOE', 'ZELLE FROM ALEX DOE'],
      ['ZELLE SEND ALEX DOE', 'INSTANT PAYMENT FROM ALEX DOE'],
      ['AMEX EPAYMENT ACH PMT W1234 RETURN', 'PAYMENT REVERSAL'],
    ])('pairs %j with %j', (out, into) => {
      // The bounce pair runs the other way: the card's reversal is the debit.
      const [d, c] = /RETURN/.test(out) ? [into, out] : [out, into]
      expect(detectTransfers(across(d, c))).toEqual(new Set(['out', 'in']))
    })
    it.each([
      ['Zelle payment to ALEX DOE JPM99A1B2C3D', 'ELECTRONIC DEPOSIT ALEX DOE'],
      ['ZELLE SEND ALEX DOE', 'P2P CREDIT ALEX DOE'],
      ['ZELLE PAYMENT ALEX DOE', 'RTP CREDIT ALEX DOE'],
    ])('pairs a Zelle %j with a receipt that does not name Zelle, %j', (out, into) => {
      expect(detectTransfers(across(out, into))).toEqual(new Set(['out', 'in']))
    })
    it('pairs a card-rail line whose name is followed by a city', () => {
      expect(detectTransfers(across('VENMO *ALEX DOE', 'VENMO *ALEX DOE NEW YORK NY'))).toEqual(new Set(['out', 'in']))
    })
    it.each(['ZELLE SEND REV JOHN SMITH', 'ZELLE PAYMENT ADJ PLUMBING LLC', 'Online Transfer to ADJ PLUMBING LLC via Zelle', 'CASH APP*REV COFFEE'])(
      'counts %j as a payment, though the payee starts with a return abbreviation',
      (description) => {
        expect(detectTransfers([makeTx({ id: 't', type: 'debit', amount: 40, description })]).has('t')).toBe(false)
      },
    )
    it('does not pair a card-rail payment with a cash-out that names only its city', () => {
      expect(detectTransfers(across('CASH APP*JANE DOE SAN FRANCISCO CA', 'CASH APP*CASH OUT SAN FRANCISCO CA')).has('out')).toBe(false)
      expect(detectTransfers(across('VENMO *JANE DOE NEW YORK NY', 'VENMO *VISA DIRECT NEW YORK NY')).has('out')).toBe(false)
    })
    it.each(['ZELLE TO JANE DOE FOR VENMO TRANSFER', 'VENMO TO JANE DOE FOR CASH APP INVESTING'])('counts %j as a payment, its memo aside', (description) => {
      expect(detectTransfers([makeTx({ id: 't', type: 'debit', amount: 40, description })]).has('t')).toBe(false)
    })
    it('does not pair one-word names or a deposit without FROM', () => {
      expect(detectTransfers(across('ZELLE TO JESSICA', 'ZELLE FROM JESSICA')).has('out')).toBe(false)
      expect(detectTransfers(across('Zelle payment to JANE DOE JPM99B1C2D3E4', 'DEPOSIT JANE DOE')).has('out')).toBe(false)
    })
    it.each(['VENMO BANK TRANSFER', 'CASH APP*TRANSFER'])('treats %j as a move into the app', (description) => {
      expect(detectTransfers([makeTx({ id: 't', type: 'debit', amount: 40, description })]).has('t')).toBe(true)
    })
    it.each(['ZELLE PAYMENT NORTHWIND INVESTMENTS LLC', 'VENMO *ACME INVESTMENTS NY', 'CASH APP*JANE DOE*SAVINGS'])('counts %j as a payment, not a move into the app', (description) => {
      expect(detectTransfers([makeTx({ id: 't', type: 'debit', amount: 40, description })]).has('t')).toBe(false)
    })
  })

  describe('assessment: peer pairing and top-ups', () => {
    const across = (out: string, into: string) => [
      makeTx({ id: 'out', type: 'debit', amount: 250, description: out, sourceFile: 'chk.csv', date: new Date('2024-01-15') }),
      makeTx({ id: 'in', type: 'credit', amount: 250, description: into, sourceFile: 'sav.csv', date: new Date('2024-01-16') }),
    ]
    it.each([
      ['ZELLE PAYMENT TO: ALEX DOE', 'ZELLE PAYMENT FROM: ALEX DOE'],
      ['ZELLE SEND ALEX DOE', 'ZELLE CREDIT ALEX DOE'],
      ['Online Transfer to ALEX DOE via Zelle', 'DEPOSIT ZELLE ALEX DOE'],
      ['ZELLE TO MARY-ANN LEE', 'ZELLE FROM MARYANN LEE'],
      ["ZELLE TO PAT O'BRIEN", 'ZELLE FROM PAT O BRIEN'],
      ['ZELLE TO JOSÉ GARCIA', 'ZELLE FROM JOSE GARCIA'],
      ['ZELLE TO ALEX DOE', 'INSTANT PAYMENT FROM ALEX DOE'],
      ['BILLPAY VENMO CREDIT CARD', 'PAYMENT THANK YOU'],
      ['ACH DEBIT CITI AUTOPAY PAYMENT', 'AUTOPAY 000000000012345RAUTOPAY AUTO-PMT'],
      ['ACH DEBIT DISCOVER E-PAYMENT', 'DIRECTPAY FULL BALANCESEE DETAILS OF YOUR NEXT DIRECTPAY BELOW'],
      ['ACH DEBIT SYNCHRONY BANK PAYMENT', 'ONLINE PYMT-THANK YOU'],
      ['ACH DEBIT US BANK CARD PMT', 'WEB AUTOMTC PAYMENT'],
    ])('pairs %j with %j', (out, into) => {
      expect(detectTransfers(across(out, into))).toEqual(new Set(['out', 'in']))
    })
    it.each(['AUTOPAY AUTO-PMT', 'ELECTRONIC PMT-WEB', 'PAYMENT RECEIVED - ONLINE', 'AUTO PAYMENT', 'PAYMENT FROM SHARE 0001', 'Online payment from CHK 1234', 'TRANSFER FROM SHARE 01'])(
      "pairs an ACH-worded card payment with the card's %j",
      (into) => {
        expect(detectTransfers(across('AMERICAN EXPRESS ACH PMT A1234', into))).toEqual(new Set(['out', 'in']))
      },
    )
    it.each(['PAYMENT THANK YOU REVERSAL', 'NSF PAYMENT RETURN', 'CITI AUTOPAY PAYMENT RETURNED', 'AMEX PAYMENT RETURNED', 'PAYMENT DISHONORED'])(
      "pairs a bank's return of a card payment with the card's %j",
      (out) => {
        expect(detectTransfers(across(out, 'CHASE CREDIT CRD AUTOPAY PPD ID: 4760039224 RETURN'))).toEqual(new Set(['out', 'in']))
      },
    )
    it("does not pair a card payment with the user's own transfer from savings, or a bounced payment's fee", () => {
      expect(detectTransfers(across('AMERICAN EXPRESS ACH PMT A1234', 'TRANSFER FROM SAVINGS')).has('out')).toBe(false)
      expect(detectTransfers(across('RETURNED PAYMENT FEE', 'TARGET CARD PMT RETURN')).has('out')).toBe(false)
    })
    it('pairs a credit union named like a processor', () => {
      expect(detectTransfers(across('HEARTLAND CU CREDIT CARD PMT', 'PAYMENT THANK YOU'))).toEqual(new Set(['out', 'in']))
      expect(detectTransfers(across('SQUARE ONE CU CREDIT CARD PMT', 'PAYMENT THANK YOU'))).toEqual(new Set(['out', 'in']))
    })
    it('does not pair different people', () => {
      expect(detectTransfers(across('ZELLE TO JANE DOE', 'ZELLE FROM JOHN DOE')).has('out')).toBe(false)
      expect(detectTransfers(across('ZELLE TO JANE DOE', 'INSTANT PAYMENT FROM ALEX DOE')).has('out')).toBe(false)
    })
    it.each(['ONLINE TRANSFER TO VENMO', 'TRANSFER TO CASH APP SAVINGS XXXX1234', 'VENMO *ADD-FUNDS', 'CASH APP*BITCOIN'])(
      'treats %j as a move into the app',
      (description) => {
        expect(detectTransfers([makeTx({ id: 't', type: 'debit', amount: 40, description })]).has('t')).toBe(true)
      },
    )
  })

  describe('assessment: return wording, read with the row direction', () => {
    const flagged = (description: string, type: 'debit' | 'credit') =>
      detectTransfers([makeTx({ id: 'x', type, amount: 60, description })]).has('x')
    it('reads a trailing word against the payee side', () => {
      expect(flagged('VENMO FROM JANE DOE concert cancelled', 'credit')).toBe(true)
      expect(flagged('ZELLE FROM JANE DOE RETURN', 'debit')).toBe(true)
      expect(flagged('ZELLE PAYMENT TO JANE DOE RETURN', 'credit')).toBe(false)
    })
    it.each(['ZELLE TO JANE DOE RETURNED CONF ABCDEF', 'ZELLE TO JANE DOE RETURNED NY', 'Zelle payment to JANE DOE for "Rent"; Conf# u3k8q2xa RETURNED'])(
      'reads %j as a returned payment',
      (description) => {
        expect(flagged(description, 'credit')).toBe(false)
      },
    )
    it('reads a long run of TO words quickly', () => {
      const long = 'ZELLE TO ' + 'TO '.repeat(3333)
      const start = performance.now()
      detectTransfers([
        makeTx({ id: 'a', type: 'debit', amount: 5, description: long, sourceFile: 'a.csv' }),
        makeTx({ id: 'b', type: 'credit', amount: 5, description: long, sourceFile: 'b.csv' }),
      ])
      expect(performance.now() - start).toBeLessThan(1000)
    })
  })

  it('does not pair a transfer with a deposit or withdrawal that names someone else', () => {
    // The transfer side is a transfer on its own wording; the question is the plain side.
    const flagged = (out: string, into: string) =>
      detectTransfers([
        makeTx({ id: 'out', type: 'debit', amount: 640, sourceFile: 'a.csv', date: new Date('2024-02-01'), description: out }),
        makeTx({ id: 'in', type: 'credit', amount: 640, sourceFile: 'b.csv', date: new Date('2024-02-02'), description: into }),
      ])
    expect(flagged('ONLINE TRANSFER TO SAVINGS', 'Deposit from ACME INC').has('in')).toBe(false)
    expect(flagged('Withdrawal to JOHN SMITH', 'ONLINE TRANSFER FROM CHECKING').has('out')).toBe(false)
    // Still pairs when the plain side names nobody, or the user's own account.
    expect(flagged('ONLINE TRANSFER TO SAVINGS', 'DEPOSIT').has('in')).toBe(true)
    expect(flagged('Withdrawal to 360 Performance Savings XXXXXXX1234', 'ONLINE TRANSFER FROM CHECKING').has('out')).toBe(true)
  })

  it('reads a single-letter mask, a share ID or a UK account after TO/FROM as an account', () => {
    const pairs = (out: string, into: string) =>
      detectTransfers([
        makeTx({ id: 'out', type: 'debit', amount: 640, sourceFile: 'a.csv', date: new Date('2024-02-01'), description: out }),
        makeTx({ id: 'in', type: 'credit', amount: 640, sourceFile: 'b.csv', date: new Date('2024-02-02'), description: into }),
      ])
    expect([...pairs('TFR TO X1234', 'TFR FROM X5678')].sort()).toEqual(['in', 'out'])
    expect([...pairs('TFR TO S 0001', 'DEPOSIT')].sort()).toEqual(['in', 'out'])
    expect([...pairs('TFR TO A/C 12345678', 'TFR FROM A/C 87654321')].sort()).toEqual(['in', 'out'])
    expect([...pairs('TRF TO C/A', 'TFR FROM A/C 87654321')].sort()).toEqual(['in', 'out'])
    for (const out of ['TFR TO D 0009', 'TFR TO C 01', 'TFR TO X1234 ON 03/10', 'TFR TO S 0001 REGULAR SHARES']) {
      expect([...pairs(out, 'DEPOSIT')].sort()).toEqual(['in', 'out'])
    }
    expect([...pairs('Withdrawal to X1234 CONFIRMATION 12345', 'TFR FROM CHK 1234')].sort()).toEqual(['in', 'out'])
    // A loan's number, someone else's account, a name beside the account's kind, a road or a school: not the user's.
    for (const out of ['TFR TO L 0050', 'TFR TO A/C OF ALEX DOE', 'TFR TO ALEX DOE A/C 12345678', 'TFR TO ACME S/A', 'TFR TO C/A ALEX DOE']) {
      expect(pairs(out, 'DEPOSIT').has('out')).toBe(false)
    }
    for (const out of ['Withdrawal to E-470 PUBLIC HIGHWAY', 'Withdrawal to K 12 ACADEMY', 'Withdrawal to I-95 EXPRESS TOLL', 'Withdrawal to S 76 GAS', 'Withdrawal to X 1234 ALEX DOE', 'Withdrawal to C 21 BAR']) {
      expect(pairs(out, 'Deposit from X5678').has('out')).toBe(false)
    }
  })

  it("pairs a deposit naming the bank's external transfer with the other bank's transfer", () => {
    const txns = [
      makeTx({ id: 'out', type: 'debit', amount: 640, sourceFile: 'a.csv', date: new Date('2024-02-01'), description: 'Online Transfer to  ...5678 transaction#: 19876543210' }),
      makeTx({ id: 'in', type: 'credit', amount: 640, sourceFile: 'b.csv', date: new Date('2024-02-02'), description: 'Deposit from JPMorgan Chase Ext Trnsfr' }),
    ]
    expect([...detectTransfers(txns)].sort()).toEqual(['in', 'out'])
  })

  it('reads a long plain deposit quickly', () => {
    const long = 'DEPOSIT ' + 'A '.repeat(10000)
    const start = performance.now()
    detectTransfers([
      makeTx({ id: 'in', type: 'credit', amount: 5, description: long, sourceFile: 'b.csv' }),
      ...Array.from({ length: 20 }, (_, i) => makeTx({ id: `o${i}`, type: 'debit', amount: 5, description: 'TFR TO SAV 1234', sourceFile: 'a.csv' })),
    ])
    expect(performance.now() - start).toBeLessThan(500)
  })

  it('reads initials after TO or FROM as a person, not an account', () => {
    const txns = [
      makeTx({ id: 'out', type: 'debit', amount: 300, sourceFile: 'a.csv', date: new Date('2024-02-01'), description: 'TFR TO J K' }),
      makeTx({ id: 'in', type: 'credit', amount: 300, sourceFile: 'b.csv', date: new Date('2024-02-02'), description: 'TFR FROM J K' }),
    ]
    expect(detectTransfers(txns).has('out')).toBe(false)
    const own = [
      makeTx({ id: 'out', type: 'debit', amount: 300, sourceFile: 'a.csv', date: new Date('2024-02-01'), description: 'TFR TO ...1234' }),
      makeTx({ id: 'in', type: 'credit', amount: 300, sourceFile: 'b.csv', date: new Date('2024-02-02'), description: 'TFR FROM ...5678' }),
    ]
    expect([...detectTransfers(own)].sort()).toEqual(['in', 'out'])
  })
})

describe('isCardStatementLine', () => {
  it.each([
    ['PAYMENT THANK YOU', 'credit'],
    ['AUTOPAY PAYMENT - THANK YOU', 'credit'],
    ['Payment Received', 'credit'],
    ['MOBILE PYMT 1234', 'credit'],
    // A card file's sign can be misread: the bare line counts either way
    ['PAYMENT THANK YOU', 'debit'],
  ] as const)('reads %j (%s) as a card statement taking a payment', (description, type) => {
    expect(isCardStatementLine(makeTx({ description, type }))).toBe(true)
  })

  it.each([
    ['AMEX EPAYMENT ACH PMT', 'debit'],
    ['PAYMENT REVERSAL', 'credit'],
    ['ONLINE PAYMENT NORTHWIND CLIENT', 'credit'],
    ['PAYROLL DIRECT DEPOSIT ACME CORP', 'credit'],
    ['Payment Received', 'debit'],
  ] as const)('not %j (%s)', (description, type) => {
    expect(isCardStatementLine(makeTx({ description, type }))).toBe(false)
  })
})

describe('issuerIn', () => {
  it.each([
    ['AMEX EPAYMENT ACH PMT', 'American Express'],
    ['AMERICAN EXPRESS ACH PMT', 'American Express'],
    ['CHASE CREDIT CRD AUTOPAY', 'Chase'],
    ['BK OF AMER VISA ONLINE PMT', 'Bank of America'],
    ['DISCOVER E-PAYMENT 1234', 'Discover'],
    ['CITI AUTOPAY PAYMENT', 'Citi'],
    ['CITIBANK ONLINE PAYMENT', 'Citi'],
    ['CITICARD AUTOPAY', 'Citi'],
    ['U.S. BANK CARD PAYMENT', 'U.S. Bank'],
    ['US BANK AUTOPAY', 'U.S. Bank'],
    ['USBANK EPAY', 'U.S. Bank'],
    ['BOFA CREDIT CARD PMT', 'Bank of America'],
    ['CITIZENS BANK CARD PMT', 'Citizens Bank'],
    ['APPLECARD GSBANK PAYMENT', 'Apple'],
    ['CAPITAL ONE ONLINE PMT', 'Capital One'],
  ])('names the issuer %j pays: %s', (description, issuer) => {
    expect(issuerIn(description)).toBe(issuer)
  })

  it.each(['Online Banking payment to CRD 1234', 'CREDIT CARD PAYMENT', 'CITI BIKE MEMBERSHIP PMT', 'CITIBIKE PMT', 'CITIFIELD TICKETS', 'PLUS BANK PMT'])('names none in %j', (description) => {
    expect(issuerIn(description)).toBeUndefined()
  })
})
