import { describe, it, expect } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { HowItWorksModal } from './HowItWorksModal'

describe('HowItWorksModal', () => {
  it('starts again from the first slide when reopened', () => {
    const onClose = () => {}
    const { rerender } = render(<HowItWorksModal open onClose={onClose} />)
    fireEvent.click(screen.getByLabelText('Next'))
    expect(screen.getByText('Auto-categorize in seconds')).toBeTruthy()

    rerender(<HowItWorksModal open={false} onClose={onClose} />)
    rerender(<HowItWorksModal open onClose={onClose} />)
    expect(screen.getByText('See where your money flows')).toBeTruthy()
  })
})
