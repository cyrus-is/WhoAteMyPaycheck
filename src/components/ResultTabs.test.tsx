import { describe, it, expect, vi } from 'vitest'
import { useState } from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'
import { ResultTabs } from './ResultTabs'

type Id = 'transactions' | 'bills' | 'budget'

/** A panel that keeps what's typed in it, to show it stays mounted while hidden */
function Note({ name }: { name: string }) {
  const [text, setText] = useState('')
  return <input aria-label={name} value={text} onChange={(e) => setText(e.target.value)} />
}

function Tabs({ first = 'transactions', onChange = vi.fn() }: { first?: Id; onChange?: (id: Id) => void }) {
  const [active, setActive] = useState<Id>(first)
  return (
    <ResultTabs<Id>
      active={active}
      onChange={(id) => { onChange(id); setActive(id) }}
      tabs={[
        { id: 'transactions', label: 'Transactions', panel: <Note name="Search" /> },
        { id: 'bills', label: 'Bills and subscriptions', short: 'Bills', panel: <p>No bills</p> },
        { id: 'budget', label: 'Budget', panel: <Note name="Budget note" /> },
      ]}
    />
  )
}

const tab = (name: string) => screen.getByRole('tab', { name })
/** A tab's panel, shown or not */
const panelOf = (name: string) => document.getElementById(tab(name).getAttribute('aria-controls')!)!

describe('ResultTabs', () => {
  it('lists the tabs, the open one selected and the only one in the tab order, with its panel shown', () => {
    render(<Tabs />)
    expect(screen.getByRole('tablist', { name: 'Results' })).toBeInTheDocument()
    expect(screen.getAllByRole('tab').map((t) => t.getAttribute('aria-selected'))).toEqual(['true', 'false', 'false'])
    expect(screen.getAllByRole('tab').map((t) => t.tabIndex)).toEqual([0, -1, -1])
    const panel = screen.getByRole('tabpanel', { name: 'Transactions' })
    expect(tab('Transactions')).toHaveAttribute('aria-controls', panel.id)
    expect(panel).toContainElement(screen.getByLabelText('Search'))
    expect(panel).toHaveAttribute('tabindex', '0')
  })

  it('names a tab with a short label by its full one, which holds the short one', () => {
    render(<Tabs />)
    const bills = tab('Bills and subscriptions')
    expect(bills.querySelector('.result-tabs__short')).toHaveTextContent('Bills')
    expect(bills.querySelector('.result-tabs__long')).toHaveTextContent('Bills and subscriptions')
  })

  it('opens a tab clicked', () => {
    const onChange = vi.fn()
    render(<Tabs onChange={onChange} />)
    fireEvent.click(tab('Budget'))
    expect(onChange).toHaveBeenLastCalledWith('budget')
    expect(tab('Budget')).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('tabpanel', { name: 'Budget' })).toBeVisible()
  })

  it('moves along the tabs with the arrow keys, round from either end, opening each and focusing it', () => {
    render(<Tabs />)
    tab('Transactions').focus()
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowRight' })
    expect(tab('Bills and subscriptions')).toHaveFocus()
    expect(tab('Bills and subscriptions')).toHaveAttribute('aria-selected', 'true')
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowRight' })
    expect(tab('Budget')).toHaveFocus()
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowRight' })
    expect(tab('Transactions')).toHaveFocus()
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowLeft' })
    expect(tab('Budget')).toHaveFocus()
    expect(tab('Budget')).toHaveAttribute('aria-selected', 'true')
    expect(screen.getAllByRole('tab').map((t) => t.tabIndex)).toEqual([-1, -1, 0])
  })

  it('goes to the first tab on Home and the last on End, and leaves other keys alone', () => {
    render(<Tabs first="bills" />)
    tab('Bills and subscriptions').focus()
    fireEvent.keyDown(document.activeElement!, { key: 'End' })
    expect(tab('Budget')).toHaveFocus()
    fireEvent.keyDown(document.activeElement!, { key: 'Home' })
    expect(tab('Transactions')).toHaveFocus()
    expect(tab('Transactions')).toHaveAttribute('aria-selected', 'true')
    // Not taken: Tab moves on into the panel as the browser does it
    expect(fireEvent.keyDown(document.activeElement!, { key: 'Tab' })).toBe(true)
    expect(fireEvent.keyDown(document.activeElement!, { key: 'ArrowDown' })).toBe(true)
    expect(tab('Transactions')).toHaveFocus()
  })

  it('keeps the panels not open mounted but hidden, as the user left them', () => {
    render(<Tabs />)
    fireEvent.change(screen.getByLabelText('Search'), { target: { value: 'rent' } })
    fireEvent.click(tab('Budget'))
    expect(panelOf('Transactions')).not.toBeVisible()
    expect(screen.getByLabelText('Search')).toBeInTheDocument()
    fireEvent.click(tab('Transactions'))
    expect(screen.getByLabelText('Search')).toHaveValue('rent')
    expect(panelOf('Budget')).not.toBeVisible()
  })
})
