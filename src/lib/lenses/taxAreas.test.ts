import { describe, it, expect } from 'vitest'
import { taxAreaName } from './taxAreas'
import { TAX_AREAS } from './types'
import type { TaxArea } from './types'
import { CATEGORIES } from '../types'

describe('taxAreaName', () => {
  it('names a tax area as the chart shows it, not by its id', () => {
    expect(taxAreaName('schedule-a')).toBe('Itemized Deductions')
    expect(taxAreaName('schedule-c')).toBe('Business Expenses')
    expect(taxAreaName('schedule-se')).toBe('Self-Employment Income')
    expect(taxAreaName('form-2441')).toBe('Dependent Care')
    expect(taxAreaName('hsa-medical')).toBe('Medical / HSA')
    expect(taxAreaName('non-deductible')).toBe('Personal')
  })

  it("keeps the id of an area it doesn't know, so its rows still get a node of their own", () => {
    expect(taxAreaName('schedule-x' as TaxArea)).toBe('schedule-x')
  })

  it("gives each area a name of its own, apart from the spending categories', so no two share a node", () => {
    const names = TAX_AREAS.map((a) => taxAreaName(a.id))
    expect(new Set(names).size).toBe(TAX_AREAS.length)
    // A row with no tax answer keeps its spending category in the chart
    for (const name of names) expect(CATEGORIES).not.toContain(name)
  })
})
