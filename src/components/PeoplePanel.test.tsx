import { describe, it, expect, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'
import { PeoplePanel } from './PeoplePanel'

describe('PeoplePanel', () => {
  function renderPanel(people: string[], person: string | null = null) {
    const onChoose = vi.fn()
    const { container } = render(<PeoplePanel people={people} unnamed person={person} onChoose={onChoose} />)
    return { onChoose, container }
  }

  it('offers no choice of person until two are named', () => {
    const { container } = renderPanel(['JANE DOE'])
    expect(container).toBeEmptyDOMElement()
  })

  it('chooses everyone, a person, or the accounts with no one named', () => {
    const { onChoose } = renderPanel(['JANE DOE', 'Shared'], 'Shared')
    const select = screen.getByRole('combobox', { name: 'Whose spending' }) as HTMLSelectElement
    expect(select.value).toBe('person:Shared')
    fireEvent.change(select, { target: { value: 'person:JANE DOE' } })
    fireEvent.change(select, { target: { value: 'unnamed' } })
    fireEvent.change(select, { target: { value: 'everyone' } })
    expect(onChoose.mock.calls).toEqual([['JANE DOE'], [''], [null]])
  })
})
