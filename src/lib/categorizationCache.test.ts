import { describe, it, expect, beforeEach } from 'vitest'
import { getCached, setCached, clearCache } from './categorizationCache'

// sessionStorage is available in jsdom (Vitest's default DOM environment)
describe('categorizationCache', () => {
  beforeEach(() => {
    clearCache()
  })

  it('returns null for a cache miss', () => {
    expect(getCached('STARBUCKS', 'debit')).toBeNull()
  })

  it('returns the entry after a setCached call', () => {
    setCached('STARBUCKS', 'debit', { category: 'Dining', subcategory: 'Coffee Shop' })
    const result = getCached('STARBUCKS', 'debit')
    expect(result).toEqual({ category: 'Dining', subcategory: 'Coffee Shop' })
  })

  it("keeps this tab's answers from the Detailed prompt, now the only one, and never reads Simple's", () => {
    sessionStorage.setItem('whoatemypaycheck:cat-cache', JSON.stringify({
      'detailed|debit|STARBUCKS': { category: 'Dining', subcategory: 'Coffee Shop' },
      'simple|debit|ZQXV KIOSK': { category: 'Shopping', subcategory: 'Kiosk' },
    }))
    expect(getCached('STARBUCKS', 'debit')).toEqual({ category: 'Dining', subcategory: 'Coffee Shop' })
    expect(getCached('ZQXV KIOSK', 'debit')).toBeNull()
    setCached('ZQXV KIOSK', 'debit', { category: 'Shopping', subcategory: 'Online Retail' })
    expect(Object.keys(JSON.parse(sessionStorage.getItem('whoatemypaycheck:cat-cache')!))).toContain('detailed|debit|ZQXV KIOSK')
  })

  it('returns null for the same description with a different type', () => {
    setCached('STARBUCKS', 'debit', { category: 'Dining', subcategory: 'Coffee Shop' })
    expect(getCached('STARBUCKS', 'credit')).toBeNull()
  })

  it('treats different transactions of the same merchant as a single cache entry (amount is not part of the key)', () => {
    // "STARBUCKS #1024" at $5.50 and "STARBUCKS #9999" at $12.00 are different transactions
    // but the same merchant — they should share one entry (docs/classification-improvement-fable.md §2.A/§3).
    setCached('STARBUCKS #1024', 'debit', { category: 'Dining', subcategory: 'Coffee Shop' })
    expect(getCached('STARBUCKS #9999', 'debit')).toEqual({ category: 'Dining', subcategory: 'Coffee Shop' })
  })

  it('clearCache removes all entries', () => {
    setCached('AMAZON', 'debit', { category: 'Shopping', subcategory: 'Online Retail' })
    clearCache()
    expect(getCached('AMAZON', 'debit')).toBeNull()
  })

  it('stores multiple entries independently', () => {
    setCached('AMAZON', 'debit', { category: 'Shopping', subcategory: 'Online Retail' })
    setCached('SOME OTHER MERCHANT', 'debit', { category: 'Transport', subcategory: 'Gas Station' })
    expect(getCached('AMAZON', 'debit')).toEqual({ category: 'Shopping', subcategory: 'Online Retail' })
    expect(getCached('SOME OTHER MERCHANT', 'debit')).toEqual({ category: 'Transport', subcategory: 'Gas Station' })
  })

  it('overwrites an existing entry', () => {
    setCached('UBER', 'debit', { category: 'Dining', subcategory: 'Food Delivery' })
    setCached('UBER', 'debit', { category: 'Transport', subcategory: 'Rideshare' })
    expect(getCached('UBER', 'debit')).toEqual({ category: 'Transport', subcategory: 'Rideshare' })
  })
})
