import { describe, it, expect, vi } from 'vitest'
import { useState } from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'
import { CategoryVisibilityToggle } from './CategoryVisibilityToggle'

const categoriesButton = () => screen.getByRole('button', { name: /^Categories/ })

/** The popover as App holds it, with the hidden set kept */
function Toggle({ first = new Set<string>(), onChange = vi.fn() }: { first?: Set<string>; onChange?: (hidden: Set<string>) => void }) {
  const [hidden, setHidden] = useState(first)
  const categories = [{ name: 'Housing', amount: 2000 }, { name: 'Dining', amount: 412.5 }, { name: 'Uncategorized', amount: 90 }]
  return <CategoryVisibilityToggle categories={categories} hidden={hidden} onChange={(next) => { onChange(next); setHidden(next) }} />
}

describe('CategoryVisibilityToggle', () => {
  it("opens from its button onto each category's total in whole dollars, with thousands separators", () => {
    render(
      <CategoryVisibilityToggle
        categories={[{ name: 'Housing', amount: 73092.4 }, { name: 'Dining', amount: 412.5 }]}
        hidden={new Set()}
        onChange={vi.fn()}
      />,
    )
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
    fireEvent.click(categoriesButton())
    expect(categoriesButton()).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByText('$73,092')).toBeInTheDocument()
    expect(screen.getByText('$413')).toBeInTheDocument()
  })

  it('names the rows not sorted yet as such, and hides them by their key', () => {
    const onChange = vi.fn()
    render(<CategoryVisibilityToggle categories={[{ name: 'Uncategorized', amount: 90 }]} hidden={new Set()} onChange={onChange} />)
    fireEvent.click(categoriesButton())
    fireEvent.click(screen.getByRole('checkbox', { name: /^Not sorted yet\s*\$90$/ }))
    expect(onChange).toHaveBeenCalledWith(new Set(['Uncategorized']))
  })

  it('hides and shows categories with the popover open, counting the hidden on its button', () => {
    const onChange = vi.fn()
    render(<Toggle onChange={onChange} />)
    fireEvent.click(categoriesButton())
    fireEvent.click(screen.getByRole('checkbox', { name: /^Housing/ }))
    fireEvent.click(screen.getByRole('checkbox', { name: /^Dining/ }))
    expect(onChange).toHaveBeenLastCalledWith(new Set(['Housing', 'Dining']))
    // Still open, for the next one
    expect(screen.getByRole('checkbox', { name: /^Housing/ })).not.toBeChecked()
    expect(categoriesButton()).toHaveAccessibleName('Categories 2 hidden')

    fireEvent.click(screen.getByRole('checkbox', { name: /^Housing/ }))
    expect(onChange).toHaveBeenLastCalledWith(new Set(['Dining']))
    expect(categoriesButton()).toHaveAccessibleName('Categories 1 hidden')
  })

  it('shows them all again from Show all, offered only while one is hidden', () => {
    const onChange = vi.fn()
    render(<Toggle first={new Set(['Dining', 'Uncategorized'])} onChange={onChange} />)
    expect(categoriesButton()).toHaveAccessibleName('Categories 2 hidden')
    fireEvent.click(categoriesButton())
    fireEvent.click(screen.getByRole('button', { name: 'Show all' }))
    expect(onChange).toHaveBeenLastCalledWith(new Set())
    expect(screen.queryByRole('button', { name: 'Show all' })).not.toBeInTheDocument()
    expect(screen.getAllByRole('checkbox').every((box) => (box as HTMLInputElement).checked)).toBe(true)
    expect(categoriesButton()).toHaveAccessibleName('Categories')
  })

  it('closes on Escape, giving the focus back to its button', () => {
    render(<Toggle />)
    fireEvent.click(categoriesButton())
    screen.getByRole('checkbox', { name: /^Dining/ }).focus()
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' })
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
    expect(categoriesButton()).toHaveFocus()
  })
})
