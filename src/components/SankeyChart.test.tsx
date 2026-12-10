import { describe, it, expect, vi } from 'vitest'
import { useState } from 'react'
import { fireEvent, render, within } from '@testing-library/react'
import { SankeyChart } from './SankeyChart'
import type { ChartPick, SankeyData } from '../lib/sankey'
import { buildSankeyData } from '../lib/sankey'
import { SUBCATEGORY_TAXONOMY } from '../lib/taxonomy'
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

/** Runs `draw` with the chart's box 360px wide, as on a phone, and each label 50px long */
function onAPhone(draw: () => void) {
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
    draw()
  } finally {
    vi.unstubAllGlobals()
    if (original) Object.defineProperty(SVGElement.prototype, 'getComputedTextLength', original)
    else delete (SVGElement.prototype as { getComputedTextLength?: unknown }).getComputedTextLength
  }
}

/** Runs `draw` with the chart's box `width` wide, and each label 50px long */
function onAWideScreen(width: number, draw: () => void) {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(private report: (entries: { contentRect: { width: number } }[]) => void) {}
      observe() {
        this.report([{ contentRect: { width } }])
      }
      disconnect() {}
    },
  )
  Object.defineProperty(SVGElement.prototype, 'getComputedTextLength', { configurable: true, value: () => 50 })
  try {
    draw()
  } finally {
    vi.unstubAllGlobals()
    Reflect.deleteProperty(SVGElement.prototype, 'getComputedTextLength')
  }
}

