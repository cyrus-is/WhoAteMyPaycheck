import { describe, it, expect } from 'vitest'
import { render } from '@testing-library/react'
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
})
