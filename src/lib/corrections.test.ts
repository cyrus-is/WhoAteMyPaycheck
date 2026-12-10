import { afterEach, describe, it, expect, vi } from 'vitest'
import type { Transaction } from './types'
import type { Corrections } from './corrections'
import {
  NO_CORRECTIONS, correctedCategories, correctedSubcategories, correctionInfo, loadCorrections, merchantHash, merchantName, rowHash,
  saveCorrections, uncorrected, watchCorrections, withMerchantCorrection, withPick, withRemembered, withRowCorrection,
} from './corrections'

function tx(id: string, description: string, amount: number, type: Transaction['type'] = 'debit', day = 5, category?: string): Transaction {
  return {
    id, date: new Date(2024, 0, day), description, amount, type, category: category ?? (type === 'credit' ? 'Income' : 'Other'),
    subcategory: '', sourceFile: 'a.csv',
  }
}

function memoryStorage(): Storage {
  let store: Record<string, string> = {}
  return {
    get length() {
      return Object.keys(store).length
    },
    clear: () => {
      store = {}
    },
    getItem: (key: string) => store[key] ?? null,
    key: (index: number) => Object.keys(store)[index] ?? null,
    removeItem: (key: string) => {
      delete store[key]
    },
    setItem: (key: string, value: string) => {
      store[key] = value
    },
  }
}

/** Corrections as loadCorrections reads them from storage holding `stored` */
function loadCorrectionsFrom(stored: unknown): Corrections {
  const storage = memoryStorage()
  storage.setItem('whoatemypaycheck:corrections', JSON.stringify(stored))
  return loadCorrections(storage)
}

