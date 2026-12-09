import { describe, it, expect } from 'vitest'
import { apiDescription } from './apiDescription'
import source from './apiDescription.ts?raw'

describe('apiDescription', () => {
  it('strips the holder name and IDs from a BofA ACH line', () => {
    expect(apiDescription('NORTHWIND RO 27 DES:CPC-CLIENT ID:XXXXX1234 INDN:ALEX DOE CO ID:9000313004 PPD')).toBe(
      'NORTHWIND RO 27 DES:CPC-CLIENT PPD',
    )
  })

  it('keeps a payee BofA puts in an ID field, and what follows an ID', () => {
    expect(apiDescription('PAYPAL DES:INST XFER ID:UBER INDN:ALEX DOE CO ID:PAYPALSI77 WEB')).toBe('PAYPAL DES:INST XFER ID:UBER WEB')
    expect(apiDescription('NORTHWIND MKTPLACE PMTS ID:AB1234 NORTHWIND.COM/BILL WA')).toBe('NORTHWIND MKTPLACE PMTS NORTHWIND.COM/BILL WA')
  })

  it('leaves an ordinary description alone', () => {
    expect(apiDescription('OBSCURE VENDOR 1234')).toBe('OBSCURE VENDOR 1234')
  })

  it("strips Chase's holder name and trace numbers", () => {
    expect(
      apiDescription('ORIG CO NAME:NORTHWIND CORP ORIG ID:1234567890 DESC DATE:240102 CO ENTRY DESCR:PAYROLL SEC:PPD TRACE#:021000020000001 EED:240102 IND ID:000123 IND NAME:ALEX DOE TRN: 0021000020TC'),
    ).toBe('ORIG CO NAME:NORTHWIND CORP DESC DATE:240102 CO ENTRY DESCR:PAYROLL SEC:PPD')
  })

  it('strips a holder ID without digits, and masked account numbers anywhere', () => {
    expect(apiDescription('NORTHWIND CORP SEC:WEB IND ID:ALEXDOE IND NAME:ALEX DOE')).toBe('NORTHWIND CORP SEC:WEB')
    expect(apiDescription('NORTHWIND CORP PAYMENT ACCT XXXX1234 INDN:ALEX DOE TEL')).toBe('NORTHWIND CORP PAYMENT ACCT TEL')
  })

  it('strips account numbers masked with dots or spaced, or written after an account word', () => {
    expect(apiDescription('PAYMENT TO NORTHWIND ACCT ...4321')).toBe('PAYMENT TO NORTHWIND ACCT')
    expect(apiDescription('NORTHWIND ACCT XXXX 4321 WEB')).toBe('NORTHWIND ACCT WEB')
    expect(apiDescription('NORTHWIND ACCT 0012345678 WEB')).toBe('NORTHWIND ACCT WEB')
    expect(apiDescription('NORTHWIND ACCOUNT #: 123456 WEB')).toBe('NORTHWIND ACCOUNT WEB')
  })

  it('keeps short numbers that are part of a merchant name', () => {
    expect(apiDescription('NORTHWIND STORE 1234 SEATTLE WA')).toBe('NORTHWIND STORE 1234 SEATTLE WA')
    expect(apiDescription('7-ELEVEN 32145')).toBe('7-ELEVEN 32145')
  })

  it('has no regex lookbehind, which Safari before 16.4 cannot parse', () => {
    expect(source).not.toMatch(/\(\?<[!=]/)
  })

  it('strips account numbers after CHK, SAV or ENDING IN, and a whole holder ID', () => {
    expect(apiDescription('ONLINE TRANSFER TO CHK 1234567890')).toBe('ONLINE TRANSFER TO CHK')
    expect(apiDescription('PAYMENT FROM ACCOUNT ENDING IN 1234')).toBe('PAYMENT FROM ACCOUNT ENDING IN')
    expect(apiDescription('NORTHWIND CORP SEC:WEB IND ID:ALEX DOE IND NAME:ALEX DOE')).toBe('NORTHWIND CORP SEC:WEB')
  })

  it('strips account numbers with a hyphen, a single x, or seven or more digits', () => {
    expect(apiDescription('NORTHWIND ACCT XXXX-1234 WEB')).toBe('NORTHWIND ACCT WEB')
    expect(apiDescription('NORTHWIND ACCT x1234')).toBe('NORTHWIND ACCT')
    expect(apiDescription('LOAN PMT ACCT NO 12-345678')).toBe('LOAN PMT ACCT')
    expect(apiDescription('NORTHWIND ACCT# 1234-5678-9012')).toBe('NORTHWIND ACCT')
    expect(apiDescription('NORTHWIND PAYMENT ID NBR: 99887766')).toBe('NORTHWIND PAYMENT ID NBR:')
  })

  it('strips a holder name that contains an ACH entry code word', () => {
    expect(apiDescription('NORTHWIND INDN:JOHN POP SMITH CO ID:123 PPD')).toBe('NORTHWIND PPD')
  })

  it("keeps a card processor's star before a short number", () => {
    expect(apiDescription('SQ *99 RANCH MARKET')).toBe('SQ *99 RANCH MARKET')
    expect(apiDescription('NORTHWIND ACCT *123456')).toBe('NORTHWIND ACCT')
  })

  it('strips spaced account digits, and keeps payee, merchant and company names', () => {
    expect(apiDescription('NORTHWIND ACCOUNT 123 456 7890')).toBe('NORTHWIND ACCOUNT')
    expect(apiDescription('ORIG CO NAME:NORTHWIND CORP SEC:PPD IND NAME:ALEX DOE')).toBe('ORIG CO NAME:NORTHWIND CORP SEC:PPD')
    expect(apiDescription('BILL PAY PAYEE NAME:NORTHWIND CABLE')).toBe('BILL PAY PAYEE NAME:NORTHWIND CABLE')
    expect(apiDescription('MERCHANT NAME: NORTHWIND COFFEE')).toBe('MERCHANT NAME: NORTHWIND COFFEE')
  })

  it('keeps a short number after a mask-like word', () => {
    expect(apiDescription('PIER 1 IMPORTS X12')).toBe('PIER 1 IMPORTS X12')
    expect(apiDescription('XX 12 CAFE')).toBe('XX 12 CAFE')
  })

  it('stops an account number at a date', () => {
    expect(apiDescription('NORTHWIND ACCT 1234 01/10')).toBe('NORTHWIND ACCT 01/10')
    expect(apiDescription('NORTHWIND ACCT 1234 5678 9012')).toBe('NORTHWIND ACCT')
  })

  it('keeps a number after a lone star or a short mask-like word', () => {
    expect(apiDescription('SQ *1849 COFFEE')).toBe('SQ *1849 COFFEE')
    expect(apiDescription('XX 2024 GALA')).toBe('XX 2024 GALA')
  })

  it('says so when nothing is left', () => {
    expect(apiDescription('00123456789')).toBe('NO DESCRIPTION')
    expect(apiDescription('IND NAME:ALEX DOE')).toBe('NO DESCRIPTION')
  })

  it('strips a card number written in groups of four', () => {
    expect(apiDescription('POS 4532 0000 1111 2222 STARBUCKS')).toBe('POS STARBUCKS')
  })

  describe('assessment', () => {
    it('reads a long run of spaces quickly', () => {
      const start = performance.now()
      apiDescription('ACCT' + ' '.repeat(2000) + 'X')
      apiDescription('SAVINGS' + ' '.repeat(10000) + 'X')
      expect(performance.now() - start).toBeLessThan(200)
    })
    it.each([
      ['CONTOSO ENERGY DES:BILL PAY INDN:JANE\nDOE CO ID:1234567890 PPD', /JANE|DOE/],
      ['CARD PURCHASE 01/02 CONTOSO CURIOS SEATTLE WA CARD 1234', /1234/],
      ['NORTHWIND ACCT **** 1234', /1234/],
      ['PURCHASE 411111XXXXXX1111 CONTOSO CAFE', /\d/],
      ['NORTHWIND LOAN PMT ACCT-123456', /\d/],
      ['ZELLE PAYMENT TO JANE DOE +1 415 555 1234', /\d/],
      ['ZELLE TO (415) 555-1234', /\d/],
      ['ACH DEBIT CONTOSO ENERGY ACCT …1234', /1234/],
      ['ACH DEBIT CONTOSO ENERGY ACCT XXXX#1234', /1234/],
    ])('strips the private part of %j', (description, leak) => {
      expect(apiDescription(description)).not.toMatch(leak)
    })
    it.each([
      ['PAYPAL DES:ECHECK ID:99 RANCH INDN:JANE DOE CO ID:PAYPALEC77 WEB', 'ID:99 RANCH'],
      ['PAYPAL DES:INST XFER ID:TJMAXX INDN:JANE DOE CO ID:PAYPALSI77 WEB', 'ID:TJMAXX'],
      ['PAYPAL DES:INST XFER ID:F45 INDN:JANE DOE CO ID:PAYPALSI77 WEB', 'ID:F45'],
      ['PIER 1 800-245-4595 TX', 'PIER 1 TX'],
      ['FOREVER 21 800-966-1355 CA', 'FOREVER 21 CA'],
      ['CONTOSO ISD 2024-01-31 LUNCH', '2024-01-31'],
    ])('keeps the merchant part of %j', (description, kept) => {
      expect(apiDescription(description)).toContain(kept)
    })
    it.each([
      ['NORTHWIND LOAN 12-34-5678', /\d/],
      ['SORT CODE 20-00-00 ACC 12345678', /20-00/],
      ['PURCHASE VISA 1234 STARBUCKS', /1234/],
      ['DEBIT MASTERCARD 1234 CONTOSO', /1234/],
      ['CONTOSO AMEX *12345', /12345/],
      ['CONTOSO WATER DES:WEB PMTS ID:A1B2C3 INDN:JANE DOE CO ID:1234567890 WEB', /A1B2C3/],
    ])('strips the number in %j', (description, leak) => {
      expect(apiDescription(description)).not.toMatch(leak)
    })
    it('keeps a payee in BofA ID field, and years and pay periods', () => {
      expect(apiDescription('PAYPAL DES:ECHECK ID:1800FLOWERS INDN:JANE DOE CO ID:PAYPALEC77 WEB')).toContain('1800FLOWERS')
      expect(apiDescription('CONTOSO ISD 2024-25 ATHLETIC FEE')).toBe('CONTOSO ISD 2024-25 ATHLETIC FEE')
      expect(apiDescription('PAY PERIOD ENDING 0131')).toBe('PAY PERIOD ENDING 0131')
    })
  })
})
