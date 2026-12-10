import { describe, it, expect } from 'vitest'
import { normalizeSubcategory, SUBCATEGORY_TAXONOMY } from './taxonomy'

describe('normalizeSubcategory', () => {
  it('returns the subcategory unchanged when it is already in the taxonomy', () => {
    expect(normalizeSubcategory('Dining', 'Coffee Shop')).toBe('Coffee Shop')
    expect(normalizeSubcategory('Transport', 'Gas Station')).toBe('Gas Station')
    expect(normalizeSubcategory('Subscriptions', 'Software/SaaS')).toBe('Software/SaaS')
  })

  it('matches case-insensitively', () => {
    expect(normalizeSubcategory('Dining', 'coffee shop')).toBe('Coffee Shop')
    expect(normalizeSubcategory('Health', 'PHARMACY')).toBe('Pharmacy')
  })

  it('falls back to the category name for unrecognized subcategories', () => {
    expect(normalizeSubcategory('Dining', 'Sushi Bar')).toBe('Dining')
    expect(normalizeSubcategory('Shopping', 'Hardware Store')).toBe('Shopping')
  })

  it('passes through subcategory unchanged for unknown categories', () => {
    expect(normalizeSubcategory('UnknownCategory', 'Some Sub')).toBe('Some Sub')
  })

  it('all taxonomy entries are recognized by normalizeSubcategory', () => {
    for (const [category, subcategories] of Object.entries(SUBCATEGORY_TAXONOMY)) {
      for (const sub of subcategories) {
        expect(normalizeSubcategory(category, sub)).toBe(sub)
      }
    }
  })
})