describe('corrections', () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  afterEach(() => {
    vi.unstubAllGlobals()
    if (original) Object.defineProperty(globalThis, 'localStorage', original)
  })

  it('keys a row the same in a later download, and a different row apart', () => {
    expect(rowHash(tx('tx-1', 'CORNER GROCER', 82.15))).toBe(rowHash(tx('tx-90', ' corner  grocer ', 82.15)))
    expect(rowHash(tx('tx-1', 'CORNER GROCER', 82.15))).not.toBe(rowHash(tx('tx-2', 'CORNER GROCER', 82.16)))
    expect(rowHash(tx('tx-1', 'CORNER GROCER', 82.15))).not.toBe(rowHash(tx('tx-2', 'CORNER GROCER', 82.15, 'debit', 6)))
  })

  it('keys a merchant as it always has, so corrections kept before are found', () => {
    expect(merchantHash(tx('tx-1', 'SQ *CORNER GROCER #0977', 12.5))).toBe('37uo4xqvcn')
  })

  it("groups a merchant by its description's full merchant text, and nothing coarser", () => {
    expect(merchantHash(tx('tx-1', 'SQ *CORNER GROCER', 82.15))).toBe(merchantHash(tx('tx-2', 'CORNER GROCER #0977', 12)))
    const apart = [
      ['CHECK 1234', 'CHECK 1235'], ['CHECK #1236', 'CHECK #1237'], ['ZELLE TO JANE SAMPLE', 'ZELLE TO JOHN EXAMPLE'],
      // Alike for the 28 characters a display name keeps, and one classifier rule for any payroll
      ['NORTHWIND WIDGET MANUFACTURING EAST', 'NORTHWIND WIDGET MANUFACTURING WEST'], ['ACME CORP PAYROLL', 'GLOBEX INC PAYROLL'],
    ]
    for (const [a, b] of apart) expect(merchantHash(tx('tx-1', a, 10)), `${a} / ${b}`).not.toBe(merchantHash(tx('tx-2', b, 10)))
    expect(merchantName(tx('tx-1', 'ZELLE TO JANE SAMPLE', 50))).toContain('JANE SAMPLE')
  })

  it("gives a row its own correction over its merchant's, and no Income to money out", () => {
    const grocer = [tx('tx-1', 'CORNER GROCER', 82.15), tx('tx-2', 'CORNER GROCER', 12), tx('tx-3', 'CORNER GROCER', 5, 'credit')]
    const corrections = { rows: { [rowHash(grocer[0])]: 'Dining' }, merchants: { [merchantHash(grocer[1])]: 'Groceries' } }
    expect(correctedCategories(grocer, corrections)).toEqual({ 'tx-1': 'Dining', 'tx-2': 'Groceries', 'tx-3': 'Groceries' })
    const income = { rows: {}, merchants: { [merchantHash(grocer[0])]: 'Income' } }
    expect(correctedCategories(grocer, income)).toEqual({ 'tx-3': 'Income' })
    expect(correctedCategories(grocer, NO_CORRECTIONS)).toEqual({})
  })

  it("leaves a row the app holds as a transfer out of its merchant's correction, but not out of its own", () => {
    const wallet = [tx('tx-1', 'VENMO PAYMENT', 25), tx('tx-2', 'VENMO PAYMENT', 100, 'credit', 6, 'Transfer')]
    const corrections = { rows: {}, merchants: { [merchantHash(wallet[0])]: 'Dining' } }
    expect(correctedCategories(wallet, corrections)).toEqual({ 'tx-1': 'Dining' })
    expect(correctedCategories(wallet, { ...corrections, rows: { [rowHash(wallet[1])]: 'Income' } })).toEqual({ 'tx-1': 'Dining', 'tx-2': 'Income' })
  })

  it("counts the rows a merchant's correction would change, and says where a row's correction comes from", () => {
    const rows = [tx('tx-1', 'CORNER GROCER', 82.15), tx('tx-2', 'CORNER GROCER', 12), tx('tx-3', 'FUEL STOP', 41.2)]
    const info = correctionInfo(rows, { rows: { [rowHash(rows[0])]: 'Dining' }, merchants: { [merchantHash(rows[1])]: 'Groceries' } })
    expect(info['tx-1']).toMatchObject({ others: 1, source: 'row', merchantCategory: 'Groceries' })
    // tx-1 keeps its own correction: Groceries for the merchant changes nothing more
    expect(info['tx-2']).toMatchObject({ others: 0, source: 'merchant' })
    expect(info['tx-3']).toEqual({ merchant: merchantName(rows[2]), others: 0 })

    // Not a transfer, not Income on money out, not a row showing the category already
    const mixed = [tx('tx-1', 'VENMO PAYMENT', 5, 'credit'), tx('tx-2', 'VENMO PAYMENT', 25), tx('tx-3', 'VENMO PAYMENT', 9, 'credit', 6, 'Transfer'),
      tx('tx-4', 'VENMO PAYMENT', 7, 'credit', 7)]
    expect(correctionInfo(mixed, { rows: { [rowHash(mixed[0])]: 'Income' }, merchants: {} })['tx-1'].others).toBe(0)
    expect(correctionInfo(mixed, { rows: { [rowHash(mixed[0])]: 'Dining' }, merchants: {} })['tx-1'].others).toBe(2)
  })

  it('counts in one pass over a merchant with thousands of rows', () => {
    const many = Array.from({ length: 6000 }, (_, i) => tx(`tx-${i}`, 'CORNER GROCER', 1 + i / 100, 'debit', 1 + (i % 28)))
    const started = performance.now()
    const info = correctionInfo(many, { rows: { [rowHash(many[0])]: 'Dining' }, merchants: {} })
    expect(info['tx-0'].others).toBe(5999)
    expect(performance.now() - started).toBeLessThan(3000)
  })

  it('keeps corrections in storage with no readable bank data, and reads back only what it wrote', () => {
    const storage = memoryStorage()
    const row = tx('tx-1', 'CORNER GROCER', 82.15)
    const corrections = { rows: { [rowHash(row)]: 'Dining' }, merchants: { [merchantHash(row)]: 'Groceries' } }
    saveCorrections(corrections, storage)
    expect(loadCorrections(storage)).toEqual(corrections)
    const stored = storage.getItem('whoatemypaycheck:corrections') ?? ''
    for (const text of ['CORNER', 'Corner', '82.15', '8215', '2024']) expect(stored).not.toContain(text)

    storage.setItem('whoatemypaycheck:corrections', JSON.stringify({ v: 1, rows: { a: 'Dining', b: 'Nonsense', c: 5 }, merchants: null }))
    expect(loadCorrections(storage)).toEqual({ rows: { a: 'Dining' }, merchants: {} })
    storage.setItem('whoatemypaycheck:corrections', JSON.stringify({ v: 2, rows: { a: 'Dining' } }))
    expect(loadCorrections(storage)).toEqual(NO_CORRECTIONS)
    storage.setItem('whoatemypaycheck:corrections', '{not json')
    expect(loadCorrections(storage)).toEqual(NO_CORRECTIONS)

    saveCorrections(NO_CORRECTIONS, storage)
    expect(storage.getItem('whoatemypaycheck:corrections')).toBeNull()
  })

  it('carries on without storage when the browser refuses it, and says so', () => {
    const refusing = { ...memoryStorage(), getItem: () => { throw new Error('denied') }, setItem: () => { throw new Error('full') } }
    expect(loadCorrections(refusing)).toEqual(NO_CORRECTIONS)
    expect(saveCorrections({ rows: { a: 'Dining' }, merchants: {} }, refusing)).toBe(false)
    expect(saveCorrections({ rows: { a: 'Dining' }, merchants: {} }, memoryStorage())).toBe(true)
    // Site data blocked: even reading localStorage throws
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, get: () => { throw new Error('SecurityError') } })
    expect(loadCorrections()).toEqual(NO_CORRECTIONS)
    expect(saveCorrections({ rows: { a: 'Dining' }, merchants: {} })).toBe(false)
  })

  it("passes on another tab's change", () => {
    const storage = memoryStorage()
    vi.stubGlobal('localStorage', storage)
    const seen: unknown[] = []
    const stop = watchCorrections((c) => seen.push(c))
    saveCorrections({ rows: { a: 'Dining' }, merchants: {} }, storage)
    window.dispatchEvent(new StorageEvent('storage', { key: 'whoatemypaycheck:corrections' }))
    window.dispatchEvent(new StorageEvent('storage', { key: 'something-else' }))
    stop()
    window.dispatchEvent(new StorageEvent('storage', { key: 'whoatemypaycheck:corrections' }))
    expect(seen).toEqual([{ rows: { a: 'Dining' }, merchants: {} }])
  })
})

