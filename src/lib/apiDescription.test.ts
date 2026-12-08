import { describe, it, expect } from 'vitest'
import { apiDescription } from './apiDescription'

describe('apiDescription', () => {
  it('strips the holder name and IDs from a BofA ACH line', () => {
    expect(apiDescription('NORTHWIND RO 27 DES:CPC-CLIENT ID:XXXXX1234 INDN:ALEX DOE CO ID:9000313004 PPD')).toBe(
      'NORTHWIND RO 27 DES:CPC-CLIENT PPD',
    )
  })

  it('keeps a payee BofA puts in an ID field, and what follows an ID', () => {
    expect(apiDescription('PAYPAL DES:INST XFER ID:UBER INDN:ALEX DOE CO ID:PAYPALSI77 WEB')).toBe('PAYPAL DES:INST XFER ID:UBER WEB')
    expect(apiDescription('NORTHWIND MKTPLACE PMTS ID:AB12 NORTHWIND.COM/BILL WA')).toBe('NORTHWIND MKTPLACE PMTS NORTHWIND.COM/BILL WA')
  })

  it('leaves an ordinary description alone', () => {
    expect(apiDescription('OBSCURE VENDOR 1234')).toBe('OBSCURE VENDOR 1234')
  })
})
