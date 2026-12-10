import { describe, it, expect } from 'vitest'
import {
  classifyByMerchant,
  stripProcessorPrefix,
  isKnownMerchant,
  ALL_RULES,
  PROCESSOR_PREFIXES,
} from './merchantLookup'
import { SUBCATEGORY_TAXONOMY } from './categorize'

// ---------------------------------------------------------------------------
// Processor prefix stripping
// ---------------------------------------------------------------------------

describe('stripProcessorPrefix', () => {
  it('strips Square prefix', () => {
    expect(stripProcessorPrefix('SQ *BLUE BOTTLE COFFEE')).toBe('BLUE BOTTLE COFFEE')
  })

  it('strips Toast prefix', () => {
    expect(stripProcessorPrefix('TST* SWEETGREEN #1234')).toBe('SWEETGREEN #1234')
    expect(stripProcessorPrefix('TST *SWEETGREEN #1234')).toBe('SWEETGREEN #1234')
  })

  it('strips PayPal prefix', () => {
    expect(stripProcessorPrefix('PAYPAL *ETSY')).toBe('ETSY')
  })

  it('strips Apple prefix', () => {
    expect(stripProcessorPrefix('APL* ITUNES.COM/BILL')).toBe('ITUNES.COM/BILL')
  })

  it('strips Shopify prefix', () => {
    expect(stripProcessorPrefix('SP *MYSTORE')).toBe('MYSTORE')
  })

  it('strips Google prefix', () => {
    expect(stripProcessorPrefix('GOOGLE *YOUTUBE PREMIUM')).toBe('YOUTUBE PREMIUM')
  })

  it('strips DoorDash prefix', () => {
    expect(stripProcessorPrefix('DD *DOORDASH DASHPASS')).toBe('DOORDASH DASHPASS')
  })

  it('leaves unknown prefixes alone', () => {
    expect(stripProcessorPrefix('RANDOM MERCHANT')).toBe('RANDOM MERCHANT')
  })
})

// ---------------------------------------------------------------------------
// Real-world bank statement descriptions
// ---------------------------------------------------------------------------