describe('corrections kept before subcategories and store names without payment words', () => {
  // As the app on main kept them: the hashes are main's own for these rows (Jan 5, $10, money out)
  const keptByMain = { v: 1, rows: { '1b33rbil5zc': 'Dining' }, merchants: { '1h4rmuah316': 'Shopping', '37uo4xqvcn': 'Groceries' } }
  const grocerRow = tx('tx-1', 'SQ *CORNER GROCER', 10)
  const walletRow = tx('tx-2', 'APLPAY SOME STORE CITY ST', 10)

  it('load as they were, and apply to the same rows', () => {
    const storage = memoryStorage()
    storage.setItem('whoatemypaycheck:corrections', JSON.stringify(keptByMain))
    const loaded = loadCorrections(storage)
    expect(loaded).toEqual({ rows: keptByMain.rows, merchants: keptByMain.merchants })
    const rows = [
      grocerRow, walletRow, tx('tx-3', 'APLPAY SOME STORE CITY ST', 25, 'debit', 9), tx('tx-4', 'CORNER GROCER', 4, 'debit', 7),
      tx('tx-5', 'SOME STORE CITY ST', 12, 'debit', 7),
    ]
    // The row's own, and the merchants' under main's hashes: "CORNER GROCER" was main's name for both grocer rows
    expect(correctedCategories(rows, loaded)).toEqual({ 'tx-1': 'Dining', 'tx-2': 'Shopping', 'tx-3': 'Shopping', 'tx-4': 'Groceries' })
    expect(correctedSubcategories(rows, loaded)).toEqual({})
    // Written back as they were read: no subcategory maps
    saveCorrections(loaded, storage)
    expect(JSON.parse(storage.getItem('whoatemypaycheck:corrections') ?? '')).toEqual(keptByMain)
  })

  it("gives a store's new correction to it with and without the payment words, and forgets the one from before with it", () => {
    const plain = tx('tx-5', 'SOME STORE CITY ST', 12, 'debit', 7)
    const kept = { rows: {}, merchants: keptByMain.merchants }
    expect(merchantName(walletRow)).toBe('SOME STORE CITY ST')
    expect(merchantHash(walletRow)).toBe(merchantHash(plain))
    const made = withMerchantCorrection(kept, walletRow, { category: 'Shopping', subcategory: 'Electronics' }, [walletRow, plain])
    expect(made.merchants['1h4rmuah316']).toBeUndefined()
    expect(correctedCategories([walletRow, plain], made)).toEqual({ 'tx-2': 'Shopping', 'tx-5': 'Shopping' })
    expect(correctedSubcategories([walletRow, plain], made)).toEqual({ 'tx-2': 'Electronics', 'tx-5': 'Electronics' })
    // A correction on "APLPAY X" covers "X", and a later row paid by phone
    const later = tx('tx-6', 'GPAY SOME STORE CITY ST', 40, 'debit', 20)
    expect(correctedCategories([later], made)).toEqual({ 'tx-6': 'Shopping' })
    const forgotten = withMerchantCorrection(made, plain, undefined, [walletRow, plain])
    expect(correctedCategories([walletRow, plain, later], forgotten)).toEqual({})
    expect(forgotten.merchants).toEqual({ '37uo4xqvcn': 'Groceries' })
  })

  it('keeps apart the spellings with and without the payment words that main kept apart', () => {
    // Main kept "SOME STORE CITY ST" (28pja4f6ejw) and "APLPAY SOME STORE CITY ST" (1h4rmuah316) as two stores
    const kept = { rows: {}, merchants: { '28pja4f6ejw': 'Groceries', '1h4rmuah316': 'Shopping' } }
    const plain = tx('tx-5', 'SOME STORE CITY ST', 12, 'debit', 7)
    const later = tx('tx-6', 'GPAY SOME STORE CITY ST', 40, 'debit', 20)
    // Each as before; a spelling main never saw takes the one for the name without the words
    expect(correctedCategories([walletRow, plain, later], kept)).toEqual({ 'tx-2': 'Shopping', 'tx-5': 'Groceries', 'tx-6': 'Groceries' })
    expect(uncorrected(walletRow, kept)).toEqual({ category: 'Shopping', subcategory: '' })

    // A correction for the store reaches every spelling loaded, and drops theirs from before
    const made = withMerchantCorrection(kept, plain, { category: 'Dining' }, [walletRow, plain, later])
    expect(made.merchants).toEqual({ '28pja4f6ejw': 'Dining' })
    expect(correctedCategories([walletRow, plain, later], made)).toEqual({ 'tx-2': 'Dining', 'tx-5': 'Dining', 'tx-6': 'Dining' })

    // One made while the spelling with the words wasn't loaded leaves that spelling's: it was a store of its own
    const alone = withMerchantCorrection(kept, plain, undefined, [plain])
    expect(alone.merchants).toEqual({ '1h4rmuah316': 'Shopping' })
    expect(correctedCategories([walletRow, plain], alone)).toEqual({ 'tx-2': 'Shopping' })
  })
})

