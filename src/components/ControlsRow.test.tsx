import { describe, it, expect, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'
import { ControlsRow } from './ControlsRow'

const period = { range: { start: '2026-01-01', end: '2026-03-31' }, minDate: '2026-01-01', maxDate: '2026-03-31', onChange: vi.fn() }
const categories = { categories: [{ name: 'Housing', amount: 2000 }], hidden: new Set<string>(), onChange: vi.fn() }
const person = { people: ['Jane Doe', 'John Doe'], unnamed: false, person: null, onChoose: vi.fn() }

describe('ControlsRow', () => {
  it('holds the view, the period, whose spending and the categories, in that order', () => {
    const { container } = render(<ControlsRow view="spending" onView={vi.fn()} period={period} person={person} categories={categories} />)
    expect(screen.getByRole('group', { name: 'View' })).toBeInTheDocument()
    const more = container.querySelector('.controls__more')!
    expect([...more.children].map((c) => c.textContent!.trim())).toEqual(['Jan 1 to Mar 31, 2026Jan 1 to Mar 31', 'EveryoneJane DoeJohn Doe', 'Categories'])
  })

  it('offers whose spending only once two people are named', () => {
    render(<ControlsRow view="spending" onView={vi.fn()} period={period} person={{ ...person, people: ['Jane Doe'] }} categories={categories} />)
    expect(screen.queryByRole('combobox', { name: 'Whose spending' })).not.toBeInTheDocument()
  })

  it('leaves out the period before rows load, and the categories off the Where it went view', () => {
    render(<ControlsRow view="essentials" onView={vi.fn()} period={null} categories={{ ...categories, categories: [] }} />)
    expect(screen.queryByRole('button', { name: /^Period:/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Categories/ })).not.toBeInTheDocument()
  })

  it('switches the view', () => {
    const onView = vi.fn()
    render(<ControlsRow view="spending" onView={onView} period={period} categories={categories} />)
    fireEvent.click(screen.getByRole('button', { name: 'Tax deductions' }))
    expect(onView).toHaveBeenCalledWith('tax-us')
  })
})