describe('classifyByMerchant — real-world bank statement strings', () => {
  // --- Groceries ---
  const groceryTests: [string, string, string][] = [
    ['WAL-MART #1234 AUSTIN TX', 'Groceries', 'Supermarket'],
    ['WALMART SUPERCENTER #5678', 'Groceries', 'Supermarket'],
    ['KROGER #12345 COLUMBUS OH', 'Groceries', 'Supermarket'],
    ['SAFEWAY #0123 SAN FRANC', 'Groceries', 'Supermarket'],
    ['ALBERTSONS #4321', 'Groceries', 'Supermarket'],
    ['PUBLIX #1200 ATLANTA GA', 'Groceries', 'Supermarket'],
    ['H-E-B #456 AUSTIN TX', 'Groceries', 'Supermarket'],
    ['ALDI 68012 CHICAGO IL', 'Groceries', 'Supermarket'],
    ['TRADER JOE\'S #100 SF CA', 'Groceries', 'Specialty Food'],
    ['WHOLEFDS MKT 10234', 'Groceries', 'Specialty Food'],
    ['WHOLE FOODS MARKET #100', 'Groceries', 'Specialty Food'],
    ['SPROUTS FARMERS MARKET', 'Groceries', 'Specialty Food'],
    ['COSTCO WHSE #1234', 'Groceries', 'Warehouse Club'],
    ['SAM\'S CLUB #6789', 'Groceries', 'Warehouse Club'],
    ['BJ\'S WHOLESALE #123', 'Groceries', 'Warehouse Club'],
    ['INSTACART', 'Groceries', 'Grocery Delivery'],
    ['AMZN FRESH US', 'Groceries', 'Grocery Delivery'],
    ['TESCO STORES 1234', 'Groceries', 'Supermarket'],
    ['SAINSBURY\'S S/MKT', 'Groceries', 'Supermarket'],
    ['ASDA STORES', 'Groceries', 'Supermarket'],
    ['WAITROSE & PARTNERS', 'Groceries', 'Specialty Food'],
    ['M&S SIMPLY FOOD', 'Groceries', 'Specialty Food'],
    ['OCADO.COM', 'Groceries', 'Grocery Delivery'],
  ]

  it.each(groceryTests)('"%s" → %s / %s', (desc, category, subcategory) => {
    const result = classifyByMerchant(desc)
    expect(result).not.toBeNull()
    expect(result!.category).toBe(category)
    expect(result!.subcategory).toBe(subcategory)
  })

  // --- Dining ---
  const diningTests: [string, string, string][] = [
    ['STARBUCKS #12345', 'Dining', 'Coffee Shop'],
    ['DUNKIN #345678 NEW YORK', 'Dining', 'Coffee Shop'],
    ['PEET\'S COFFEE & TEA', 'Dining', 'Coffee Shop'],
    ['BLUE BOTTLE COFFEE', 'Dining', 'Coffee Shop'],
    ['COSTA COFFEE LTD', 'Dining', 'Coffee Shop'],
    ['PRET A MANGER LONDON', 'Dining', 'Coffee Shop'],
    ['MCDONALD\'S F12345', 'Dining', 'Fast Food'],
    ['CHICK-FIL-A #01234', 'Dining', 'Fast Food'],
    ['CHIPOTLE 1234', 'Dining', 'Fast Food'],
    ['TACO BELL #01234', 'Dining', 'Fast Food'],
    ['WENDY\'S #1234', 'Dining', 'Fast Food'],
    ['BURGER KING #9876', 'Dining', 'Fast Food'],
    ['SUBWAY 12345', 'Dining', 'Fast Food'],
    ['PANERA BREAD #1234', 'Dining', 'Fast Food'],
    ['SWEETGREEN TRIBECA', 'Dining', 'Fast Food'],
    ['FIVE GUYS 1234', 'Dining', 'Fast Food'],
    ['IN-N-OUT BURGER #12', 'Dining', 'Fast Food'],
    ['SHAKE SHACK #123', 'Dining', 'Fast Food'],
    ['GREGGS PLC', 'Dining', 'Fast Food'],
    ['OLIVE GARDEN #1234', 'Dining', 'Restaurant'],
    ['DOORDASH*DASHPASS', 'Dining', 'Food Delivery'],
    ['GRUBHUB ORDER #1234', 'Dining', 'Food Delivery'],
    ['UBER EATS PENDING', 'Dining', 'Food Delivery'],
    ['UBER *EATS', 'Dining', 'Food Delivery'],
    ['UBER* EATS PENDING', 'Dining', 'Food Delivery'],
    ['UBEREATS', 'Dining', 'Food Delivery'],
    ['UBER EATS*PIZZA DELIVERY', 'Dining', 'Food Delivery'],
    ['UBER*EATS PENDING', 'Dining', 'Food Delivery'],
    ['UBER CANADA/UBEREATS TORONTO', 'Dining', 'Food Delivery'],
    ['DELIVEROO.COM', 'Dining', 'Food Delivery'],
    ['JUST EAT', 'Dining', 'Food Delivery'],
    ['DOMINO\'S PIZZA #1234', 'Dining', 'Fast Food'],
  ]

  it.each(diningTests)('"%s" → %s / %s', (desc, category, subcategory) => {
    const result = classifyByMerchant(desc)
    expect(result).not.toBeNull()
    expect(result!.category).toBe(category)
    expect(result!.subcategory).toBe(subcategory)
  })

  // --- Transport ---
  const transportTests: [string, string, string][] = [
    ['SHELL OIL 57442345123', 'Transport', 'Gas Station'],
    ['CHEVRON 0012345', 'Transport', 'Gas Station'],
    ['EXXON MOBIL 12345', 'Transport', 'Gas Station'],
    ['BP#1234567 HOUSTON TX', 'Transport', 'Gas Station'],
    ['COSTCO GAS #1234', 'Transport', 'Gas Station'],
    ['SPEEDWAY 01234', 'Transport', 'Gas Station'],
    ['WAWA 0123', 'Transport', 'Gas Station'],
    ['UBER *TRIP HELP.UBER.C', 'Transport', 'Rideshare'],
    ['UBER BV AMSTERDAM', 'Transport', 'Rideshare'],
    ['UBER *TRIP', 'Transport', 'Rideshare'],
    ['UBER* PENDING', 'Transport', 'Rideshare'],
    // "EAT" inside a city's name isn't Uber Eats
    ['UBER PENDING SEATTLE WA', 'Transport', 'Rideshare'],
    ['LYFT *RIDE 123456', 'Transport', 'Rideshare'],
    ['TFL.GOV.UK/CP', 'Transport', 'Public Transit'],
    ['CONTACTLESS TFL', 'Transport', 'Public Transit'],
    ['GEICO *AUTO', 'Transport', 'Auto Insurance'],
    ['STATE FARM INSURANCE', 'Transport', 'Auto Insurance'],
    ['PROGRESSIVE INS', 'Transport', 'Auto Insurance'],
    ['PARKMOBILE *PARKING', 'Transport', 'Parking'],
    ['CHARGEPOINT STATION', 'Transport', 'Gas Station'],
  ]

  it.each(transportTests)('"%s" → %s / %s', (desc, category, subcategory) => {
    const result = classifyByMerchant(desc)
    expect(result).not.toBeNull()
    expect(result!.category).toBe(category)
    expect(result!.subcategory).toBe(subcategory)
  })

  // --- Shopping ---
  const shoppingTests: [string, string, string][] = [
    ['AMZN MKTP US*2K7LQ8PK5', 'Shopping', 'Online Retail'],
    ['AMAZON.COM*AB12CD34E', 'Shopping', 'Online Retail'],
    ['TARGET #1234', 'Shopping', 'Department Store'],
    ['BEST BUY #1234', 'Shopping', 'Electronics'],
    ['HOME DEPOT #1234', 'Shopping', 'Department Store'],
    ['LOWES #1234', 'Shopping', 'Department Store'],
    ['MACY\'S EAST #1234', 'Shopping', 'Department Store'],
    ['NORDSTROM #123', 'Shopping', 'Department Store'],
    ['TJ MAXX #1234', 'Shopping', 'Clothing'],
    ['MARSHALLS #1234', 'Shopping', 'Clothing'],
    ['ROSS STORES #1234', 'Shopping', 'Clothing'],
    ['IKEA EAST PALO ALTO', 'Shopping', 'Department Store'],
    ['SEPHORA #1234', 'Shopping', 'Department Store'],
    ['TEMU.COM', 'Shopping', 'Online Retail'],
    ['JOHN LEWIS LONDON', 'Shopping', 'Department Store'],
    ['CURRYS PC WORLD', 'Shopping', 'Electronics'],
    // Pet stores are no Shopping subcategory, so they take the category's own name
    ['PETSMART GROOMING #0712', 'Shopping', 'Shopping'],
    ['PETSMART #0456', 'Shopping', 'Shopping'],
    ['PETCO 1234', 'Shopping', 'Shopping'],
    ['PETCO ANIMAL SUPPLIES #789', 'Shopping', 'Shopping'],
    ['CHEWY.COM', 'Shopping', 'Online Retail'],
    ['PETCO.COM 877-738-6742', 'Shopping', 'Online Retail'],
    ['PETSMART.COM', 'Shopping', 'Online Retail'],
  ]

  it.each(shoppingTests)('"%s" → %s / %s', (desc, category, subcategory) => {
    const result = classifyByMerchant(desc)
    expect(result).not.toBeNull()
    expect(result!.category).toBe(category)
    expect(result!.subcategory).toBe(subcategory)
  })

  // --- Subscriptions ---
  const subscriptionTests: [string, string, string][] = [
    ['NETFLIX.COM', 'Subscriptions', 'Streaming'],
    ['SPOTIFY USA', 'Subscriptions', 'Streaming'],
    ['HULU 123456789', 'Subscriptions', 'Streaming'],
    ['DISNEY PLUS', 'Subscriptions', 'Streaming'],
    ['HBO MAX', 'Subscriptions', 'Streaming'],
    ['APL* ITUNES.COM/BILL', 'Subscriptions', 'Software/SaaS'],
    ['APPLE.COM/BILL', 'Subscriptions', 'Software/SaaS'],
    ['ADOBE *CREATIVE CLD', 'Subscriptions', 'Software/SaaS'],
    ['MICROSOFT *OFFICE 365', 'Subscriptions', 'Software/SaaS'],
    ['ZOOM.US 888-799-9666', 'Subscriptions', 'Software/SaaS'],
    ['NYTIMES*DIGITAL', 'Subscriptions', 'News/Media'],
    ['GOOGLE ONE', 'Subscriptions', 'Cloud Storage'],
    ['AMZN PRIME US', 'Subscriptions', 'Streaming'],
    ['DROPBOX*PLUS', 'Subscriptions', 'Cloud Storage'],
    ['OPENAI *CHATGPT PLUS', 'Subscriptions', 'Software/SaaS'],
    ['ANTHROPIC API', 'Subscriptions', 'Software/SaaS'],
    ['YOUTUBE PREMIUM', 'Subscriptions', 'Streaming'],
    ['PATREON* MEMBERSHIP', 'Subscriptions', 'News/Media'],
  ]

  it.each(subscriptionTests)('"%s" → %s / %s', (desc, category, subcategory) => {
    const result = classifyByMerchant(desc)
    expect(result).not.toBeNull()
    expect(result!.category).toBe(category)
    expect(result!.subcategory).toBe(subcategory)
  })

  // --- Entertainment ---
  const entertainmentTests: [string, string, string][] = [
    ['AMC THEATRES #123', 'Entertainment', 'Movies/Theater'],
    ['TICKETMASTER', 'Entertainment', 'Concert/Event'],
    ['STEAM PURCHASE', 'Entertainment', 'Gaming'],
    ['PLAYSTATION NETWORK', 'Entertainment', 'Gaming'],
    ['TOTAL WINE & MORE #1234', 'Entertainment', 'Nightlife'],
  ]

  it.each(entertainmentTests)('"%s" → %s / %s', (desc, category, subcategory) => {
    const result = classifyByMerchant(desc)
    expect(result).not.toBeNull()
    expect(result!.category).toBe(category)
    expect(result!.subcategory).toBe(subcategory)
  })

  // --- Health ---
  const healthTests: [string, string, string][] = [
    ['CVS/PHARMACY #1234', 'Health', 'Pharmacy'],
    ['WALGREENS #12345', 'Health', 'Pharmacy'],
    ['RITE AID #1234', 'Health', 'Pharmacy'],
    ['EQUINOX #1234', 'Health', 'Gym'],
    ['PLANET FITNESS #1234', 'Health', 'Gym'],
    ['ORANGETHEORY FITNESS', 'Health', 'Gym'],
    ['CROSSFIT GYM', 'Health', 'Gym'],
    ['PELOTON *SUBSCRIPTION', 'Health', 'Gym'],
    ['BOOTS UK LTD', 'Health', 'Pharmacy'],
    ['PUREGYM LTD', 'Health', 'Gym'],
  ]

  it.each(healthTests)('"%s" → %s / %s', (desc, category, subcategory) => {
    const result = classifyByMerchant(desc)
    expect(result).not.toBeNull()
    expect(result!.category).toBe(category)
    expect(result!.subcategory).toBe(subcategory)
  })

  // --- Travel ---
  const travelTests: [string, string, string][] = [
    ['DELTA AIR LINES', 'Travel', 'Flight'],
    ['AMERICAN AIRLINES', 'Travel', 'Flight'],
    ['UNITED AIRLINES', 'Travel', 'Flight'],
    ['SOUTHWEST AIR', 'Travel', 'Flight'],
    ['MARRIOTT HOTEL #1234', 'Travel', 'Hotel'],
    ['HILTON GARDEN INN', 'Travel', 'Hotel'],
    ['AIRBNB *HM1234567', 'Travel', 'Vacation Rental'],
    ['BOOKING.COM', 'Travel', 'Hotel'],
    ['HERTZ RENT A CAR', 'Travel', 'Car Rental'],
    ['TURO TRIP', 'Travel', 'Car Rental'],
    ['RYANAIR', 'Travel', 'Flight'],
    ['EASYJET', 'Travel', 'Flight'],
    ['PREMIER INN', 'Travel', 'Hotel'],
    ['TRAVELODGE HOTELS', 'Travel', 'Hotel'],
  ]

  it.each(travelTests)('"%s" → %s / %s', (desc, category, subcategory) => {
    const result = classifyByMerchant(desc)
    expect(result).not.toBeNull()
    expect(result!.category).toBe(category)
    expect(result!.subcategory).toBe(subcategory)
  })

  // --- Housing ---
  const housingTests: [string, string, string][] = [
    ['PG&E DES:UTIL PMT', 'Housing', 'Utilities'],
    ['CON EDISON CO OF NY', 'Housing', 'Utilities'],
    ['COMCAST CABLE COMM', 'Housing', 'Internet/Cable'],
    ['XFINITY MOBILE', 'Housing', 'Internet/Cable'],
    ['SPECTRUM 877-7488496', 'Housing', 'Internet/Cable'],
    ['T-MOBILE PAYMENT', 'Housing', 'Phone Bill'],
    ['VERIZON WIRELESS', 'Housing', 'Phone Bill'],
    ['BRITISH GAS', 'Housing', 'Utilities'],
    ['OCTOPUS ENERGY', 'Housing', 'Utilities'],
    ['VIRGIN MEDIA', 'Housing', 'Internet/Cable'],
    ['SKY UK LTD SUBS', 'Housing', 'Internet/Cable'],
    ['VODAFONE UK', 'Housing', 'Phone Bill'],
  ]

  it.each(housingTests)('"%s" → %s / %s', (desc, category, subcategory) => {
    const result = classifyByMerchant(desc)
    expect(result).not.toBeNull()
    expect(result!.category).toBe(category)
    expect(result!.subcategory).toBe(subcategory)
  })

  // --- Transfer ---
  const transferTests: [string, string, string][] = [
    ['VENMO PAYMENT', 'Transfer', 'Transfer'],
    ['ZELLE TO JOHN DOE', 'Transfer', 'Transfer'],
    ['CASH APP*JOHN', 'Transfer', 'Transfer'],
  ]

  it.each(transferTests)('"%s" → %s / %s', (desc, category, subcategory) => {
    const result = classifyByMerchant(desc)
    expect(result).not.toBeNull()
    expect(result!.category).toBe(category)
    expect(result!.subcategory).toBe(subcategory)
  })

  // --- Income ---
  const incomeTests: [string, string, string][] = [
    ['DIRECT DEPOSIT ACME CORP', 'Income', 'Payroll'],
    ['ADP PAYROLL', 'Income', 'Payroll'],
    ['GUSTO PAYROLL', 'Income', 'Payroll'],
    ['INTEREST PAYMENT', 'Income', 'Interest'],
    ['IRS TREAS 310 TAX REF', 'Income', 'Tax Refund'],
  ]

  it.each(incomeTests)('"%s" → %s / %s', (desc, category, subcategory) => {
    const result = classifyByMerchant(desc)
    expect(result).not.toBeNull()
    expect(result!.category).toBe(category)
    expect(result!.subcategory).toBe(subcategory)
  })
})