describe('corrections kept before a colon or a hyphen could follow a payment word', () => {
  // A made-up school the bank writes two ways. Before, "ACH Debit:" lost only "ACH", and the
  // store was "DEBIT: QWZX ACADEMY ES12345 - DONATION" (2d6ta8dujdt), apart from the plain one (1jphv7ucwhy)
  const colon = tx('tx-1', 'ACH Debit: QWZX ACADEMY ES12345 - DONATION', 250, 'debit', 3)
  const plain = tx('tx-2', 'ACH Debit QWZX ACADEMY ES12345 - DONATION', 100, 'debit', 10)
  const hyphen = tx('tx-3', 'ACH DEBIT - QWZX ACADEMY ES12345 - DONATION', 75, 'debit', 20)
  const keptBefore = { v: 1, rows: {}, merchants: { '2d6ta8dujdt': 'Other' }, merchantSubcategories: { '2d6ta8dujdt': 'Donation' } }

  it('makes the two spellings one store, under the name the plain one always had', () => {
    expect(merchantName(colon)).toBe('QWZX ACADEMY ES12345 - DONATION')
    expect(merchantHash(colon)).toBe('1jphv7ucwhy')
    expect(merchantHash(plain)).toBe('1jphv7ucwhy')
    expect(merchantHash(hyphen)).toBe('1jphv7ucwhy')
  })

  it('still applies one kept under the name with "Debit:" on it, to that spelling', () => {
    const loaded = loadCorrectionsFrom(keptBefore)
    expect(correctedCategories([colon, plain], loaded)).toEqual({ 'tx-1': 'Other' })
    expect(correctedSubcategories([colon, plain], loaded)).toEqual({ 'tx-1': 'Donation' })
    // With one kept for the plain spelling too, each keeps its own: the name with more words on it is the narrower
    const both = { ...loaded, merchants: { ...loaded.merchants, '1jphv7ucwhy': 'Education' } }
    expect(correctedCategories([colon, plain, hyphen], both)).toEqual({ 'tx-1': 'Other', 'tx-2': 'Education', 'tx-3': 'Education' })
  })

  it('gives a new correction on either spelling to both, and drops the one from before', () => {
    const kept = loadCorrectionsFrom(keptBefore)
    for (const picked of [colon, plain]) {
      const made = withMerchantCorrection(kept, picked, { category: 'Education' }, [colon, plain])
      expect(made.merchants, picked.description).toEqual({ '1jphv7ucwhy': 'Education' })
      expect(made.merchantSubcategories).toBeUndefined()
      expect(correctedCategories([colon, plain, hyphen], made)).toEqual({ 'tx-1': 'Education', 'tx-2': 'Education', 'tx-3': 'Education' })
      // Forgotten, the one from before doesn't come back
      expect(correctedCategories([colon, plain], withMerchantCorrection(made, picked, undefined, [colon, plain]))).toEqual({})
    }
    // Made from the Apply to all of a row's own correction, as the table does
    const remembered = withRemembered(withPick(kept, plain, 'Education', 'Tuition'), plain, [colon, plain])
    expect(correctedSubcategories([colon, plain], remembered)).toEqual({ 'tx-1': 'Tuition', 'tx-2': 'Tuition' })
  })
})

