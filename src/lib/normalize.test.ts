import { describe, it, expect } from 'vitest'
import { earlierVendorNames, normalizeVendorName, normalizeSource, isMerchantCredit } from './normalize'
import { classifyByMerchant } from './merchantLookup'
import { decodeEntities } from './htmlEntities'

describe('normalizeVendorName', () => {
  it('maps known merchants to canonical names', () => {
    expect(normalizeVendorName('NETFLIX.COM')).toBe('Netflix')
    expect(normalizeVendorName('STARBUCKS #12345')).toBe('Starbucks')
    expect(normalizeVendorName('WHOLEFDS MKT')).toBe('Whole Foods')
    expect(normalizeVendorName('TRADER JOES')).toBe("Trader Joe's")
    expect(normalizeVendorName('AMAZON.COM*2K7LQ')).toBe('Amazon')
    expect(normalizeVendorName('UBER * TRIP')).toBe('Uber')
    expect(normalizeVendorName('UBER EATS')).toBe('Uber Eats')
    expect(normalizeVendorName('SPOTIFY USA')).toBe('Spotify')
    expect(normalizeVendorName('DOORDASH*ORDER')).toBe('DoorDash')
    expect(normalizeVendorName('PG&E ELECTRIC')).toBe('PG&E')
  })

  it('strips trailing order IDs', () => {
    const result = normalizeVendorName('SOME STORE *8N3LQ7PK5')
    expect(result).not.toContain('8N3LQ7PK5')
  })

  it('strips store numbers', () => {
    const result = normalizeVendorName('CVS PHARMACY #00412')
    expect(result).toBe('CVS Pharmacy')
  })

  it('truncates descriptions longer than 28 characters', () => {
    const long = 'SOME VERY LONG UNKNOWN MERCHANT DESCRIPTION'
    const result = normalizeVendorName(long)
    expect(result.length).toBeLessThanOrEqual(31) // 28 + '…'
    expect(result).toContain('…')
  })

  it('returns short unknown descriptions unchanged', () => {
    expect(normalizeVendorName('SHORT DESC')).toBe('SHORT DESC')
  })

  it('collapses multiple spaces', () => {
    const result = normalizeVendorName('STORE   NAME')
    expect(result).toBe('STORE NAME')
  })
})

describe('normalizeVendorName agrees with classifyByMerchant on merchant identity', () => {
  // The two used to be backed by independent merchant knowledge bases (normalize.ts's own
  // 44-entry map vs. merchantLookup.ts's rule table) that could drift — e.g. classification
  // saying "Costco Gas" while the Sankey tooltip grouped it under a separate "Costco" bucket.
  // normalizeVendorName is now built directly on classifyByMerchant, so for any description
  // that resolves to a specific (non-generic) merchant rule, the display name must be that
  // same rule's name (modulo a "(...)" disambiguator meant only for developers, e.g.
  // "Uber (ride)" -> "Uber"). Generic keyword-rule matches are covered separately below —
  // they intentionally do NOT agree, since the rule name is a category signal, not an
  // identity (e.g. every restaurant matching "\bCAFE\b" is not "the same merchant").
  const descriptions = [
    'NETFLIX.COM',
    'STARBUCKS #12345',
    'WHOLEFDS MKT',
    "TRADER JOE'S #100 SF CA",
    'AMAZON.COM*2K7LQ',
    'UBER * TRIP',
    'UBER EATS',
    'SPOTIFY USA',
    'DOORDASH*ORDER',
    'PG&E ELECTRIC',
    'CVS PHARMACY #00412',
  ]

  it.each(descriptions)('"%s"', (description) => {
    const match = classifyByMerchant(description)
    expect(match).not.toBeNull()
    expect(match!.generic).toBe(false)
    const cleanedRuleName = match!.merchant.replace(/\s*\([^)]*\)\s*$/, '')
    expect(normalizeVendorName(description)).toBe(cleanedRuleName)
  })
})

describe('normalizeVendorName falls through to canonical text for generic keyword rules', () => {
  // Generic keyword rules (PR-2 §2.A — "Rent", "Medical Clinic", "Gym"…) are category
  // signals for classification, not merchant identities. Two different apartment
  // complexes or two different clinics must stay distinct vendors for recurring
  // detection (recurring.ts), one-time-merchant exclusion (budget.ts), and Sankey vendor
  // drill-downs — collapsing them into the rule name would merge unrelated merchants.
  it('does not use the generic rule name as the display label', () => {
    const rent = classifyByMerchant('RENT PAYMENT - OAKWOOD APTS')
    expect(rent?.generic).toBe(true)
    expect(normalizeVendorName('RENT PAYMENT - OAKWOOD APTS')).not.toBe('Rent')

    const gym = classifyByMerchant('GYM MEMBERSHIP')
    expect(gym?.generic).toBe(true)
    expect(normalizeVendorName('GYM MEMBERSHIP')).not.toBe('Gym')

    const clinic = classifyByMerchant('RIVERVIEW MEDICAL CLINIC #9012')
    expect(clinic?.generic).toBe(true)
    expect(normalizeVendorName('RIVERVIEW MEDICAL CLINIC #9012')).not.toBe('Medical Clinic')
  })

  it('keeps distinct merchants distinct even when they share a generic rule', () => {
    expect(normalizeVendorName('RENT PAYMENT - OAKWOOD APTS')).not.toBe(
      normalizeVendorName('RENT PAYMENT - MAPLE APTS'),
    )
    expect(normalizeVendorName('RIVERVIEW MEDICAL CLINIC #9012')).not.toBe(
      normalizeVendorName('DOCTORS MEDICAL GROUP'),
    )
  })
})

