import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'
import { LensSwitcher } from './LensSwitcher'
import type { LensId } from '../lib/lenses/types'

describe('LensSwitcher', () => {
  it('renders all three lens buttons', () => {
    render(<LensSwitcher active="spending" onChange={() => {}} />)
    expect(screen.getByText('Spending')).toBeInTheDocument()
    expect(screen.getByText('Tax (US)')).toBeInTheDocument()
    expect(screen.getByText('Essentials')).toBeInTheDocument()
  })

  it('marks the active lens button as pressed', () => {
    render(<LensSwitcher active="essentials" onChange={() => {}} />)
    expect(screen.getByText('Essentials').closest('button')).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByText('Spending').closest('button')).toHaveAttribute('aria-pressed', 'false')
  })

  it('calls onChange with the selected lens', () => {
    const onChange = vi.fn()
    render(<LensSwitcher active="spending" onChange={onChange} />)
    fireEvent.click(screen.getByText('Essentials'))
    expect(onChange).toHaveBeenCalledWith('essentials')
  })

  it('lets the Tax view be picked always, with no tooltip saying what it needs', () => {
    const onChange = vi.fn()
    render(<LensSwitcher active="spending" onChange={onChange} />)
    const tax = screen.getByText('Tax (US)').closest('button')
    expect(tax).not.toBeDisabled()
    expect(tax).not.toHaveAttribute('title')
    fireEvent.click(screen.getByText('Tax (US)'))
    expect(onChange).toHaveBeenCalledWith('tax-us' as LensId)
  })

  it('switches between lenses correctly', () => {
    const onChange = vi.fn()
    const { rerender } = render(<LensSwitcher active="spending" onChange={onChange} />)

    fireEvent.click(screen.getByText('Tax (US)'))
    expect(onChange).toHaveBeenCalledWith('tax-us' as LensId)

    rerender(<LensSwitcher active="tax-us" onChange={onChange} />)
    expect(screen.getByText('Tax (US)').closest('button')).toHaveAttribute('aria-pressed', 'true')
  })
})
