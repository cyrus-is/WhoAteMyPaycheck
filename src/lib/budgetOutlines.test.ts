import { describe, it, expect } from 'vitest'
import { budgetOutlines } from './budgetOutlines'

const node = (id: string, value: number, y0: number, y1: number) => ({ id, value, x0: 300, x1: 312, y0, y1 })

describe('budgetOutlines', () => {
  it("outlines each category's budget over its node at the chart's pixels per dollar, not its parts' or income's", () => {
    // 2px a dollar: 200px for $100 and 100px for $50
    const nodes = [
      node('income:Payroll', 500, 0, 400),
      node('cat:Housing', 100, 0, 200),
      node('cat:Dining', 50, 220, 320),
      node('sub:Dining/Restaurant', 50, 220, 320),
    ]
    expect(budgetOutlines(nodes, { Housing: 150, Dining: 25, Restaurant: 40, Payroll: 10 })).toEqual([
      { x: 300, y: 0, width: 12, height: 300 },
      { x: 300, y: 220, width: 12, height: 50 },
    ])
  })

  it('leaves a node d3-sankey floored at 1px out of the scale, and outlines it all the same', () => {
    const nodes = [node('cat:Housing', 100, 0, 200), node('cat:Fees', 0.01, 210, 211)]
    expect(budgetOutlines(nodes, { Fees: 5 })).toEqual([{ x: 300, y: 210, width: 12, height: 10 }])
  })

  it('outlines nothing for a category with no budget, nor where nothing was spent', () => {
    expect(budgetOutlines([node('cat:Housing', 100, 0, 200)], { Housing: 0, Dining: 50 })).toEqual([])
    expect(budgetOutlines([node('income:Payroll', 500, 0, 400)], { Payroll: 100 })).toEqual([])
    // At least 1px, as short as it is
    expect(budgetOutlines([node('cat:Housing', 1000, 0, 100)], { Housing: 1 })).toEqual([{ x: 300, y: 0, width: 12, height: 1 }])
  })
})