describe('normalizeSource', () => {
  it('identifies salary/payroll deposits', () => {
    expect(normalizeSource('ACME CORP PAYROLL')).toBe('Salary')
    expect(normalizeSource('DIRECT DEPOSIT - EMPLOYER')).toBe('Salary')
    expect(normalizeSource('ACH CREDIT SALARY')).toBe('Salary')
  })

  it('identifies interest income', () => {
    expect(normalizeSource('INTEREST PAYMENT')).toBe('Interest')
    expect(normalizeSource('SAVINGS INTEREST')).toBe('Interest')
  })

  it('identifies dividends', () => {
    expect(normalizeSource('DIVIDEND REINVESTMENT')).toBe('Dividends')
  })

  it('identifies peer transfers', () => {
    expect(normalizeSource('ZELLE FROM FRIEND')).toBe('Peer Transfer')
    expect(normalizeSource('VENMO PAYMENT')).toBe('Peer Transfer')
    expect(normalizeSource('PAYPAL TRANSFER')).toBe('Peer Transfer')
  })

  it('identifies refunds', () => {
    expect(normalizeSource('AMAZON REFUND')).toBe('Refunds')
    expect(normalizeSource('STORE RETURN')).toBe('Refunds')
  })

  it('truncates long unknown descriptions', () => {
    const long = 'SOME VERY LONG UNKNOWN INCOME SOURCE DESCRIPTION'
    const result = normalizeSource(long)
    expect(result.length).toBeLessThanOrEqual(33) // 30 + '…'
    expect(result).toContain('…')
  })

  it('returns short unknown descriptions unchanged', () => {
    expect(normalizeSource('MISC CREDIT')).toBe('MISC CREDIT')
  })
})

describe('isMerchantCredit — debit-only rules', () => {
  it('does not treat money back from a brokerage as a merchant refund', () => {
    expect(isMerchantCredit('FIDELITY INVESTMENTS ACH')).toBe(false)
    expect(isMerchantCredit('SCHWAB BROKERAGE MONEYLINK')).toBe(false)
  })
})

describe('normalizeVendorName — peer payments', () => {
  it('names the payee, not the app, so different people stay separate vendors', () => {
    const sitter = normalizeVendorName('ZELLE TO JANE SITTER')
    const landlord = normalizeVendorName('ZELLE TO OAKWOOD APTS RENT')
    expect(sitter).not.toBe(landlord)
    expect(sitter).not.toBe('Zelle')
  })

  it('groups peer payments by app and payee, not by their IDs and dates', () => {
    expect(normalizeVendorName('VENMO PAYMENT 1023456789 WEB ID: 3264681992')).toBe('Venmo')
    expect(normalizeVendorName('VENMO PAYMENT 1098765432 WEB ID: 3264681992')).toBe('Venmo')
    expect(normalizeVendorName('ZELLE TO JANE SITTER ON 01/10 REF # PP0ABC')).toBe('Zelle Jane Sitter')
    expect(normalizeVendorName('ZELLE TO JANE SITTER ON 02/10 REF # PP0XYZ')).toBe('Zelle Jane Sitter')
  })

  it('shows a payee whose surname is a brand under their name, not the brand', () => {
    expect(normalizeVendorName('ZELLE TO PARIS HILTON')).toBe('Zelle Paris Hilton')
  })

  it('shows a returned peer payment under the payee it undoes', () => {
    expect(normalizeVendorName('ZELLE PAYMENT RETURNED JANE DOE')).toBe(normalizeVendorName('ZELLE TO JANE DOE'))
  })

  it('stops the payee at an account word', () => {
    expect(normalizeVendorName('ZELLE TO ALEX DOE ACCT XXXX1234')).toBe(normalizeVendorName('ZELLE TO ALEX DOE'))
  })

  it('labels a payee the same however the bank spells the name', () => {
    expect(normalizeVendorName('ZELLE TO JOSÉ GARCÍA')).toBe(normalizeVendorName('ZELLE TO JOSE GARCIA'))
    expect(normalizeVendorName('Online Transfer to ALEX DOE via Zelle')).toBe(normalizeVendorName('ZELLE TO ALEX DOE'))
    expect(normalizeVendorName('ZELLE TO 张伟')).not.toBe(normalizeVendorName('ZELLE TO 李娜'))
  })
  it('labels a payee written in a script with marks, and drops posting words', () => {
    expect(normalizeVendorName('ZELLE TO राहुल शर्मा')).toBe('Zelle राहुल शर्मा')
    expect(normalizeVendorName('ZELLE DEBIT 2401051234 JANE DOE')).toBe(normalizeVendorName('ZELLE TO JANE DOE'))
    expect(normalizeVendorName('VENMO *JANE SITTER Visa Direct')).toBe(normalizeVendorName('VENMO TO JANE SITTER'))
    expect(normalizeVendorName('ZELLE PAYMENT RETURNED: JANE DOE')).toBe(normalizeVendorName('ZELLE TO JANE DOE'))
  })
  it('labels a card-rail return under its payee', () => {
    expect(normalizeVendorName('Cash App*JANE DOE RETURNED TO SENDER Oakland CA')).toBe(normalizeVendorName('CASH APP*JANE DOE'))
  })
  it("does not take an ACH line's holder name for the payee", () => {
    expect(normalizeVendorName('VENMO PAYMENT 230105 1023456789 ALEX DOE')).toBe(normalizeVendorName('VENMO PAYMENT'))
  })
})

