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

  it.each([
    ['To', { start: '2024-03-01', end: '' }],
    ['From', { start: '', end: '2024-03-31' }],
  ])("names all the data's days, as the chart shows them, with %s cleared", (_, range) => {
    render(<Picker first={range} />)
    expect(periodButton()).toHaveAccessibleName('Period: Jan 4 to Dec 27, 2024')
    open()
    expect(screen.getByRole('button', { name: 'All time' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('names days typed the wrong way round first to last, leaving them in the fields as typed', () => {
    const onChange = vi.fn()
    render(<Picker first={{ start: '2024-03-01', end: '2024-03-31' }} onChange={onChange} />)
    open()
    fireEvent.change(screen.getByLabelText('To'), { target: { value: '2024-02-10' } })
    expect(onChange).toHaveBeenLastCalledWith({ start: '2024-03-01', end: '2024-02-10' })
    expect(periodButton()).toHaveAccessibleName('Period: Feb 10 to Mar 1, 2024')
    expect(screen.getByLabelText('From')).toHaveValue('2024-03-01')
    expect(screen.getByLabelText('To')).toHaveValue('2024-02-10')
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
    // Each picks from all of the data's days: picked past the other end, the two are put in order
    for (const field of [screen.getByLabelText('From'), screen.getByLabelText('To')]) {
      expect(field).toHaveAttribute('min', '2024-01-04')
      expect(field).toHaveAttribute('max', '2024-12-27')
    }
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
