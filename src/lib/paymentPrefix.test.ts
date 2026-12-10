import { describe, it, expect } from 'vitest'
import { stripPaymentPrefix } from './paymentPrefix'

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

  it('keeps a description that is nothing but payment words', () => {
    for (const description of ['APLPAY', 'SQ *', 'POS DEBIT ', 'POS APLPAY']) {
      expect(stripPaymentPrefix(description), description).not.toBe('')
    }
    expect(stripPaymentPrefix('SQ *')).toBe('SQ *')
    expect(stripPaymentPrefix('POS DEBIT ')).toBe('POS DEBIT ')
  })
})