// ---------------------------------------------------------------------------
// Processor prefix + merchant match (two-step matching)
// ---------------------------------------------------------------------------

describe('classifyByMerchant — processor prefix stripping', () => {
  it('matches Square + merchant', () => {
    const result = classifyByMerchant('SQ *BLUE BOTTLE COFFEE SF')
    expect(result).not.toBeNull()
    expect(result!.category).toBe('Dining')
    expect(result!.subcategory).toBe('Coffee Shop')
  })

  it('matches Toast + merchant', () => {
    const result = classifyByMerchant('TST* SWEETGREEN #1234')
    expect(result).not.toBeNull()
    expect(result!.category).toBe('Dining')
    expect(result!.subcategory).toBe('Fast Food')
  })

  it('matches PayPal + merchant', () => {
    const result = classifyByMerchant('PAYPAL *SPOTIFY')
    expect(result).not.toBeNull()
    expect(result!.category).toBe('Subscriptions')
    expect(result!.subcategory).toBe('Streaming')
  })
})

// ---------------------------------------------------------------------------
// Edge cases
// ---------------------------------------------------------------------------

describe('classifyByMerchant — edge cases', () => {
  it('returns null for empty string', () => {
    expect(classifyByMerchant('')).toBeNull()
  })

  it('returns null for unrecognized merchant', () => {
    expect(classifyByMerchant('XYZZY UNKNOWN MERCHANT 12345')).toBeNull()
  })

  it('is case-insensitive', () => {
    const lower = classifyByMerchant('netflix.com')
    const upper = classifyByMerchant('NETFLIX.COM')
    const mixed = classifyByMerchant('Netflix.Com')
    expect(lower).toEqual(upper)
    expect(lower).toEqual(mixed)
  })

  it('handles extra whitespace', () => {
    const result = classifyByMerchant('  STARBUCKS #12345  ')
    expect(result).not.toBeNull()
    expect(result!.category).toBe('Dining')
  })
})

