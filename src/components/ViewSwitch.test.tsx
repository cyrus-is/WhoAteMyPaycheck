import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'
import { ViewSwitch } from './ViewSwitch'

describe('ViewSwitch', () => {
  it('names the three views, in order, as one group', () => {
    render(<ViewSwitch view="spending" onChange={() => {}} />)
    const group = screen.getByRole('group', { name: 'View' })
    expect([...group.querySelectorAll('button')].map((b) => b.textContent)).toEqual(['Where it went', 'Needs and wants', 'Tax deductions'])
  })

  it('marks the view shown as pressed, and only that one', () => {
    render(<ViewSwitch view="essentials" onChange={() => {}} />)
    expect(screen.getByRole('button', { name: 'Needs and wants' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'Where it went' })).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getByRole('button', { name: 'Tax deductions' })).toHaveAttribute('aria-pressed', 'false')
  })

  it('switches to the view picked', () => {
    const onChange = vi.fn()
    render(<ViewSwitch view="spending" onChange={onChange} />)
    fireEvent.click(screen.getByRole('button', { name: 'Needs and wants' }))
    expect(onChange).toHaveBeenLastCalledWith('essentials')
    fireEvent.click(screen.getByRole('button', { name: 'Where it went' }))
    expect(onChange).toHaveBeenLastCalledWith('spending')
  })

  it('lets Tax deductions be picked always, with no tooltip saying what it needs', () => {
    const onChange = vi.fn()
    render(<ViewSwitch view="spending" onChange={onChange} />)
    const tax = screen.getByRole('button', { name: 'Tax deductions' })
    expect(tax).not.toBeDisabled()
    expect(tax).not.toHaveAttribute('title')
    fireEvent.click(tax)
    expect(onChange).toHaveBeenCalledWith('tax-us')
  })
})