describe("corrections under names from before that are another store's name now", () => {
  it('keeps "ACH DEBIT CREDIT ONE BANK PAYMENT" with the plain spelling, as it always was, and apart from another store', () => {
    const plain = tx('tx-1', 'CREDIT ONE BANK PAYMENT', 60, 'debit', 3)
    const ach = tx('tx-2', 'ACH DEBIT CREDIT ONE BANK PAYMENT', 60, 'debit', 10)
    const other = tx('tx-3', 'ONE BANK PAYMENT', 40, 'debit', 12)
    expect(merchantName(ach)).toBe('CREDIT ONE BANK PAYMENT')
    const rows = [plain, ach, other]
    const kept = { rows: {}, merchants: { [merchantHash(plain)]: 'Shopping', [merchantHash(other)]: 'Housing' } }
    expect(correctedCategories(rows, kept)).toEqual({ 'tx-1': 'Shopping', 'tx-2': 'Shopping', 'tx-3': 'Housing' })
    // Correcting, or forgetting, the ACH row's store leaves the other store's correction alone
    const made = withMerchantCorrection(kept, ach, { category: 'Other' }, rows)
    expect(correctedCategories(rows, made)).toEqual({ 'tx-1': 'Other', 'tx-2': 'Other', 'tx-3': 'Housing' })
    expect(correctedCategories(rows, withMerchantCorrection(made, ach, undefined, rows))).toEqual({ 'tx-3': 'Housing' })
  })

  it("neither takes nor drops the correction of a store named as one of its names from before", () => {
    // "ACH DEBIT - QWZX TOOLS" was "- QWZX TOOLS" before, the name a store written that way has now
    const ach = tx('tx-1', 'ACH DEBIT - QWZX TOOLS', 30, 'debit', 3)
    const dash = tx('tx-2', '- QWZX TOOLS', 20, 'debit', 10)
    expect([merchantName(ach), merchantName(dash)]).toEqual(['QWZX TOOLS', '- QWZX TOOLS'])
    const kept = { rows: {}, merchants: { [merchantHash(dash)]: 'Housing' } }
    expect(correctedCategories([ach, dash], kept)).toEqual({ 'tx-2': 'Housing' })
    const made = withMerchantCorrection(kept, ach, { category: 'Shopping' }, [ach, dash])
    expect(correctedCategories([ach, dash], made)).toEqual({ 'tx-1': 'Shopping', 'tx-2': 'Housing' })
    expect(correctedCategories([ach, dash], withMerchantCorrection(made, ach, undefined, [ach, dash]))).toEqual({ 'tx-2': 'Housing' })
  })
})

