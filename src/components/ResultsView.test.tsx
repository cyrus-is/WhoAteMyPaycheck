import { afterEach, describe, it, expect, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'
import { useState } from 'react'
import type { ComponentProps } from 'react'
import { ResultsView } from './ResultsView'
import { buildSankeyData, partsOnly, withoutParts } from '../lib/sankey'
import type { SankeyData } from '../lib/sankey'
import { essentialsGroups } from '../lib/lenses/essentials'
import type { Transaction } from '../lib/types'

let next = 0
function tx(category: string, subcategory: string, amount: number, fields: Partial<Transaction> = {}): Transaction {
  next += 1
  return {
    id: `tx-${next}`, date: new Date(2026, 0, 1), description: `QWZX SHOP ${next}`, amount, type: 'debit', category, subcategory,
    sourceFile: 'card.csv', ...fields,
  }
}

const rows = [
  tx('Income', 'Payroll', 5000, { type: 'credit', description: 'PAYROLL' }),
  tx('Housing', 'Rent/Mortgage', 2000),
  tx('Housing', 'Utilities', 200),
  tx('Dining', 'Restaurant', 50),
  tx('Dining', 'Coffee Shop', 20),
  // One part: it has none to show
  tx('Transport', '', 60),
  tx('Other', '', 300),
]

type Given = Omit<ComponentProps<typeof ResultsView>, 'expandAll' | 'onExpandAll' | 'place'>

/** ResultsView as App gives it what useChart has: Expand all off to start, and turned on and off */
function Results(props: Given) {
  const [expandAll, setExpandAll] = useState(false)
  return <ResultsView {...props} expandAll={expandAll} onExpandAll={() => setExpandAll(!expandAll)} place={() => {}} />
}

/** Where it went with every category opened, whole and as a phone's pages, as useChart gives it */
function splitOf(whole: SankeyData) {
  return { whole, inAndOut: withoutParts(whole), inEach: partsOnly(whole) }
}

/** Where it went, as wide as a phone (`compact`) or wider: the chart with `expand` opened */
function renderSpending(compact: boolean, expand: string | null = null, chartRows = rows) {
  const handlers = { onSelect: vi.fn(), onToggle: vi.fn(), onSort: vi.fn() }
  render(<Results data={buildSankeyData(chartRows, {}, { expand })} split={splitOf(buildSankeyData(chartRows, {}, { split: true }))} compact={compact} {...handlers} />)
  return handlers
}

/** Needs and wants, which has no Expand all: Easy Cut opens into Dining and Entertainment */
function renderGroups(compact: boolean) {
  const handlers = { onSelect: vi.fn(), onToggle: vi.fn(), onSort: vi.fn() }
  const grouped = [...rows, tx('Entertainment', '', 12)]
  render(<Results data={buildSankeyData(grouped, {}, { groups: essentialsGroups(grouped, {}) })} split={null} compact={compact} {...handlers} />)
  return handlers
}

const node = (name: string, root: HTMLElement = document.body) => within(root).getByRole('button', { name })
const flowInto = (label: string) => [...document.querySelectorAll('svg path')].find((p) => p.textContent?.startsWith(`Income → ${label}\n`))!

afterEach(cleanup)

describe('ResultsView on a wide screen', () => {
  it('opens one category at a time from its node or its stream, as on main, with Expand all off', () => {
    const { onToggle, onSelect } = renderSpending(false)
    expect(node('Expand all')).toHaveAttribute('aria-pressed', 'false')
    fireEvent.click(node("Show what's in Housing"))
    expect(onToggle).toHaveBeenLastCalledWith('cat:Housing')
    // The stream into it does the same
    fireEvent.click(flowInto('Housing'))
    expect(onToggle).toHaveBeenCalledTimes(2)
    expect(onToggle).toHaveBeenLastCalledWith('cat:Housing')
    expect(onSelect).not.toHaveBeenCalled()
  })

  it('draws every category opened at once with Expand all, where a click lists rows and closes nothing', () => {
    const { onToggle, onSelect } = renderSpending(false)
    fireEvent.click(node('Expand all'))
    expect(node('Expand all')).toHaveAttribute('aria-pressed', 'true')
    expect(screen.queryByRole('button', { name: /^(Show|Hide) what's in/ })).toBeNull()
    const labels = [...document.querySelectorAll('svg text')].map((t) => t.textContent)
    expect(labels).toEqual(expect.arrayContaining(['Rent/Mortgage $2,000', 'Utilities $200', 'Restaurant $50', 'Coffee Shop $20']))
    // A category's node and its stream list its rows
    fireEvent.click(node('List the 2 transactions in Housing'))
    expect(onSelect).toHaveBeenLastCalledWith({ source: 'cat:Housing' })
    fireEvent.click(flowInto('Housing'))
    expect(onSelect).toHaveBeenCalledTimes(2)
    expect(onSelect).toHaveBeenLastCalledWith({ source: 'cat:Housing' })
    // A part lists its own
    fireEvent.click(node('List the 1 transaction in Housing: Utilities'))
    expect(onSelect).toHaveBeenLastCalledWith({ source: 'sub:Housing/Utilities' })
    expect(onToggle).not.toHaveBeenCalled()
    expect(document.body.textContent).toContain('Click a flow, a category or one of its parts to list its transactions.')

    fireEvent.click(node('Expand all'))
    expect(node("Show what's in Housing")).toBeInTheDocument()
  })

  it('offers no Expand all where no category has parts, nor in the other views', () => {
    renderSpending(false, null, rows.filter((row) => !['Housing', 'Dining'].includes(row.category)))
    expect(screen.queryByRole('button', { name: 'Expand all' })).toBeNull()
    cleanup()
    renderGroups(false)
    expect(screen.queryByRole('button', { name: 'Expand all' })).toBeNull()
    expect(document.body.textContent).toContain("A category also opens to show what's in it.")
  })
})

describe('ResultsView on a phone', () => {
  it('shows what came in and went out first, then what is in each category a page over', () => {
    renderSpending(true)
    const [first, second] = screen.getAllByRole('button', { name: /^(In and out|What's in each)$/ })
    expect(first).toHaveTextContent('In and out')
    expect(first).toHaveAttribute('aria-current', 'true')
    expect(second).not.toHaveAttribute('aria-current')
    const inAndOut = screen.getByRole('group', { name: 'In and out' })
    expect(inAndOut.textContent).not.toMatch(/Rent\/Mortgage/)
    const inEach = screen.getByRole('group', { name: "What's in each" })
    // Only the categories with parts, each with its parts
    expect(within(inEach).queryByRole('button', { name: /Transport/ })).toBeNull()
    expect(node('List the 1 transaction in Housing: Rent/Mortgage', inEach)).toBeInTheDocument()

    fireEvent.click(second)
    expect(second).toHaveAttribute('aria-current', 'true')
    expect(first).not.toHaveAttribute('aria-current')
  })

  it("lists a category's rows from a tap rather than opening it, a part's from the second page, and sorts what's not sorted yet", () => {
    const { onSelect, onToggle, onSort } = renderSpending(true)
    const inAndOut = screen.getByRole('group', { name: 'In and out' })
    fireEvent.click(node('List the 2 transactions in Housing', inAndOut))
    expect(onSelect).toHaveBeenLastCalledWith({ source: 'cat:Housing' })
    fireEvent.click(flowInto('Dining'))
    expect(onSelect).toHaveBeenLastCalledWith({ source: 'cat:Dining' })
    fireEvent.click(node('Sort the 1 transaction not sorted yet', inAndOut))
    expect(onSort).toHaveBeenCalledTimes(1)
    fireEvent.click(node('List the 1 transaction in Dining: Coffee Shop', screen.getByRole('group', { name: "What's in each" })))
    expect(onSelect).toHaveBeenLastCalledWith({ source: 'sub:Dining/Coffee Shop' })
    expect(onToggle).not.toHaveBeenCalled()
  })

  it('draws a category opened on a wider screen closed, on the first page', () => {
    renderSpending(true, 'cat:Housing')
    expect(screen.getByRole('group', { name: 'In and out' }).textContent).not.toMatch(/Rent\/Mortgage/)
  })

  it('has no pages where no category has parts, nor in the other views, where a tap opens a group', () => {
    renderSpending(true, null, rows.filter((row) => !['Housing', 'Dining'].includes(row.category)))
    expect(screen.queryByRole('button', { name: 'In and out' })).toBeNull()
    cleanup()
    const { onToggle } = renderGroups(true)
    expect(screen.queryByRole('button', { name: 'In and out' })).toBeNull()
    fireEvent.click(node("Show what's in Easy Cut"))
    expect(onToggle).toHaveBeenLastCalledWith('cat:Easy Cut')
  })
})
