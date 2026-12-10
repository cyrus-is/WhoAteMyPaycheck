import { describe, it, expect } from 'vitest'
import { BANK_FILE_STEPS } from './bankFileSteps'

// The banks the guide may name. Any other is left to the guide's general steps
const LARGEST = [
  'Chase',
  'Bank of America',
  'Wells Fargo',
  'Citi',
  'Capital One',
  'American Express',
  'Discover',
  'U.S. Bank',
]

describe('BANK_FILE_STEPS', () => {
  it('gives each bank a name and steps, once each, in order of name', () => {
    expect(BANK_FILE_STEPS.length).toBeGreaterThan(0)
    for (const bank of BANK_FILE_STEPS) {
      expect(bank.name.trim()).not.toBe('')
      expect(bank.steps.trim()).not.toBe('')
    }
    const names = BANK_FILE_STEPS.map((bank) => bank.name)
    expect(new Set(names).size).toBe(names.length)
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)))
  })

  it('names only the largest US banks and card issuers', () => {
    for (const bank of BANK_FILE_STEPS) expect(LARGEST).toContain(bank.name)
  })

  it('has each note name the CSV choice, as a full sentence', () => {
    for (const bank of BANK_FILE_STEPS) {
      expect(bank.steps).toMatch(/CSV|Comma Delimited/)
      expect(bank.steps).toMatch(/\.$/)
    }
  })
})
