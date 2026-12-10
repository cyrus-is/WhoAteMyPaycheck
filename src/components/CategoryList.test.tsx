import { afterEach, describe, it, expect, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'
import { CategoryList } from './CategoryList'
import type { CategoryRow } from '../lib/categoryRows'

function row(label: string, amount: number, fields: Partial<CategoryRow> = {}): CategoryRow {
  return { id: `cat:${label}`, label, amount, share: amount / 1000, bar: amount / 400, color: '#68d391', unsorted: false, action: 'list', ...fields }
}

function renderList(rows: CategoryRow[], limit?: number) {
  const handlers = { onToggle: vi.fn(), onSelect: vi.fn(), onSort: vi.fn() }
  render(<CategoryList rows={rows} limit={limit} {...handlers} />)
  return handlers
}

afterEach(cleanup)

describe('CategoryList', () => {
  it('names each row with its amount and share, over a bar as long as it is against the biggest', () => {
    renderList([row('Housing', 400, { color: '#fc8181' }), row('Dining', 3)])
    const housing = screen.getByRole('button', { name: 'Housing $400 40%' })
    expect(housing.querySelector<HTMLElement>('.category-row__bar')).toHaveStyle({ width: '100%', background: '#fc8181' })
    // Under 1% isn't 0%
    expect(screen.getByRole('button', { name: 'Dining $3 <1%' })).toBeInTheDocument()
  })

  it('does on a tap what a click on the node does', () => {
    const { onToggle, onSelect, onSort } = renderList([
      row('Housing', 400, { action: 'open' }),
      row('Not sorted yet', 200, { id: 'cat:Uncategorized', action: 'sort', unsorted: true }),
      row('Dining', 100),
    ])
    fireEvent.click(screen.getByRole('button', { name: /^Housing/ }))
    expect(onToggle).toHaveBeenCalledWith('cat:Housing')
    fireEvent.click(screen.getByRole('button', { name: /^Not sorted yet/ }))
    expect(onSort).toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: /^Dining/ }))
    expect(onSelect).toHaveBeenCalledWith({ source: 'cat:Dining' })
    // Not sorted yet is drawn as an outline, as in the chart
    expect(screen.getByRole('button', { name: /^Not sorted yet/ })).toHaveClass('category-row--unsorted')
    expect(screen.getByRole('button', { name: /^Housing/ })).toHaveAttribute('aria-expanded', 'false')
    expect(screen.getByRole('button', { name: /^Dining/ })).not.toHaveAttribute('aria-expanded')
  })

  it('lists the parts of the one opened under it, each listing its rows', () => {
    const { onSelect } = renderList([
      row('Housing', 400, { action: 'open', parts: [row('Rent/Mortgage', 300, { id: 'sub:Housing/Rent/Mortgage' }), row('Utilities', 100)] }),
      row('Dining', 100),
    ])
    expect(screen.getByRole('button', { name: /^Housing/ })).toHaveAttribute('aria-expanded', 'true')
    const lists = screen.getAllByRole('list')
    expect(lists).toHaveLength(2)
    fireEvent.click(screen.getByRole('button', { name: /^Rent\/Mortgage/ }))
    expect(onSelect).toHaveBeenCalledWith({ source: 'sub:Housing/Rent/Mortgage' })
  })

  it('shows the biggest first, then the rest on request', () => {
    const rows = Array.from({ length: 11 }, (_, i) => row(`Category ${i + 1}`, 110 - i))
    renderList(rows)
    expect(screen.getAllByRole('button', { name: /^Category/ })).toHaveLength(8)
    fireEvent.click(screen.getByRole('button', { name: 'Show 3 more' }))
    expect(screen.getAllByRole('button', { name: /^Category/ })).toHaveLength(11)
    expect(screen.queryByRole('button', { name: /^Show \d+ more/ })).toBeNull()
  })

  it("shows one more rather than a button for it, and a row opened past the first ones", () => {
    renderList(Array.from({ length: 9 }, (_, i) => row(`Category ${i + 1}`, 110 - i)))
    expect(screen.getAllByRole('button', { name: /^Category/ })).toHaveLength(9)
    cleanup()
    const rows = Array.from({ length: 12 }, (_, i) => row(`Category ${i + 1}`, 110 - i))
    rows[9] = { ...rows[9], action: 'open', parts: [row('Part', 50)] }
    renderList(rows)
    expect(screen.getAllByRole('button', { name: /^Category/ })).toHaveLength(10)
    expect(screen.getByRole('button', { name: 'Show 2 more' })).toBeInTheDocument()
  })
})
