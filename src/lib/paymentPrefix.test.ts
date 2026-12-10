import { describe, it, expect } from 'vitest'
import { paymentPrefixStages, stripPaymentPrefix } from './paymentPrefix'

describe('stripPaymentPrefix', () => {
  it('takes off card processors, wallets and channel codes, as many as stack', () => {
    const cases: [string, string][] = [
      ['SQ *CORNER GROCER', 'CORNER GROCER'],
      ['SQ*CORNER GROCER', 'CORNER GROCER'],
      ['SQR*CORNER GROCER', 'CORNER GROCER'],
      ['SQUARE *CORNER GROCER', 'CORNER GROCER'],
      ['STRP*QWZX TOOLS', 'QWZX TOOLS'],
      ['STRIPE* QWZX TOOLS', 'QWZX TOOLS'],
      ['CLV*NOODLE BAR', 'NOODLE BAR'],
      ['CLOVER *NOODLE BAR', 'NOODLE BAR'],
      ['SUMUP *FLOWER STALL', 'FLOWER STALL'],
      ['IZ *FLOWER STALL', 'FLOWER STALL'],
      ['ZET*FLOWER STALL', 'FLOWER STALL'],
      ['IZETTLE*FLOWER STALL', 'FLOWER STALL'],
      ['SP *QWZXSHOP', 'QWZXSHOP'],
      ['SHOP*QWZXSHOP', 'QWZXSHOP'],
      ['PAYPAL *QWZXSHOP', 'QWZXSHOP'],
      ['PYPL*QWZXSHOP', 'QWZXSHOP'],
      ['TST* NOODLE BAR #5578', 'NOODLE BAR #5578'],
      ['APLPAY SOME STORE CITY ST', 'SOME STORE CITY ST'],
      ['AplPay SOME STORE', 'SOME STORE'],
      ['APPLE PAY CORNER GROCER', 'CORNER GROCER'],
      ['GPAY FUEL STOP 1234', 'FUEL STOP 1234'],
      ['GOOGLE PAY FUEL STOP', 'FUEL STOP'],
      ['SAMSUNG PAY FUEL STOP', 'FUEL STOP'],
      ['POS FUEL STOP', 'FUEL STOP'],
      ['POS DEBIT FUEL STOP', 'FUEL STOP'],
      ['POS PURCHASE FUEL STOP', 'FUEL STOP'],
      ['Debit Card Purchase CORNER GROCER', 'CORNER GROCER'],
      ['ACH QWZX INSURANCE', 'QWZX INSURANCE'],
      ['ACH DEBIT QWZX INSURANCE', 'QWZX INSURANCE'],
      ['EFT QWZX INSURANCE', 'QWZX INSURANCE'],
      ['DD QWZX ENERGY', 'QWZX ENERGY'],
      ['POS #4417 FUEL STOP', 'FUEL STOP'],
      // Stacked
      ['POS DEBIT APLPAY SOME STORE', 'SOME STORE'],
      ['APLPAY SQ *BLUE KETTLE', 'BLUE KETTLE'],
      ['POS PURCHASE GPAY TST* NOODLE BAR', 'NOODLE BAR'],
    ]
    for (const [description, store] of cases) expect(stripPaymentPrefix(description), description).toBe(store)
  })

  it('keeps what says who was paid', () => {
    const kept = [
      // Peer payment apps, whole
      'VENMO PAYMENT 1023456789', 'ZELLE TO JANE SAMPLE', 'CASH APP*JANE SAMPLE', 'SQ *CASH APP JANE SAMPLE', 'SQ*CASH APP',
      // Checks and their numbers, cash machines
      'CHECK 1234', 'CHK #1235', 'CHQ 1236', 'ATM WITHDRAWAL 0042 MAIN ST',
      // Merchants that look like processors
      'AMAZON.COM*2K7AB', 'AMZN MKTP US*2K7', 'GOOGLE *YOUTUBE PREMIUM', 'GOOGLE *QWZX GAME',
      // Short balance codes, too ambiguous to take off
      'DR SOMEONE MD OFFICE', 'CR QWZX REFUND', 'DEB QWZX', 'INT QWZX', 'SC QWZX', 'FEE QWZX', 'NSF QWZX', 'OD QWZX',
      'REV QWZX', 'PEND QWZX', 'HOLD QWZX', 'FX QWZX',
      // A processor's name followed by a space is the store or the payee
      'SQUARE ONE PIZZA', 'CLOVER FOOD HALL', 'SHOP RITE 0412', 'SP PLUS PARKING', 'PAYPAL TRANSFER',
      // Words that start like a code
      'POSTMATES ORDER', 'SQUARESPACE INC', 'DDS FAMILY DENTAL', 'SPOTIFY USA', 'ACHIEVE FITNESS',
    ]
    for (const description of kept) expect(stripPaymentPrefix(description), description).toBe(description)
  })

  it('takes off a channel word before a colon or a hyphen, and DEBIT or CREDIT that only say which way the money went', () => {
    const cases: [string, string][] = [
      // A channel word before a colon or a hyphen
      ['ACH Debit: QWZX ACADEMY ES12345 - DONATION', 'QWZX ACADEMY ES12345 - DONATION'],
      ['ACH DEBIT: QWZX INSURANCE', 'QWZX INSURANCE'],
      ['ACH DEBIT - QWZX INSURANCE', 'QWZX INSURANCE'],
      ['ACH Debit - QWZX INSURANCE', 'QWZX INSURANCE'],
      ['ACH Credit: ACME CORP PAYROLL', 'ACME CORP PAYROLL'],
      ['POS: FUEL STOP', 'FUEL STOP'],
      ['POS : FUEL STOP', 'FUEL STOP'],
      ['POS DEBIT: FUEL STOP', 'FUEL STOP'],
      ['DD: QWZX ENERGY', 'QWZX ENERGY'],
      ['GPAY - SOME STORE', 'SOME STORE'],
      ['Debit Card Purchase: CORNER GROCER', 'CORNER GROCER'],
      // DEBIT or CREDIT at the front, before a colon
      ['Debit: QWZX ACADEMY ES12345 - DONATION', 'QWZX ACADEMY ES12345 - DONATION'],
      ['DEBIT : QWZX ACADEMY', 'QWZX ACADEMY'],
      ['Credit: QWZX REFUND', 'QWZX REFUND'],
      ['Debit: CREDIT UNION OF QWZX', 'CREDIT UNION OF QWZX'],
      // DEBIT or CREDIT after another channel word, before a space or a hyphen
      ['EFT CREDIT QWZX PAYROLL', 'QWZX PAYROLL'],
      ['EFT DEBIT - QWZX ENERGY', 'QWZX ENERGY'],
      ['APLPAY DEBIT SOME STORE', 'SOME STORE'],
    ]
    for (const [description, store] of cases) expect(stripPaymentPrefix(description), description).toBe(store)
  })

  it('keeps DEBIT or CREDIT before a space, a payee, and the fields in the middle of a line', () => {
    const kept = [
      // DEBIT or CREDIT at the front before a space, or a hyphen, start the payee's name as often
      'CREDIT UNION OF QWZX', 'CREDIT KARMA', 'DEBIT QWZX STORE', 'Debit - QWZX STORE', 'CREDIT QWZX REFUND',
      // A short code that may be a doctor; a hyphen that joins a word
      'DR SOMEONE', 'POS-QWZX',
      // Fields in the middle of the line: DES:, ID:, INDN:
      'QWZX UTILITY DES:WEB PMT ID:0000000000 INDN:JANE SAMPLE', 'ACME CORP PAYROLL PPD ID: 0000000000',
      // A transfer, and a card payment
      'ONLINE TRANSFER TO SAV ...0000', 'TRANSFER TO SAVINGS', 'Credit Card Payment', 'PAYMENT - THANK YOU',
      // Says what the money is, not how it moved
      'Cash Div: Sample Index Fund',
    ]
    for (const description of kept) expect(stripPaymentPrefix(description), description).toBe(description)
    // After a channel word: a credit union stays whole, and so does what follows DES:
    expect(stripPaymentPrefix('POS CREDIT UNION OF QWZX')).toBe('CREDIT UNION OF QWZX')
    expect(stripPaymentPrefix('ACH DEBIT QWZX UTILITY DES:WEB PMT INDN:JANE SAMPLE')).toBe('QWZX UTILITY DES:WEB PMT INDN:JANE SAMPLE')
  })

  it('gives the name at each step of taking the words off, one at a time', () => {
    expect(paymentPrefixStages('QWZX ACADEMY')).toEqual(['QWZX ACADEMY'])
    expect(paymentPrefixStages('POS DEBIT APLPAY SOME STORE ')).toEqual(['POS DEBIT APLPAY SOME STORE ', 'APLPAY SOME STORE', 'SOME STORE'])
    // The names stripPaymentPrefix gave these before a colon or a hyphen could follow a word, which
    // corrections and budget types made then were kept under, are among them
    const before: [string, string][] = [
      ['ACH Debit: QWZX ACADEMY', 'Debit: QWZX ACADEMY'],
      ['ACH DEBIT - QWZX ACADEMY', '- QWZX ACADEMY'],
      ['POS : FUEL STOP', ': FUEL STOP'],
      ['POS DEBIT: FUEL STOP', 'DEBIT: FUEL STOP'],
      ['EFT CREDIT QWZX PAYROLL', 'CREDIT QWZX PAYROLL'],
      ['EFT DEBIT - QWZX ENERGY', 'DEBIT - QWZX ENERGY'],
      ['GPAY - SOME STORE', '- SOME STORE'],
    ]
    for (const [description, name] of before) {
      const stages = paymentPrefixStages(description)
      expect(stages, description).toContain(name)
      expect(stages[0]).toBe(description)
      expect(stages[stages.length - 1]).toBe(stripPaymentPrefix(description))
    }
    expect(paymentPrefixStages('ACH Debit: QWZX ACADEMY')).toEqual(['ACH Debit: QWZX ACADEMY', 'Debit: QWZX ACADEMY', 'QWZX ACADEMY'])
  })

  it('keeps a description that is nothing but payment words', () => {
    for (const description of ['APLPAY', 'SQ *', 'POS DEBIT ', 'POS APLPAY', 'Debit:', 'POS:', 'ACH DEBIT:']) {
      expect(stripPaymentPrefix(description), description).not.toBe('')
    }
    expect(stripPaymentPrefix('SQ *')).toBe('SQ *')
    expect(stripPaymentPrefix('POS DEBIT ')).toBe('POS DEBIT ')
  })
})