// ---------------------------------------------------------------------------
// isKnownMerchant
// ---------------------------------------------------------------------------

describe('isKnownMerchant', () => {
  it('returns true for known merchants', () => {
    expect(isKnownMerchant('NETFLIX.COM')).toBe(true)
    expect(isKnownMerchant('WALMART #1234')).toBe(true)
  })

  it('returns false for unknown merchants', () => {
    expect(isKnownMerchant('TOTALLY UNKNOWN BUSINESS')).toBe(false)
  })
})

// ---------------------------------------------------------------------------
// Rule coverage sanity check
// ---------------------------------------------------------------------------

describe('rule coverage', () => {
  it('has at least 200 merchant rules', () => {
    expect(ALL_RULES.length).toBeGreaterThanOrEqual(200)
  })

  it('has processor prefix patterns', () => {
    expect(PROCESSOR_PREFIXES.length).toBeGreaterThanOrEqual(10)
  })

  it('classifies childcare chain daycare centers', () => {
    expect(classifyByMerchant('BRIGHT HORIZONS CHILDCARE')?.category).toBe('Childcare')
    expect(classifyByMerchant('KINDERCARE LEARNING CTR')?.category).toBe('Childcare')
    expect(classifyByMerchant('THE GODDARD SCHOOL #123')?.category).toBe('Childcare')
    expect(classifyByMerchant('PRIMROSE SCHOOL OF OAK')?.category).toBe('Childcare')
    expect(classifyByMerchant('LA PETITE ACADEMY')?.category).toBe('Childcare')
    expect(classifyByMerchant('KIDDIE ACADEMY #456')?.category).toBe('Childcare')
  })

  it('classifies generic childcare descriptions', () => {
    expect(classifyByMerchant('SUNSHINE DAYCARE')?.category).toBe('Childcare')
    expect(classifyByMerchant('ABC CHILD CARE CENTER')?.category).toBe('Childcare')
    expect(classifyByMerchant('LITTLE STARS PRESCHOOL')?.category).toBe('Childcare')
    expect(classifyByMerchant('SUMMER CAMP REGISTRATION')?.category).toBe('Childcare')
    expect(classifyByMerchant('AFTER SCHOOL PROGRAM')?.category).toBe('Childcare')
    expect(classifyByMerchant('MONTESSORI ACADEMY')?.category).toBe('Childcare')
  })

  it('classifies education merchants', () => {
    expect(classifyByMerchant('NAVIENT STUDENT LOAN')?.category).toBe('Education')
    expect(classifyByMerchant('NELNET PAYMENT')?.category).toBe('Education')
    expect(classifyByMerchant('KUMON MATH CENTER')?.category).toBe('Education')
    expect(classifyByMerchant('COURSERA INC')?.category).toBe('Education')
    expect(classifyByMerchant('UDEMY ONLINE COURSE')?.category).toBe('Education')
    expect(classifyByMerchant('KAPLAN TEST PREP')?.category).toBe('Education')
    expect(classifyByMerchant('COLLEGE BOARD SAT')?.category).toBe('Education')
    expect(classifyByMerchant('TUITION PAYMENT')?.category).toBe('Education')
    expect(classifyByMerchant('PRINCETON REVIEW')?.category).toBe('Education')
    expect(classifyByMerchant('MOHELA STUDENT')?.category).toBe('Education')
  })

  it('all rules have valid categories', () => {
    const validCategories = new Set([
      'Income', 'Housing', 'Childcare', 'Education', 'Groceries', 'Dining', 'Transport', 'Travel',
      'Shopping', 'Entertainment', 'Health', 'Subscriptions', 'Transfer', 'Other',
    ])
    for (const rule of ALL_RULES) {
      expect(validCategories.has(rule.category)).toBe(true)
    }
  })
})

