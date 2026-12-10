import { describe, it, expect } from 'vitest'
import { earlierStrips, stripPaymentPrefix } from './paymentPrefix'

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

  it('takes off a channel word, or DEBIT or CREDIT, before a colon or a hyphen', () => {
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
      // DEBIT or CREDIT before a colon or a hyphen, at the front or after another word
      ['Debit: QWZX ACADEMY ES12345 - DONATION', 'QWZX ACADEMY ES12345 - DONATION'],
      ['DEBIT : QWZX ACADEMY', 'QWZX ACADEMY'],
      ['Credit: QWZX REFUND', 'QWZX REFUND'],
      ['Debit - QWZX STORE', 'QWZX STORE'],
      ['Debit: CREDIT UNION OF QWZX', 'CREDIT UNION OF QWZX'],
      ['EFT DEBIT - QWZX ENERGY', 'QWZX ENERGY'],
      ['APLPAY CREDIT: QWZX REFUND', 'QWZX REFUND'],
    ]
    for (const [description, store] of cases) expect(stripPaymentPrefix(description), description).toBe(store)
  })

  it('keeps DEBIT or CREDIT before a space, a payee, and the fields in the middle of a line', () => {
    const kept = [
      // DEBIT or CREDIT before a space start the payee's name as often
      'CREDIT UNION OF QWZX', 'CREDIT KARMA', 'DEBIT QWZX STORE', 'CREDIT QWZX REFUND',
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
    // After a channel word too: only the channel word comes off
    const named: [string, string][] = [
      ['ACH DEBIT CREDIT ONE BANK PAYMENT', 'CREDIT ONE BANK PAYMENT'],
      ['APLPAY CREDIT KARMA', 'CREDIT KARMA'],
      ['ACH DEBIT CREDIT ACCEPTANCE', 'CREDIT ACCEPTANCE'],
      ['EFT DEBIT CARD SERVICES', 'DEBIT CARD SERVICES'],
      ['EFT CREDIT QWZX PAYROLL', 'CREDIT QWZX PAYROLL'],
      ['ACH CREDIT UNION OF QWZX', 'CREDIT UNION OF QWZX'],
      ['POS CREDIT UNION OF QWZX', 'CREDIT UNION OF QWZX'],
      ['ACH DEBIT QWZX UTILITY DES:WEB PMT INDN:JANE SAMPLE', 'QWZX UTILITY DES:WEB PMT INDN:JANE SAMPLE'],
    ]
    for (const [description, store] of named) expect(stripPaymentPrefix(description), description).toBe(store)
  })

  it('gives the description as earlier versions took the words off: not at all, then not before a colon or a hyphen', () => {
    // As the version before this one left them: what corrections and budget types made then were kept under
    const before: [string, string][] = [
      ['ACH Debit: QWZX ACADEMY', 'Debit: QWZX ACADEMY'],
      ['ACH DEBIT - QWZX ACADEMY', '- QWZX ACADEMY'],
      ['POS : FUEL STOP', ': FUEL STOP'],
      ['POS DEBIT: FUEL STOP', 'DEBIT: FUEL STOP'],
      ['POS: FUEL STOP', 'POS: FUEL STOP'],
      ['EFT DEBIT - QWZX ENERGY', 'DEBIT - QWZX ENERGY'],
      ['GPAY - SOME STORE', '- SOME STORE'],
      ['POS DEBIT APLPAY SOME STORE ', 'SOME STORE'],
      ['QWZX ACADEMY', 'QWZX ACADEMY'],
      // That version took CREDIT off too ("UNION OF QWZX"), wrongly
      ['ACH CREDIT UNION OF QWZX', 'CREDIT UNION OF QWZX'],
    ]
    for (const [description, name] of before) expect(earlierStrips(description), description).toEqual([description, name])
  })

  it('keeps a description that is nothing but payment words', () => {
    for (const description of ['APLPAY', 'SQ *', 'POS DEBIT ', 'POS APLPAY', 'Debit:', 'POS:', 'ACH DEBIT:']) {
      expect(stripPaymentPrefix(description), description).not.toBe('')
    }
    expect(stripPaymentPrefix('SQ *')).toBe('SQ *')
    expect(stripPaymentPrefix('POS DEBIT ')).toBe('POS DEBIT ')
  })
})