describe('HTML entities in a description', () => {
  it('names a vendor with them decoded, before the name is shortened', () => {
    expect(normalizeVendorName('QWZX TOOLS &AMP; GARDEN')).toBe('QWZX TOOLS & GARDEN')
    expect(normalizeVendorName('PLRV&#39;S DELI')).toBe("PLRV'S DELI")
    // 31 characters as written, 27 once decoded: short enough to show whole
    expect(normalizeVendorName('QWZX HARDWARE &AMP; TOOL SUPPLY')).toBe('QWZX HARDWARE & TOOL SUPPLY')
  })

  it('reads a merchant credit through them', () => {
    expect(isMerchantCredit('M&amp;S REFUND')).toBe(true)
    expect(isMerchantCredit('M&S REFUND')).toBe(true)
  })

  it("keeps them in an income source's name, which a saved budget's income lines are matched by", () => {
    expect(normalizeSource('QWZX &AMP; CO')).toBe('QWZX &AMP; CO')
  })

  it("shortens an income source's name past the end of an entity the cut would split", () => {
    // The 28th character is the M of "&AMP;": the name keeps the whole entity, and shows decoded
    const source = normalizeSource('QWZX HARDWARE AND GARDEN &AMP; SONS LLC')
    expect(source).toBe('QWZX HARDWARE AND GARDEN &AMP;…')
    expect(decodeEntities(source)).toBe('QWZX HARDWARE AND GARDEN &…')
    // Ending with the entity, it is kept whole
    expect(normalizeSource('QWZX HARDWARE AND GARDEN &#39;')).toBe('QWZX HARDWARE AND GARDEN &#39;')
    // A cut that splits no entity stays at 28 characters
    expect(normalizeSource('QWZX &AMP; HARDWARE AND GARDEN SONS')).toBe('QWZX &AMP; HARDWARE AND GARD…')
    expect(normalizeSource('QWZX HARDWARE AND GARDEN SONS & CO')).toBe('QWZX HARDWARE AND GARDEN SON…')
  })
})

describe('normalizeVendorName — payment words before the store', () => {
  it('names a store paid by phone or through a channel as the store, and keeps the name it had before', () => {
    for (const description of ['APLPAY QWZX TOY BARN', 'GPAY QWZX TOY BARN', 'APPLE PAY QWZX TOY BARN', 'QWZX TOY BARN']) {
      expect(normalizeVendorName(description)).toBe('QWZX TOY BARN')
    }
    // The name before: with the wallet's word, which normalizeMerchant left on; POS DEBIT it took off
    expect(earlierVendorNames('APLPAY QWZX TOY BARN')).toEqual(['APLPAY QWZX TOY BARN'])
    expect(earlierVendorNames('POS DEBIT QWZX TOY BARN')).toEqual(['QWZX TOY BARN'])
    // Words that are a payee or a store, not how it was paid, stay: no name before
    expect(normalizeVendorName('DR SOMEONE MD OFFICE')).toBe('DR SOMEONE MD OFFICE')
    expect(earlierVendorNames('DR SOMEONE MD OFFICE')).toEqual([])
    expect(earlierVendorNames('QWZX TOY BARN')).toEqual([])
  })

  it('names a store the same with a colon or a hyphen after its channel words, and keeps each name it had before', () => {
    for (const description of [
      'ACH Debit: QWZX ACADEMY ES12345 - DONATION', 'ACH Debit QWZX ACADEMY ES12345 - DONATION', 'Debit: QWZX ACADEMY ES12345 - DONATION',
    ]) {
      expect(normalizeVendorName(description), description).toBe('QWZX ACADEMY ES12345 - DONAT…')
    }
    // With every word on, then with only "ACH" off: the names it had before, which budget line types were kept by
    expect(earlierVendorNames('ACH Debit: QWZX ACADEMY ES12345 - DONATION')).toEqual(['ACH DEBIT: QWZX ACADEMY ES12…', 'DEBIT: QWZX ACADEMY ES12345 …'])
    expect(earlierVendorNames('ACH Debit QWZX ACADEMY ES12345 - DONATION')).toEqual(['ACH DEBIT QWZX ACADEMY ES123…'])
  })
})

