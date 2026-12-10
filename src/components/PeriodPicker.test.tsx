import { describe, it, expect, vi } from 'vitest'
import { useState } from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'
import { PeriodPicker } from './PeriodPicker'
import type { DateRange } from '../lib/dateRange'

/** The picker over a year of data that ends partway through December, as App holds it */
function Picker({ first = { start: '2024-01-04', end: '2024-12-27' }, onChange = vi.fn() }: { first?: DateRange; onChange?: (r: DateRange) => void }) {
  const [range, setRange] = useState(first)
  return (
    <PeriodPicker range={range} minDate="2024-01-04" maxDate="2024-12-27" onChange={(r) => { onChange(r); setRange(r) }} />
  )
}

const periodButton = () => screen.getByRole('button', { name: /^Period: / })
const open = () => fireEvent.click(periodButton())

describe('PeriodPicker', () => {
  it('names the period on its button, with the year on a phone only when the days cross one', () => {
    render(<Picker />)
    expect(periodButton()).toHaveAccessibleName('Period: Jan 4 to Dec 27, 2024')
    expect(periodButton()).toHaveAttribute('aria-expanded', 'false')
    expect(periodButton().querySelector('.controls__narrow')).toHaveTextContent(/^Jan 4 to Dec 27$/)
  })

  it('names the data\'s days while no period is set', () => {
    render(<Picker first={{ start: '', end: '' }} />)
    expect(periodButton()).toHaveAccessibleName('Period: Jan 4 to Dec 27, 2024')
  })

  it('opens on the quick picks, the one in view pressed, and the From and To days', () => {
    render(<Picker />)
    open()
    expect(periodButton()).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByRole('button', { name: 'All time' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'Last month' })).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getByLabelText('From')).toHaveValue('2024-01-04')
    expect(screen.getByLabelText('To')).toHaveValue('2024-12-27')
  })

  it('sets the days of each quick pick, closes, and gives the focus back to its button', () => {
    const onChange = vi.fn()
    render(<Picker onChange={onChange} />)
    const picks: [string, DateRange, string][] = [
      ['Last month', { start: '2024-11-01', end: '2024-11-30' }, 'Nov 1 to Nov 30, 2024'],
      ['Last 3 months', { start: '2024-09-01', end: '2024-11-30' }, 'Sep 1 to Nov 30, 2024'],
      ['Last year', { start: '2023-12-01', end: '2024-11-30' }, 'Dec 1, 2023 to Nov 30, 2024'],
      ['All time', { start: '2024-01-04', end: '2024-12-27' }, 'Jan 4 to Dec 27, 2024'],
    ]
    for (const [name, days, label] of picks) {
      open()
      const pick = screen.getByRole('button', { name })
      pick.focus()
      fireEvent.click(pick)
      expect(onChange).toHaveBeenLastCalledWith(days)
      expect(screen.queryByRole('button', { name })).not.toBeInTheDocument()
      expect(periodButton()).toHaveFocus()
      expect(periodButton()).toHaveAccessibleName(`Period: ${label}`)
    }
    // Opened again, the pick made is the one pressed
    open()
    expect(screen.getByRole('button', { name: 'All time' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('takes days typed into From and To, staying open, and presses no quick pick for them', () => {
    const onChange = vi.fn()
    render(<Picker onChange={onChange} />)
    open()
    fireEvent.change(screen.getByLabelText('From'), { target: { value: '2024-02-03' } })
    expect(onChange).toHaveBeenLastCalledWith({ start: '2024-02-03', end: '2024-12-27' })
    fireEvent.change(screen.getByLabelText('To'), { target: { value: '2024-03-31' } })
    expect(onChange).toHaveBeenLastCalledWith({ start: '2024-02-03', end: '2024-03-31' })
    expect(screen.getByLabelText('To')).toHaveAttribute('min', '2024-02-03')
    expect(screen.getByLabelText('From')).toHaveAttribute('max', '2024-03-31')
    expect(periodButton()).toHaveAccessibleName('Period: Feb 3 to Mar 31, 2024')
    expect(screen.queryAllByRole('button', { pressed: true })).toEqual([])
  })

  it('closes on Escape, giving the focus back to its button', () => {
    render(<Picker />)
    open()
    screen.getByLabelText('From').focus()
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' })
    expect(screen.queryByLabelText('From')).not.toBeInTheDocument()
    expect(periodButton()).toHaveFocus()
  })
})