describe('classifyByMerchant — bills, card payments and peer payments', () => {
  it.each([
    ['ZELLE*JANE SITTER', 'debit', 'Other', 'Peer Payment'],
    ['VENMO PAYMENT 1024', 'debit', 'Other', 'Peer Payment'],
    ['CASH APP*SAM', 'debit', 'Other', 'Peer Payment'],
    ['ZELLE FROM SAM', 'credit', 'Transfer', 'Transfer'],
    ['VENMO CASHOUT', 'credit', 'Transfer', 'Transfer'],
  ] as const)('a peer payment %j as a %s is %s', (description, type, category, subcategory) => {
    expect(classifyByMerchant(description, type)).toMatchObject({ category, subcategory })
  })

  it.each([
    'NORTHWIND CREDIT CRD AUTOPAY',
    'AMEX EPAYMENT ACH PMT',
    'AMERICAN EXPRESS ACH PMT',
    'CAPITAL ONE CRCARDPMT',
    'DISCOVER E-PAYMENT',
    'CARDMEMBER SERV WEB PYMT',
    'CREDIT CARD PAYMENT',
    'ACH PMT AMEX',
    'CITI AUTOPAY PAYMENT',
    'WELLS FARGO CARD CCPYMT',
    'BARCLAYCARD US CREDITCARD',
  ])('an unpaired card payment %j from a bank account stays visible as spending', (description) => {
    expect(classifyByMerchant(description, 'debit')).toMatchObject({ category: 'Other', subcategory: 'Card Payment' })
  })

  it('no longer files every ACH debit or ACH payment as a Transfer', () => {
    expect(classifyByMerchant('ACH DEBIT NORTHWIND HOME LOAN', 'debit')?.category).toBe('Housing')
    expect(classifyByMerchant('CITY UTILITIES ACH PMT', 'debit')?.category).not.toBe('Transfer')
    expect(classifyByMerchant('ACH TRANSFER TO SAVINGS', 'debit')?.category).toBe('Transfer')
  })

  it.each([
    'CHASE HOME MORTGAGE PMT',
    'ROCKET MORTGAGE ACH DEBIT',
    'MR COOPER WEB PMT',
    'PENNYMAC CASH MGMT',
    'SHELLPOINT MTG SVC',
    'LOANCARE PAYMENT',
    'NORTHWIND MTG PYMT',
  ])('classifies the mortgage payment %j as Housing', (description) => {
    expect(classifyByMerchant(description, 'debit')).toMatchObject({ category: 'Housing', subcategory: 'Rent/Mortgage' })
  })

  it.each(['FACTS MGMT CO', 'SMART TUITION ACH DEBIT', 'NORTHWIND ACADEMY TUITION'])(
    'classifies the tuition payment %j as Education',
    (description) => {
      expect(classifyByMerchant(description, 'debit')).toMatchObject({ category: 'Education', subcategory: 'Tuition' })
    },
  )

  it('treats money into a brokerage as a transfer, and money out of one as not', () => {
    expect(classifyByMerchant('VANGUARD BUY INVESTMENT', 'debit')?.category).toBe('Transfer')
    expect(classifyByMerchant('ACH DEBIT WEALTHFRONT', 'debit')?.category).toBe('Transfer')
    expect(classifyByMerchant('FIDELITY NETBENEFITS RSU SALE', 'credit')?.category).not.toBe('Transfer')
  })

  it.each([
    'FIDELITY & GUARANTY LIFE INS PREM',
    'MERRILL GARDENS RENT',
    'FIDELITY NATIONAL TITLE',
    'ACORNS SUBSCRIPTION FEE',
    'VANGUARD CLEANING SYSTEMS',
    'MERRILL GARDENS ACH DEBIT',
    'VANGUARD CLEANING SYSTEMS ACH PMT',
    'SCHWAB BANK MORTGAGE ACH',
    'B&E TRADE SUPPLY',
    'FIDELITY CHARITABLE CONTRIBUTION',
    'SCHWAB CHARITABLE CONTRIB',
    'VANGUARD CHARITABLE TRANSFER',
  ])('does not mistake %j for a brokerage contribution', (description) => {
    expect(classifyByMerchant(description, 'debit')?.category).not.toBe('Transfer')
  })

  it.each(['ETRADE CLEARING DES:ACH', 'E*TRADE ACH TRANSFER', 'SCHWAB BROKERAGE MONEYLINK', 'FIDELITY INVESTMENTS ACH'])(
    'treats %j as money into a brokerage',
    (description) => {
      expect(classifyByMerchant(description, 'debit')?.category).toBe('Transfer')
    },
  )

  it('lets a Housing rule claim a rent or mortgage paid by Zelle', () => {
    expect(classifyByMerchant('ZELLE PAYMENT TO NORTHWIND MORTGAGE', 'debit')).toMatchObject({ category: 'Housing', subcategory: 'Rent/Mortgage' })
    expect(classifyByMerchant('ZELLE TO OAKWOOD APTS RENT', 'debit')).toMatchObject({ category: 'Housing', subcategory: 'Rent' })
  })

  it('does not file money in from a mortgage servicer as a mortgage payment', () => {
    for (const description of ['MORTGAGE ESCROW REFUND', 'ROCKET MORTGAGE', 'MR COOPER ESCROW REFUND']) {
      expect(classifyByMerchant(description, 'credit')?.subcategory).not.toBe('Rent/Mortgage')
    }
  })

  it('keeps a USAA insurance autopay as auto insurance, not a card payment', () => {
    expect(classifyByMerchant('USAA P&C AUTOPAY', 'debit')).toMatchObject({ category: 'Transport', subcategory: 'Auto Insurance' })
  })

  it.each(['ZELLE TO JOHN SMITH ACH TRANSFER', 'VENMO WIRE TRANSFER', 'ZELLE TRANSFER TO SAVINGS ALEX'])(
    'keeps the transfer-worded peer payment %j sent as spending',
    (description) => {
      expect(classifyByMerchant(description, 'debit')).toMatchObject({ category: 'Other', subcategory: 'Peer Payment' })
    },
  )

  it('does not read "CASH APPLIED" as Cash App', () => {
    expect(classifyByMerchant('PAYMENT CASH APPLIED', 'credit')?.merchant).not.toBe('Cash App')
    expect(classifyByMerchant('CASH APPLICATION FEE', 'debit')?.subcategory).not.toBe('Peer Payment')
  })

  it('uses the subcategory names Claude is given, so offline and Claude answers share a node', () => {
    for (const rule of ALL_RULES.filter((r) => ['Peer Payment', 'Card Payment'].includes(r.name) || r.subcategory === 'Rent/Mortgage')) {
      expect(SUBCATEGORY_TAXONOMY[rule.category]).toContain(rule.subcategory)
    }
  })

  it.each(['VENMO *ADDFUNDS', 'CASH APP*ADD CASH'])('treats the top-up %j as a transfer', (description) => {
    expect(classifyByMerchant(description, 'debit')?.category).toBe('Transfer')
  })

  it.each(['ONLINE ACH DEBIT EXT ACCT 1234', 'ACH DEBIT TO SAVINGS', 'ACH DEBIT NORTHWIND SAVINGS ACCT XXXX1234'])(
    'keeps an ACH debit to an account of your own, %j, a transfer',
    (description) => {
      expect(classifyByMerchant(description, 'debit')?.category).toBe('Transfer')
    },
  )

  it.each(['ACH DEBIT PEOPLES SAVINGS', 'ACH DEBIT SCHWAB BROKERAGE FEE', 'ACH PMT ACME FREIGHT BROKERAGE', 'ACH DEBIT SCHOLARSHARE 529 COLLEGE SAVINGS'])(
    "leaves %j visible: a thrift's name, a fee or a 529 plan, not an account of your own",
    (description) => {
      expect(classifyByMerchant(description, 'debit')?.category).not.toBe('Transfer')
    },
  )

  it.each(['ACH DEBIT NORTHWIND INS', 'ACH DEBIT CITY WATER UTIL'])('leaves the ACH bill %j alone', (description) => {
    expect(classifyByMerchant(description, 'debit')?.category).not.toBe('Transfer')
  })

  it.each(['VANGUARD 529 PLAN CONTRIB', 'FIDELITY 529 COLLEGE', 'FIDELITY INVESTIGATIONS LLC'])(
    'does not file %j as a brokerage transfer',
    (description) => {
      expect(classifyByMerchant(description, 'debit')?.category).not.toBe('Transfer')
    },
  )

  it('files a Zelle to a payee named like an issuer as a peer payment, and a Venmo card payment as a card payment', () => {
    expect(classifyByMerchant('Zelle payment to Citi Garcia JPM99', 'debit')?.subcategory).toBe('Peer Payment')
    expect(classifyByMerchant('VENMO CREDIT CARD PMT', 'debit')?.subcategory).toBe('Card Payment')
  })

  it.each(['ACH DEBIT FIRST SAVINGS BANK AUTO PMT', 'ACH PMT WASHINGTON SAVINGS BANK', 'ACH DEBIT SAV-ON DRUGS'])(
    'does not read %j as a move to your own savings',
    (description) => {
      expect(classifyByMerchant(description, 'debit')?.category).not.toBe('Transfer')
    },
  )

  it('files a returned peer payment with the payments it undoes', () => {
    expect(classifyByMerchant('ZELLE PAYMENT RETURNED JANE DOE', 'credit')).toMatchObject({ category: 'Other', subcategory: 'Peer Payment' })
    expect(classifyByMerchant('ZELLE CHARGEBACK JANE DOE', 'credit')).toMatchObject({ category: 'Other', subcategory: 'Peer Payment' })
  })

  it('lets the property tax and donation rules see a peer payment first', () => {
    expect(classifyByMerchant('ZELLE TO COUNTY PROPERTY TAX', 'debit')?.subcategory).toBe('Property Tax')
    expect(classifyByMerchant('VENMO DONATION CHARITY', 'debit')?.subcategory).toBe('Donation')
  })

  it('files a peer payment with card wording in its memo as a peer payment', () => {
    expect(classifyByMerchant('ZELLE TO JANE DOE FOR CARD PMT', 'debit')?.subcategory).toBe('Peer Payment')
    expect(classifyByMerchant('VENMO CREDIT CARD PMT', 'debit')?.subcategory).toBe('Card Payment')
  })

  it.each(['ZELLE TO PARIS HILTON', 'VENMO TO JOHN MARRIOTT', 'ZELLE TO ANNE KROGER', 'ZELLE TO JOHN HERTZ', 'CASH APP*JOHN SHELL'])(
    'files %j, a payee whose surname is a brand, as a peer payment',
    (description) => {
      expect(classifyByMerchant(description, 'debit')?.subcategory).toBe('Peer Payment')
    },
  )

  it('still files a peer payment by a generic keyword in it', () => {
    expect(classifyByMerchant('ZELLE TO SUNSHINE DAYCARE', 'debit')?.category).toBe('Childcare')
    expect(classifyByMerchant('ZELLE TO OAKWOOD APTS RENT', 'debit')?.category).toBe('Housing')
  })

  it('reads refund and top-up words in a peer memo as the memo', () => {
    expect(classifyByMerchant('VENMO FROM JANE "refund for dinner"', 'credit')?.category).toBe('Transfer')
    expect(classifyByMerchant('ZELLE FROM JOHN FOR RETURNED ITEM', 'credit')?.category).toBe('Transfer')
    expect(classifyByMerchant('ZELLE TO JANE DOE FOR PHONE TOP UP', 'debit')?.subcategory).toBe('Peer Payment')
    expect(classifyByMerchant('VENMO ADDFUNDS', 'debit')?.category).toBe('Transfer')
  })

  it('files a received peer payment taken back as a transfer', () => {
    expect(classifyByMerchant('ZELLE REVERSAL FROM JANE DOE', 'debit')?.category).toBe('Transfer')
  })

  it("files a return worded after the payee with the peer payments", () => {
    expect(classifyByMerchant('ZELLE PAYMENT TO JANE DOE RETURNED', 'credit')).toMatchObject({ category: 'Other', subcategory: 'Peer Payment' })
  })

  it.each(['VENMO TO ANNA FIDELITY XFER', 'ZELLE TO ALEX SCHWAB FOR IRA CONTRIB'])(
    'files %j, a payee named like a broker, as a peer payment',
    (description) => {
      expect(classifyByMerchant(description, 'debit')?.subcategory).toBe('Peer Payment')
    },
  )

  it('reads RETURN and returns after an apostrophe, and not a return fee', () => {
    expect(classifyByMerchant('ZELLE PAYMENT RETURN JANE DOE', 'credit')?.subcategory).toBe('Peer Payment')
    expect(classifyByMerchant("ZELLE PAYMENT TO PAT O'BRIEN RETURNED", 'credit')?.subcategory).toBe('Peer Payment')
    expect(classifyByMerchant('ZELLE RETURNED PAYMENT FEE', 'debit')?.category).not.toBe('Transfer')
  })

  it.each(['GIFT CARD PMT', 'AMEX SEND ACCOUNT PAYMENT'])('does not file %j as a card payment', (description) => {
    expect(classifyByMerchant(description, 'debit')?.subcategory).not.toBe('Card Payment')
  })

  it('does not file a Cash App cash-out as payroll', () => {
    expect(classifyByMerchant('ACH CREDIT CASH APP CASHOUT', 'credit')?.category).toBe('Transfer')
  })

  it('still files a card payment made from savings as a card payment', () => {
    expect(classifyByMerchant('ONLINE PAYMENT TO CHASE CARD FROM SAVINGS', 'debit')?.subcategory).toBe('Card Payment')
  })

  it('reads long, awkward peer descriptions quickly', () => {
    const awkward = [
      `ZELLE TO JANE RETURNED${' 1#1#1#1#1#1#1#1#1#1#'.repeat(300)} x`,
      `ZELLE TO ${"A '".repeat(300)}RETURNED`,
      `VENMO ${'1#1#1#1#1# '.repeat(300)}x`,
      `ZELLE ${'RETURNED '.repeat(300)}x`,
    ]
    const start = performance.now()
    for (const description of awkward) {
      classifyByMerchant(description, 'credit')
      classifyByMerchant(description, 'debit')
    }
    // A regex that backtracks exponentially on these takes far longer than this.
    expect(performance.now() - start).toBeLessThan(3000)
  })

  it('files a returned rent payment where the payment went, so the two cancel', () => {
    expect(classifyByMerchant('ZELLE TO OAKWOOD APTS RENT', 'debit')?.category).toBe('Housing')
    expect(classifyByMerchant('ZELLE PAYMENT TO OAKWOOD APTS RENT RETURNED', 'credit')?.category).toBe('Housing')
  })

  it('reads return words after a name as a memo, and a fee in the memo as the memo', () => {
    expect(classifyByMerchant('CASH APP*JANE DOE RETURN TRIP', 'debit')?.subcategory).toBe('Peer Payment')
    expect(classifyByMerchant('ZELLE PAYMENT RETURNED JANE DOE FOR LATE FEE', 'credit')?.subcategory).toBe('Peer Payment')
  })

  it.each(['ZELLE TO JOHN ARENA', 'ZELLE TO MARY SPA', 'VENMO TO JOHN DINER'])('files %j, a payee whose surname is a keyword, as a peer payment', (description) => {
    expect(classifyByMerchant(description, 'debit')?.subcategory).toBe('Peer Payment')
  })

  it('files a returned mortgage payment where the payment went', () => {
    expect(classifyByMerchant('ZELLE TO JOHN SMITH MORTGAGE', 'debit')?.category).toBe('Housing')
    expect(classifyByMerchant('ZELLE PAYMENT RETURNED JOHN SMITH MORTGAGE', 'credit')?.category).toBe('Housing')
  })

  it('does not read Citi Field as Citi', () => {
    expect(classifyByMerchant('CITI FIELD PARKING PAYMENT', 'debit')?.subcategory).not.toBe('Card Payment')
  })

  it('reads a return after a memo, and a cancelled payment, as returns', () => {
    expect(classifyByMerchant('ZELLE TO JOHN DOE FOR RENT RETURNED', 'credit')?.category).toBe('Housing')
    expect(classifyByMerchant('ZELLE PAYMENT TO JANE DOE CANCELLED', 'credit')?.subcategory).toBe('Peer Payment')
  })

  it('does not file a loan payment to a card issuer as a card payment', () => {
    expect(classifyByMerchant('DISCOVER BANK LN PMT', 'debit')?.subcategory).not.toBe('Card Payment')
  })

  it('does not file a move to savings at a card issuer as a card payment', () => {
    expect(classifyByMerchant('DISCOVER BANK SAVINGS ACH PMT', 'debit')?.subcategory).not.toBe('Card Payment')
    expect(classifyByMerchant('ONLINE PAYMENT TO CHASE CARD FROM SAVINGS', 'debit')?.subcategory).toBe('Card Payment')
  })

  it('reads a memo ending in RETURN as a memo', () => {
    expect(classifyByMerchant('ZELLE TO CPA JOHN DOE TAX RETURN', 'debit')?.subcategory).toBe('Peer Payment')
    expect(classifyByMerchant('ZELLE FROM JOHN DOE TAX RETURN', 'credit')?.category).toBe('Transfer')
  })

  it('reads a payee named Charity, and Square cashiers, as what they are', () => {
    expect(classifyByMerchant('ZELLE TO CHARITY JONES', 'debit')?.subcategory).toBe('Peer Payment')
    expect(classifyByMerchant('SQUARE CASHIER', 'debit')?.subcategory).not.toBe('Peer Payment')
  })

  it.each(['ELAVON CARD SERVICES', 'AMEX TRAVEL PAYMENT', 'CITI TRENDS PAYMENT'])(
    'does not label %j a card payment: a fee or another business of the issuer',
    (description) => {
      expect(classifyByMerchant(description, 'debit')?.subcategory).not.toBe('Card Payment')
    },
  )

  it.each(['AMERICAN EXPRESS ACH PMT', 'ACH PMT AMEX', 'SYNCHRONY BANK PAYMENT', 'CITI AUTOPAY PAYMENT', 'CHASE CREDIT CRD AUTOPAY', 'PAYMENT TO CHASE CARD ENDING IN 1234', 'CARD SERVICES PMT'])(
    'labels %j a card payment',
    (description) => {
      expect(classifyByMerchant(description, 'debit')?.subcategory).toBe('Card Payment')
    },
  )

  it.each(['AMEX EPAYMENT RETURNED', 'CITI AUTOPAY PAYMENT REVERSAL'])('does not label the bounced payment %j a card payment', (description) => {
    expect(classifyByMerchant(description, 'debit')?.subcategory).not.toBe('Card Payment')
  })

  describe('assessment', () => {
    const sub = (d: string, t: 'debit' | 'credit' = 'debit') => classifyByMerchant(d, t)?.subcategory
    const cat = (d: string, t: 'debit' | 'credit' = 'debit') => classifyByMerchant(d, t)?.category
    it("labels Venmo's credit card and BofA's DES: wording as card payments", () => {
      for (const d of ['BILLPAY VENMO CREDIT CARD', 'SYNCB VENMO PMT', 'AMERICAN EXPRESS DES:ACH PMT ID:A1234 INDN:JANE DOE CO ID:1133133497 WEB', 'TARGET CARD PMT', 'CREDIT CARD PAYMENT']) {
        expect(sub(d), d).toBe('Card Payment')
      }
    })
    it("leaves a biller's own card wording, a card purchase and a processor's fee to their own rules", () => {
      expect(cat('TUITION CC PAYMENT')).toBe('Education')
      expect(cat('DAYCARE CREDIT CARD PAYMENT')).toBe('Childcare')
      expect(cat('RENT CREDIT CARD PAYMENT')).toBe('Housing')
      for (const d of ['CHECKCARD 0115 CITY OF ANYTOWN CC PAYMENT', 'ELAVON CARD SVCS PMT', 'MERCHANT CARD SERVICES PYMT', 'HEARTLAND CARD SERVICES ACH PMT', 'RECURRING PAYMENT AUTHORIZED ON 01/05 CHASE FITNESS CLUB CARD 1234']) {
        expect(sub(d), d).not.toBe('Card Payment')
      }
    })
    it('files a bounced payment where the payment went, and never labels the bounce itself a payment', () => {
      for (const d of ['AMEX EPAYMENT RETURN', 'CARD PMT RTN', 'AMEX AUTOPAY BOUNCED']) expect(sub(d), d).not.toBe('Card Payment')
      expect(sub('AMEX EPAYMENT ACH PMT RETURN', 'credit')).toBe('Card Payment')
      expect(sub('CHASE CREDIT CRD AUTOPAY RETURN', 'credit')).toBe('Card Payment')
      expect(cat('ACH DEBIT ROCKET MORTGAGE REVERSAL', 'credit')).toBe('Housing')
      expect(cat('ACH DEBIT TO SAVINGS RETURNED', 'credit')).toBe('Transfer')
      expect(sub('ACH CREDIT RETURN CONTOSO GYM', 'credit')).not.toBe('Payroll')
    })
    it('reads moves to your own accounts, and leaves thrift loans visible', () => {
      for (const d of ['ONLINE TRANSFER TO VENMO', 'ACH DEBIT TO CHECKING', 'ACH DEBIT TO SAV 1234', 'ACH DEBIT ROTH IRA CONTRIBUTION', 'ACH DEBIT HSA CONTRIBUTION', 'ACH DEBIT HYSA', 'ACH DEBIT AUTO SAVE TO SAVINGS', 'ACH DEBIT ALLY BANK TRANSFER', 'ACH DEBIT ROBINHOOD', 'ACH DEBIT (WEB) FID BKG SVC LLC MONEYLINE']) {
        expect(cat(d), d).toBe('Transfer')
      }
      for (const d of ['ACH PAYMENT PEOPLES SAVINGS 0012345', 'ACH DEBIT TO SAV-ON DRUGS', 'ACH PAYMENT IRA COHEN DDS', 'ACH DEBIT BALANCE TRANSFER FEE']) {
        expect(cat(d), d).not.toBe('Transfer')
      }
    })
    it("labels BofA's DES: card payments, store cards' card-services wording, and credit unions named like a processor", () => {
      for (const d of ['CITI CARD ONLINE DES:PAYMENT ID:XXXXX INDN:JANE DOE CO ID:CITICTP WEB', 'DISCOVER DES:E-PAYMENT ID:XXXXX', 'AMERICAN EXPRESS DES:AUTOPAY ID:A1234 PPD', 'TARGET CARD SRVC PAYMENT', 'NORDSTROM CARD SERVICES PAYMENT', 'SHELL CREDIT CARD PMT', 'NFCU CC PMT']) {
        expect(sub(d), d).toBe('Card Payment')
      }
    })
    it('reads a long store-card line quickly', () => {
      const start = performance.now()
      classifyByMerchant('TARGET CARD SERVICES '.repeat(500), 'debit')
      classifyByMerchant('TARGET '.repeat(700) + 'CARD SERVICES '.repeat(350), 'debit')
      expect(performance.now() - start).toBeLessThan(200)
    })
    it("leaves a biller's own card wording to Claude when no rule names the bill", () => {
      for (const d of ['CITY OF ANYTOWN CC PAYMENT', 'DMV CREDIT CARD PAYMENT', 'ANYTOWN DENTAL CC PMT', 'PROPERTY MGMT CC PAYMENT', 'TOLL BY PLATE CC PMT']) {
        expect(classifyByMerchant(d, 'debit'), d).toBeNull()
      }
    })
    it('reads an ACH debit that ends in transfer wording as a move, and a payee named with TRANSFER as spending', () => {
      for (const d of ['ACH DEBIT A2A TRANSFER 0012', 'ACH DEBIT NORTHWIND BANK TFR TO SAVINGS', 'ACH DEBIT TO CD', 'ACH DEBIT EMPOWER RETIREMENT', 'ACH PMT BROKERAGE', 'ROBINHOOD DES:FUNDS ID:XXXXX1234']) {
        expect(cat(d), d).toBe('Transfer')
      }
      for (const d of ['ACH DEBIT ALLY BANK TRANSFER RETURNED', 'ACH DEBIT TFR REVERSAL', 'ACH DEBIT TO CD RETURNED', 'ACH PMT BROKERAGE RETURNED']) {
        expect(cat(d, 'credit'), d).toBe('Transfer')
      }
      for (const d of ['ACH PAYMENT WESTERN UNION MONEY TRANSFER', 'ACH DEBIT REMITLY TRANSFER', 'ACH DEBIT NORTHWIND TRANSFER AND STORAGE', 'ACH DEBIT GODADDY DOMAIN TRANSFER', 'ACH DEBIT CONTOSO AIRPORT TRANSFER', 'ACH DEBIT TO CD BABY', 'ROBINHOOD PIZZA', 'ROBINHOOD GOLD MEMBERSHIP', 'EMPOWER FIELD AT MILE HIGH']) {
        expect(cat(d), d).not.toBe('Transfer')
      }
    })
    it('keeps gig payouts as pay, and mortgage life insurance out of Housing', () => {
      expect(sub('ACH CREDIT ROVER CASHOUT', 'credit')).toBe('Payroll')
      expect(cat('MORTGAGE PROTECTION LIFE INS')).not.toBe('Housing')
    })
  })
})

describe('classifyByMerchant with HTML entities in the description', () => {
  it('matches a merchant whose name a bank wrote with entities, in any letter case', () => {
    expect(classifyByMerchant('CRATE &AMP; BARREL #0412')?.merchant).toBe('Crate & Barrel')
    expect(classifyByMerchant('crate &amp; barrel #0412')?.merchant).toBe('Crate & Barrel')
    expect(classifyByMerchant('H&#38;M 0187')?.merchant).toBe('H&M')
    expect(classifyByMerchant('AT&amp;T WIRELESS', 'debit')).toEqual(classifyByMerchant('AT&T WIRELESS', 'debit'))
  })
})
