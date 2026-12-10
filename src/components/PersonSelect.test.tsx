import { describe, it, expect, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'
import { PersonSelect } from './PersonSelect'

const whose = () => screen.getByRole('combobox', { name: 'Whose spending' }) as HTMLSelectElement

describe('PersonSelect', () => {
  it('offers everyone, each person named, and the accounts with no name', () => {
    render(<PersonSelect people={['Jane Doe', 'John Doe']} unnamed person={null} onChoose={vi.fn()} />)
    expect([...whose().options].map((o) => o.textContent)).toEqual(['Everyone', 'Jane Doe', 'John Doe', 'No one named'])
    expect(whose().selectedOptions[0]).toHaveTextContent('Everyone')
  })

  it('offers no "No one named" when every account has a name', () => {
    render(<PersonSelect people={['Jane Doe', 'John Doe']} unnamed={false} person={null} onChoose={vi.fn()} />)
    expect([...whose().options].map((o) => o.textContent)).toEqual(['Everyone', 'Jane Doe', 'John Doe'])
  })

  it('shows the person chosen, and chooses null for everyone and an empty name for no one named', () => {
    const onChoose = vi.fn()
    const { rerender } = render(<PersonSelect people={['Jane Doe', 'John Doe']} unnamed person="John Doe" onChoose={onChoose} />)
    expect(whose().selectedOptions[0]).toHaveTextContent('John Doe')

    fireEvent.change(whose(), { target: { value: 'person:Jane Doe' } })
    expect(onChoose).toHaveBeenLastCalledWith('Jane Doe')
    fireEvent.change(whose(), { target: { value: 'unnamed' } })
    expect(onChoose).toHaveBeenLastCalledWith('')
    fireEvent.change(whose(), { target: { value: 'everyone' } })
    expect(onChoose).toHaveBeenLastCalledWith(null)

    rerender(<PersonSelect people={['Jane Doe', 'John Doe']} unnamed person="" onChoose={onChoose} />)
    expect(whose().selectedOptions[0]).toHaveTextContent('No one named')
  })
})
