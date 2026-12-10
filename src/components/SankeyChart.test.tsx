import { describe, it, expect, vi } from 'vitest'
import { fireEvent, render, within } from '@testing-library/react'
import { SankeyChart } from './SankeyChart'
import type { SankeyData } from '../lib/sankey'
import { buildSankeyData } from '../lib/sankey'
import type { Transaction } from '../lib/types'

/** Income → Spending → 4 categories → 12 subcategories under each: 48 in the last column. */
function crowdedChart(): SankeyData {
  const data: SankeyData = { nodes: [], links: [], totalIncome: 4800, totalExpenses: 4800 }
  const node = (id: string) => data.nodes.push({ id, label: id, value: 0, color: '#000' })
  node('src:Pay')
  node('spending')
  data.links.push({ source: 'src:Pay', target: 'spending', value: 4800 })
  for (let c = 0; c < 4; c++) {
    node(`cat:${c}`)
    data.links.push({ source: 'spending', target: `cat:${c}`, value: 1200 })
    for (let s = 0; s < 12; s++) {
      node(`sub:${c}:${s}`)
      data.links.push({ source: `cat:${c}`, target: `sub:${c}:${s}`, value: 100 })
    }
  }
  return data
}

describe('SankeyChart', () => {
  it('is laid out at its real width on a narrow screen, with labels it can read', () => {
    // The chart's box reports 360px wide, as on a phone
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(private report: (entries: { contentRect: { width: number } }[]) => void) {}
        observe() {
          this.report([{ contentRect: { width: 360 } }])
        }
        disconnect() {}
      },
    )
    const original = Object.getOwnPropertyDescriptor(SVGElement.prototype, 'getComputedTextLength')
    Object.defineProperty(SVGElement.prototype, 'getComputedTextLength', {
      configurable: true,
      value: () => 50,
    })
    try {
      const { container } = render(
        <SankeyChart data={crowdedChart()} />,
      )
      const svg = container.querySelector('svg')
      expect(svg?.getAttribute('viewBox')?.split(' ')[2]).toBe('360')
      const sizes = new Set([...container.querySelectorAll('svg text')].map((t) => t.getAttribute('font-size')))
      expect([...sizes]).toEqual(['12px'])
    } finally {
      vi.unstubAllGlobals()
      if (original) Object.defineProperty(SVGElement.prototype, 'getComputedTextLength', original)
      else delete (SVGElement.prototype as { getComputedTextLength?: unknown }).getComputedTextLength
    }
  })

  it('keeps the flows wide when a column holds more nodes than the height fits', () => {
    const { container } = render(
      <SankeyChart
        data={crowdedChart()}
        width={1200}
        height={560}
      />,
    )
    // d3-sankey drew every flow 0px wide here, shown as 1px hairlines.
    const widths = [...container.querySelectorAll('svg path')].map((p) => Number(p.getAttribute('stroke-width')))
    expect(widths).toHaveLength(53)
    for (const w of widths) expect(w).toBeGreaterThan(5)

    const viewBoxHeight = Number(container.querySelector('svg')?.getAttribute('viewBox')?.split(' ')[3])
    expect(viewBoxHeight).toBeGreaterThan(560)
  })

  it("lists a flow's or a node's rows when clicked, and a node's from the keyboard", () => {
    const onSelect = vi.fn()
    const data: SankeyData = {
      nodes: [
        { id: 'income:Pay', label: 'Pay', value: 100, color: '#000', transactionIds: ['p'] },
        { id: 'spending', label: 'Went out', value: 100, color: '#000', transactionIds: ['a', 'b'] },
        { id: 'cat:Dining', label: 'Dining', value: 100, color: '#000', transactionIds: ['a', 'b'] },
      ],
      links: [
        { source: 'income:Pay', target: 'spending', value: 100, transactionIds: ['p'] },
        { source: 'spending', target: 'cat:Dining', value: 100, transactionIds: ['a', 'b'] },
      ],
      totalIncome: 100,
      totalExpenses: 100,
    }
    const { container } = render(
      <SankeyChart data={data} onSelect={onSelect} />,
    )
    const flow = [...container.querySelectorAll('svg path')].find((p) => p.textContent?.startsWith('Went out → Dining'))
    fireEvent.click(flow!)
    expect(onSelect).toHaveBeenLastCalledWith({ source: 'spending', target: 'cat:Dining' })
    // The keyboard reaches the nodes; each flow's rows are its node's
    expect(flow!.getAttribute('tabindex')).toBeNull()

    fireEvent.keyDown(within(container).getByRole('button', { name: 'List the 1 transaction in Pay' }), { key: 'Enter' })
    expect(onSelect).toHaveBeenLastCalledWith({ source: 'income:Pay' })
    expect(container.textContent).toContain('Click a flow or a category to list its transactions.')
  })

  describe('the chart of some rows', () => {
    const row = (id: string, amount: number, type: Transaction['type'], category: string, subcategory = 'Misc'): Transaction =>
      ({ id, date: new Date(2024, 2, 5), description: `SHOP ${id}`, amount, type, category, subcategory, sourceFile: 'a.csv' })
    const rows = [
      row('pay', 3000, 'credit', 'Income', 'Payroll'),
      row('d', 40, 'debit', 'Dining'),
      row('u', 900, 'debit', 'Other', ''),
      row('h', 1500, 'debit', 'Housing'),
    ]
    const labels = (container: HTMLElement) => [...container.querySelectorAll('svg text')].map((t) => t.textContent)

    it('reads Income in the middle, and draws categories biggest first, then Not sorted yet, then Left over', () => {
      const { container } = render(<SankeyChart data={buildSankeyData(rows, {})} onSelect={() => {}} />)
      expect(labels(container)).toEqual(['Income $3,000', 'SHOP pay $3,000', 'Housing $1,500', 'Dining $40', 'Not sorted yet $900', 'Left over $560'])
      // Top to bottom, in that order
      const tops = ['Housing', 'Dining', 'Not sorted yet', 'Left over'].map((name) =>
        Number([...container.querySelectorAll('svg text')].find((t) => t.textContent?.startsWith(name))!.getAttribute('y')))
      expect(tops).toEqual([...tops].sort((a, b) => a - b))
      // No slider to merge sources: small ones fold into Other Income as they always did
      expect(container.querySelector('input[type="range"]')).toBeNull()
      expect(container.textContent).not.toMatch(/Merge sources/)
    })

    it('draws Not sorted yet as a dashed outline that still lists its rows', () => {
      const onSelect = vi.fn()
      const { container } = render(<SankeyChart data={buildSankeyData(rows, {})} onSelect={onSelect} />)
      const node = within(container).getByRole('button', { name: 'List the 1 transaction in Not sorted yet' })
      expect(node.getAttribute('fill')).toBe('none')
      expect(node.getAttribute('stroke-dasharray')).toBeTruthy()
      expect(node.getAttribute('pointer-events')).toBe('all')
      fireEvent.click(node)
      expect(onSelect).toHaveBeenLastCalledWith({ source: 'cat:Uncategorized' })
      // The others are filled
      expect(within(container).getByRole('button', { name: 'List the 1 transaction in Housing' }).getAttribute('stroke-dasharray')).toBeNull()
      const label = [...container.querySelectorAll('svg text')].find((t) => t.textContent?.startsWith('Not sorted yet'))
      expect(label?.getAttribute('font-style')).toBe('italic')
    })

    it('reads Went out in the middle when more went out than came in, with the difference on the left', () => {
      const { container } = render(<SankeyChart data={buildSankeyData([...rows.slice(1), row('pay', 1000, 'credit', 'Income', 'Payroll')], {})} />)
      expect(labels(container)).toContain('Went out $2,440')
      expect(labels(container)).toContain('More than came in $1,440')
      expect(labels(container).some((l) => l?.startsWith('Left over'))).toBe(false)
    })
  })
})
