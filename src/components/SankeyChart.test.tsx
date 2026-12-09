import { describe, it, expect, vi } from 'vitest'
import { fireEvent, render, within } from '@testing-library/react'
import { SankeyChart } from './SankeyChart'
import type { SankeyData } from '../lib/sankey'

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
  it('keeps the flows wide when a column holds more nodes than the height fits', () => {
    const { container } = render(
      <SankeyChart
        data={crowdedChart()}
        mergeThreshold={0}
        onMergeThresholdChange={() => {}}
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
        { id: 'spending', label: 'Spending', value: 100, color: '#000', transactionIds: ['a', 'b'] },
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
      <SankeyChart data={data} mergeThreshold={0} onMergeThresholdChange={() => {}} onSelect={onSelect} />,
    )
    const flow = [...container.querySelectorAll('svg path')].find((p) => p.textContent?.startsWith('Spending → Dining'))
    fireEvent.click(flow!)
    expect(onSelect).toHaveBeenLastCalledWith({ label: 'Dining', transactionIds: ['a', 'b'] })
    // The keyboard reaches the nodes; each flow's rows are its node's
    expect(flow!.getAttribute('tabindex')).toBeNull()

    fireEvent.keyDown(within(container).getByRole('button', { name: 'List the 1 transaction in Pay' }), { key: 'Enter' })
    expect(onSelect).toHaveBeenLastCalledWith({ label: 'Pay', transactionIds: ['p'] })
    expect(container.textContent).toContain('Click a flow or a category to list its transactions.')
  })
})
