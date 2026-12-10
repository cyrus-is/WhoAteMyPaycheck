import { describe, it, expect, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'
import { CategoryVisibilityToggle } from './CategoryVisibilityToggle'

describe('CategoryVisibilityToggle', () => {
  it("shows each category's total in whole dollars, with thousands separators", () => {
    render(
      <CategoryVisibilityToggle
        categories={[{ name: 'Housing', amount: 73092.4 }, { name: 'Dining', amount: 412.5 }]}
        hidden={new Set()}
        onChange={vi.fn()}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: /Filter categories/ }))
    expect(screen.getByText('$73,092')).toBeInTheDocument()
    expect(screen.getByText('$413')).toBeInTheDocument()
  })
})