describe('SankeyChart', () => {
  it('is laid out at its real width on a narrow screen, with labels it can read', () => {
    onAPhone(() => {
      const { container } = render(
        <SankeyChart data={crowdedChart()} />,
      )
      const svg = container.querySelector('svg')
      expect(svg?.getAttribute('viewBox')?.split(' ')[2]).toBe('360')
      const sizes = new Set([...container.querySelectorAll('svg text')].map((t) => t.getAttribute('font-size')))
      expect([...sizes]).toEqual(['12px'])
    })
  })

  it('keeps the flows wide when a column holds more nodes than the height fits', () => {
    const { container } = render(<SankeyChart data={crowdedChart()} />)
    // d3-sankey drew every flow 0px wide here, shown as 1px hairlines.
    const widths = [...container.querySelectorAll('svg path')].map((p) => Number(p.getAttribute('stroke-width')))
    expect(widths).toHaveLength(53)
    for (const w of widths) expect(w).toBeGreaterThan(3)

    const viewBoxHeight = Number(container.querySelector('svg')?.getAttribute('viewBox')?.split(' ')[3])
    expect(viewBoxHeight).toBeGreaterThan(500)
  })

  it("lists a flow's or a node's rows when clicked, and a node's from the keyboard; the stream into a category does what the category does", () => {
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
    const path = (start: string) => [...container.querySelectorAll('svg path')].find((p) => p.textContent?.startsWith(start))!
    fireEvent.click(path('Pay → Went out'))
    expect(onSelect).toHaveBeenLastCalledWith({ source: 'income:Pay', target: 'spending' })
    const flow = path('Went out → Dining')
    fireEvent.click(flow)
    expect(onSelect).toHaveBeenLastCalledWith({ source: 'cat:Dining' })
    // The keyboard reaches the nodes; each flow's rows are its node's
    expect(flow.getAttribute('tabindex')).toBeNull()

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

    it('opens the Sort screen from Not sorted yet when it can, rather than listing its rows', () => {
      const onSelect = vi.fn()
      const onSort = vi.fn()
      const { container } = render(<SankeyChart data={buildSankeyData(rows, {})} onSelect={onSelect} onSort={onSort} />)
      expect(within(container).queryByRole('button', { name: 'List the 1 transaction in Not sorted yet' })).toBeNull()
      fireEvent.click(within(container).getByRole('button', { name: 'Sort the 1 transaction not sorted yet' }))
      expect(onSort).toHaveBeenCalledTimes(1)
      expect(onSelect).not.toHaveBeenCalled()
      // The others still list their rows
      fireEvent.click(within(container).getByRole('button', { name: 'List the 1 transaction in Housing' }))
      expect(onSelect).toHaveBeenLastCalledWith({ source: 'cat:Housing' })
    })

    describe('opening a category', () => {
      const open = [
        row('pay', 3000, 'credit', 'Income', 'Payroll'),
        row('r', 90, 'debit', 'Dining', 'Restaurant'),
        row('c', 30, 'debit', 'Dining', 'Coffee Shop'),
        row('d', 20, 'debit', 'Dining', ''),
        // One part each: Simple mode's own words fold to the category's name, as a bank's label does
        row('h', 1500, 'debit', 'Housing', 'my rent'),
        row('t', 60, 'debit', 'Transport', ''),
        row('u', 900, 'debit', 'Other', ''),
      ]

      /** The chart as App draws it: one category at a time opened by its own toggle */
      function Openable({ onSelect = () => {}, groups, onSort }: { onSelect?: (pick: ChartPick) => void; groups?: Record<string, string>; onSort?: () => void }) {
        const [expanded, setExpanded] = useState<string | null>(null)
        const data = buildSankeyData(open, {}, { expand: expanded, groups })
        return <SankeyChart data={data} onSelect={onSelect} onSort={onSort} onToggle={(id) => setExpanded((now) => (now === id ? null : id))} />
      }

      it('opens a clicked category into its parts, and closes it on a second click', () => {
        const { container } = render(<Openable />)
        const dining = within(container).getByRole('button', { name: "Show what's in Dining" })
        expect(dining.getAttribute('aria-expanded')).toBe('false')
        expect(labels(container)).not.toContain('Restaurant $90')

        fireEvent.click(dining)
        const opened = within(container).getByRole('button', { name: "Hide what's in Dining" })
        expect(opened.getAttribute('aria-expanded')).toBe('true')
        expect(labels(container)).toEqual(expect.arrayContaining(['Restaurant $90', 'Coffee Shop $30', 'Dining $20']))

        fireEvent.click(opened)
        expect(within(container).getByRole('button', { name: "Show what's in Dining" }).getAttribute('aria-expanded')).toBe('false')
        expect(labels(container)).not.toContain('Restaurant $90')
      })

      it('opens a category from a click on the stream into it as from its node, and closes it from either', () => {
        const { container } = render(<Openable />)
        const stream = () => [...container.querySelectorAll('svg path')].find((p) => p.textContent?.startsWith('Income → Dining\n'))!
        fireEvent.click(stream())
        expect(within(container).getByRole('button', { name: "Hide what's in Dining" }).getAttribute('aria-expanded')).toBe('true')
        expect(labels(container)).toContain('Restaurant $90')
        fireEvent.click(stream())
        expect(within(container).getByRole('button', { name: "Show what's in Dining" }).getAttribute('aria-expanded')).toBe('false')
        fireEvent.click(within(container).getByRole('button', { name: "Show what's in Dining" }))
        fireEvent.click(stream())
        expect(labels(container)).not.toContain('Restaurant $90')
        // The stream into Not sorted yet sorts it, as its node does
        const onSort = vi.fn()
        const sorting = render(<Openable onSort={onSort} />).container
        fireEvent.click([...sorting.querySelectorAll('svg path')].find((p) => p.textContent?.startsWith('Income → Not sorted yet'))!)
        expect(onSort).toHaveBeenCalledTimes(1)
      })

      it('draws every category opened at once, where a click on a category, its stream or a part lists rows and closes nothing', () => {
        const onSelect = vi.fn()
        const { container } = render(<SankeyChart data={buildSankeyData(open, {}, { split: true })} onSelect={onSelect} />)
        expect(labels(container)).toEqual(expect.arrayContaining(['Restaurant $90', 'Coffee Shop $30', 'Dining $20']))
        expect(within(container).queryByRole('button', { name: /what's in/ })).toBeNull()
        const dining = within(container).getByRole('button', { name: 'List the 3 transactions in Dining' })
        expect(dining.getAttribute('aria-expanded')).toBeNull()
        fireEvent.click(dining)
        expect(onSelect).toHaveBeenLastCalledWith({ source: 'cat:Dining' })
        fireEvent.click([...container.querySelectorAll('svg path')].find((p) => p.textContent?.startsWith('Income → Dining\n'))!)
        expect(onSelect).toHaveBeenLastCalledWith({ source: 'cat:Dining' })
        fireEvent.click([...container.querySelectorAll('svg path')].find((p) => p.textContent?.startsWith('Dining → Coffee Shop'))!)
        expect(onSelect).toHaveBeenLastCalledWith({ source: 'cat:Dining', target: 'sub:Dining/Coffee Shop' })
        fireEvent.click(within(container).getByRole('button', { name: 'List the 1 transaction in Dining: Restaurant' }))
        expect(onSelect).toHaveBeenLastCalledWith({ source: 'sub:Dining/Restaurant' })
        // Still all drawn
        expect(labels(container)).toContain('Restaurant $90')
        expect(container.textContent).toContain('Click a flow, a category or one of its parts to list its transactions.')
      })

      it('marks the budget on the category nodes, not on their parts, with every category opened', () => {
        const { container } = render(<SankeyChart data={buildSankeyData(open, {}, { split: true })} budgetOverlay={{ Dining: 100, Housing: 1000, Restaurant: 50 }} />)
        const ghosts = [...container.querySelectorAll('.budget-overlay rect')]
        expect(ghosts).toHaveLength(2)
        const nodeX = (name: string) => [...container.querySelectorAll('svg rect')].find((r) => r.parentElement?.textContent?.startsWith(name))?.getAttribute('x')
        expect(ghosts.map((g) => g.getAttribute('x'))).toEqual([nodeX('Housing'), nodeX('Dining $140')])
      })

      it("doesn't offer to open a category of one part: it lists its rows", () => {
        const onSelect = vi.fn()
        const { container } = render(<Openable onSelect={onSelect} />)
        for (const [name, id] of [['Housing', 'cat:Housing'], ['Transport', 'cat:Transport']]) {
          expect(within(container).queryByRole('button', { name: `Show what's in ${name}` })).toBeNull()
          const node = within(container).getByRole('button', { name: `List the 1 transaction in ${name}` })
          expect(node.getAttribute('aria-expanded')).toBeNull()
          fireEvent.click(node)
          expect(onSelect).toHaveBeenLastCalledWith({ source: id })
        }
      })

      it('opens and closes from the keyboard, and keeps the focus on the category', () => {
        const { container } = render(<Openable />)
        const dining = within(container).getByRole('button', { name: "Show what's in Dining" })
        dining.focus()
        fireEvent.keyDown(dining, { key: 'Enter' })
        const opened = within(container).getByRole('button', { name: "Hide what's in Dining" })
        expect(opened.getAttribute('aria-expanded')).toBe('true')
        // Drawn anew, and the keyboard is still on it
        expect(opened).not.toBe(dining)
        expect(document.activeElement).toBe(opened)

        fireEvent.keyDown(opened, { key: ' ' })
        const closed = within(container).getByRole('button', { name: "Show what's in Dining" })
        expect(closed.getAttribute('aria-expanded')).toBe('false')
        expect(document.activeElement).toBe(closed)
      })

      it('on a phone, draws the flow into an opened category straight, with no label longer than its node', () => {
        onAPhone(() => {
          const { container } = render(<Openable />)
          fireEvent.click(within(container).getByRole('button', { name: "Show what's in Dining" }))
          // Each label here is 50px long: Dining's node is too short for its own, so it has none
          const node = within(container).getByRole('button', { name: "Hide what's in Dining" })
          expect(Number(node.getAttribute('height'))).toBeLessThan(58)
          expect(labels(container).some((l) => l?.startsWith('Dining $140'))).toBe(false)
          // Level with the flow into it, so a wide flow doesn't bend across the narrow gap before it
          const flow = [...container.querySelectorAll('svg path')].find((p) => p.textContent?.startsWith('Income → Dining'))!
          const ys = flow.getAttribute('d')!.match(/-?[\d.]+/g)!.map(Number).filter((_, i) => i % 2 === 1)
          expect(ys[0]).toBeCloseTo(ys[ys.length - 1])
        })
      })

      it("lists a part's rows, naming each part with its category, so no two buttons share a name", () => {
        const onSelect = vi.fn()
        const { container } = render(<Openable onSelect={onSelect} />)
        fireEvent.click(within(container).getByRole('button', { name: "Show what's in Dining" }))
        fireEvent.click(within(container).getByRole('button', { name: 'List the 1 transaction in Dining: Coffee Shop' }))
        expect(onSelect).toHaveBeenLastCalledWith({ source: 'sub:Dining/Coffee Shop' })
        // The part named after its category
        fireEvent.click(within(container).getByRole('button', { name: 'List the 1 transaction in Dining: Dining' }))
        expect(onSelect).toHaveBeenLastCalledWith({ source: 'sub:Dining/Dining' })
        const names = within(container).getAllByRole('button').map((b) => b.getAttribute('aria-label'))
        expect(new Set(names).size).toBe(names.length)
        // The flows are the mouse's: each lists what a node does
        expect(container.querySelector('svg path[role="button"]')).toBeNull()
        // Not sorted yet doesn't open: it lists its rows
        fireEvent.click(within(container).getByRole('button', { name: 'List the 1 transaction in Not sorted yet' }))
        expect(onSelect).toHaveBeenLastCalledWith({ source: 'cat:Uncategorized' })
        expect(container.textContent).toContain("Click a flow or a category to list its transactions. A category also opens to show what's in it.")
      })

      it("draws a group's rows not sorted yet as Not sorted yet is drawn", () => {
        // A part not sorted yet lists its rows, even where Not sorted yet as a whole would sort them
        const { container } = render(<Openable groups={{ r: 'Personal', u: 'Personal' }} onSort={() => {}} />)
        fireEvent.click(within(container).getByRole('button', { name: "Show what's in Personal" }))
        const unsorted = within(container).getByRole('button', { name: 'List the 1 transaction in Personal: Not sorted yet' })
        expect(unsorted.getAttribute('fill')).toBe('none')
        expect(unsorted.getAttribute('stroke-dasharray')).toBeTruthy()
        const label = [...container.querySelectorAll('svg text')].find((t) => t.textContent?.startsWith('Not sorted yet'))
        expect(label?.getAttribute('font-style')).toBe('italic')
        // Its flow in takes its color, as the flow into Not sorted yet does, not Personal's
        const flowInto = (name: string) => [...container.querySelectorAll('svg path')].find((p) => p.textContent?.startsWith(`Personal → ${name}`))
        expect(flowInto('Not sorted yet')?.getAttribute('stroke')).toBe('#718096')
        // Dining, beside it, is a part as any other
        expect(within(container).getByRole('button', { name: 'List the 1 transaction in Personal: Dining' }).getAttribute('fill')).not.toBe('none')
        expect(flowInto('Dining')?.getAttribute('stroke')).toBe('#a0aec0')
      })

      it('with parts, is laid out at the width there is, its labels beside their nodes, the first column\'s before them', () => {
        onAWideScreen(700, () => {
          const { container } = render(<SankeyChart data={buildSankeyData(open, {}, { split: true })} onSelect={() => {}} />)
          expect(container.querySelector('svg')?.getAttribute('viewBox')?.split(' ')[2]).toBe('700')
          const texts = [...container.querySelectorAll('svg text')]
          expect(new Set(texts.map((t) => t.getAttribute('font-size')))).toEqual(new Set(['11px']))
          const anchor = (start: string) => texts.find((t) => t.textContent?.startsWith(start))?.getAttribute('text-anchor')
          expect([anchor('SHOP pay'), anchor('Income'), anchor('Dining $140'), anchor('Restaurant')]).toEqual(['end', 'start', 'start', 'start'])
          // Each label is clear of the next column: the parts' within the chart
          const x = (start: string) => Number(texts.find((t) => t.textContent?.startsWith(start))?.getAttribute('x'))
          const node = (name: string) => within(container).getByRole('button', { name })
          expect(x('Dining $140') + 50).toBeLessThanOrEqual(Number(node('List the 1 transaction in Dining: Restaurant').getAttribute('x')) - 4)
          // Within the chart, 2px in from each side
          expect(x('Restaurant') + 50).toBeLessThanOrEqual(696)
          expect(x('SHOP pay') - 50).toBeGreaterThanOrEqual(0)
        })
      })

      it('grows taller with more parts, the parts no closer than the labels beside them need', () => {
        // Every part of every category: 51 in the last column
        const many = [row('pay', 90000, 'credit', 'Income', 'Payroll'), ...Object.entries(SUBCATEGORY_TAXONOMY)
          .filter(([category]) => !['Income', 'Transfer', 'Other'].includes(category))
          .flatMap(([category, parts]) => parts.map((part, i) => row(`${category}-${i}`, 10 + i, 'debit', category, part)))]
        const data = buildSankeyData(many, {}, { split: true })
        const count = data.nodes.filter((n) => n.kind === 'part').length
        expect(count).toBeGreaterThan(40)
        const { container } = render(<SankeyChart data={data} onSelect={() => {}} />)
        const height = Number(container.querySelector('svg')?.getAttribute('viewBox')?.split(' ')[3])
        expect(height).toBeGreaterThanOrEqual(2 * (count - 1) * 14)
        // Each part's label is level with its middle: the middles are 14px apart or more, more than an 11px label's height
        const middles = within(container).getAllByRole('button', { name: /^List the \d+ transactions? in [^:]+: / })
          .map((rect) => Number(rect.getAttribute('y')) + Number(rect.getAttribute('height')) / 2)
          .sort((a, b) => a - b)
        expect(middles).toHaveLength(count)
        for (let i = 1; i < middles.length; i++) expect(middles[i] - middles[i - 1]).toBeGreaterThanOrEqual(14)
      })

      it('is drawn wider with a category open, on a wide screen', () => {
        const { container } = render(<Openable />)
        const width = () => container.querySelector('svg')?.getAttribute('viewBox')?.split(' ')[2]
        expect(width()).toBe('900')
        fireEvent.click(within(container).getByRole('button', { name: "Show what's in Dining" }))
        expect(width()).toBe('1200')
      })
    })

    it('reads Went out in the middle when more went out than came in, with the difference on the left', () => {
      const { container } = render(<SankeyChart data={buildSankeyData([...rows.slice(1), row('pay', 1000, 'credit', 'Income', 'Payroll')], {})} />)
      expect(labels(container)).toContain('Went out $2,440')
      expect(labels(container)).toContain('More than came in $1,440')
      expect(labels(container).some((l) => l?.startsWith('Left over'))).toBe(false)
    })
  })
})