describe('subcategory corrections', () => {
  // A made-up school whose charges are tuition on some rows and a donation on others
  const school = (id: string, amount: number, day: number): Transaction =>
    ({ ...tx(id, 'QWZX ACADEMY BURSAR', amount, 'debit', day), category: 'Education', subcategory: 'Tutoring' })
  const tuition = school('tx-1', 4200, 3)
  const donation = school('tx-2', 250, 10)
  const later = school('tx-3', 4200, 28)
  const rows = [tuition, donation, later]

  it('keeps a subcategory picked with a category, row by row, so two rows of one store each keep theirs', () => {
    let corrections: Corrections = withPick(NO_CORRECTIONS, tuition, 'Education', 'Tuition')
    corrections = withPick(corrections, donation, 'Other', 'Donation')
    expect(correctedCategories(rows, corrections)).toEqual({ 'tx-1': 'Education', 'tx-2': 'Other' })
    expect(correctedSubcategories(rows, corrections)).toEqual({ 'tx-1': 'Tuition', 'tx-2': 'Donation' })

    // The store's correction, from the tuition row: the donation keeps its own, and the later charge takes the store's
    corrections = withRemembered(corrections, tuition, rows)
    expect(correctedCategories(rows, corrections)).toEqual({ 'tx-1': 'Education', 'tx-2': 'Other', 'tx-3': 'Education' })
    expect(correctedSubcategories(rows, corrections)).toEqual({ 'tx-1': 'Tuition', 'tx-2': 'Donation', 'tx-3': 'Tuition' })
    // A store-wide pick (the Sort screen's) is its category alone, and still loses to a row's own
    corrections = withMerchantCorrection(corrections, later, { category: 'Education' }, rows)
    expect(correctedSubcategories(rows, corrections)).toEqual({ 'tx-1': 'Tuition', 'tx-2': 'Donation' })
    expect(uncorrected(later, corrections)).toEqual({ category: 'Education', subcategory: 'Tutoring' })

    // Kept between visits as they were made
    const storage = memoryStorage()
    saveCorrections(corrections, storage)
    expect(loadCorrections(storage)).toEqual(corrections)
  })

  it("clears the subcategory with a category alone: to the app's where it fits the category, else to none", () => {
    const picked = withPick(NO_CORRECTIONS, tuition, 'Education', 'Tuition')
    const moved = withPick(picked, tuition, 'Dining')
    expect(correctedCategories([tuition], moved)).toEqual({ 'tx-1': 'Dining' })
    expect(correctedSubcategories([tuition], moved)).toEqual({})
    expect(moved.rowSubcategories).toBeUndefined()
    // Back to the app's category: undone, the app's subcategory with it
    expect(withPick(moved, tuition, 'Education')).toEqual({ rows: {}, merchants: {} })
    // So is a pick of what it shows without a correction; None is a pick of its own
    expect(withPick(picked, tuition, 'Education', 'Tutoring')).toEqual({ rows: {}, merchants: {} })
    expect(correctedSubcategories([tuition], withPick(picked, tuition, 'Education', ''))).toEqual({ 'tx-1': '' })
  })

  it('undoes and forgets the subcategory with the category', () => {
    let corrections = withPick(NO_CORRECTIONS, tuition, 'Education', 'Tuition')
    corrections = withRemembered(corrections, tuition, rows)
    expect(corrections.merchantSubcategories).toEqual({ [merchantHash(tuition)]: 'Tuition' })
    const undone = withRowCorrection(corrections, tuition)
    expect(undone.rows).toEqual({})
    expect(undone.rowSubcategories).toBeUndefined()
    // Still the store's
    expect(correctedSubcategories([tuition], undone)).toEqual({ 'tx-1': 'Tuition' })
    expect(withMerchantCorrection(undone, tuition, undefined, rows)).toEqual({ rows: {}, merchants: {} })
  })

  it("counts the rows a store's correction would change by their subcategory too", () => {
    const picked = withPick(NO_CORRECTIONS, tuition, 'Education', 'Tuition')
    // Both other rows show Education › Tutoring: Tuition for the store changes both
    expect(correctionInfo(rows, picked)['tx-1']).toMatchObject({ others: 2, source: 'row', subcategory: 'Tuition' })
    const remembered = withRemembered(picked, tuition, rows)
    expect(correctionInfo(rows, remembered)['tx-1']).toMatchObject({ others: 0, merchantCategory: 'Education', merchantSubcategory: 'Tuition' })
    // A category alone leaves the rows showing the app's subcategory for it as they are
    const moved = withPick(NO_CORRECTIONS, tuition, 'Dining')
    expect(correctionInfo(rows, moved)['tx-1'].others).toBe(2)
    const store = withMerchantCorrection(NO_CORRECTIONS, tuition, { category: 'Education', subcategory: 'Test Prep' }, rows)
    const own = withRowCorrection(store, tuition, { category: 'Education' })
    // Its own correction is Education alone: the others show Test Prep, which it would take away
    expect(correctionInfo(rows, own)['tx-1']).toMatchObject({ others: 2, source: 'row' })
  })

  it('reads back only subcategories of the category kept with them', () => {
    const storage = memoryStorage()
    storage.setItem('whoatemypaycheck:corrections', JSON.stringify({
      v: 1, rows: { a: 'Education', b: 'Dining', c: 'Other' }, merchants: { m: 'Other' },
      rowSubcategories: { a: 'Tuition', b: 'Tuition', c: '', d: 'Tuition', e: 5 }, merchantSubcategories: { m: 'Donation', n: 'Gifts' },
    }))
    expect(loadCorrections(storage)).toEqual({
      rows: { a: 'Education', b: 'Dining', c: 'Other' }, merchants: { m: 'Other' },
      rowSubcategories: { a: 'Tuition', c: '' }, merchantSubcategories: { m: 'Donation' },
    })
  })
})
