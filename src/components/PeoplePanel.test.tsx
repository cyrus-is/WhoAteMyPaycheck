import { describe, it, expect, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { PeoplePanel } from './PeoplePanel'
import type { Holder } from '../lib/people'

const holders: Holder[] = [
  { key: 'a', account: 'card.csv', holder: 'JANE DOE', files: ['card.csv'], rows: 3 },
  { key: 'b', account: 'checking.csv', files: ['checking.csv'], rows: 1 },
  { key: 'c', account: 'card.csv', files: ['card.csv'], rows: 2 },
]

describe('PeoplePanel', () => {
  function renderPanel(people: string[], person: string | null = null) {
    const handlers = { onChoose: vi.fn(), onName: vi.fn() }
    render(<PeoplePanel holders={holders} names={{}} people={people} unnamed person={person} {...handlers} />)
    return handlers
  }

  it('lets each account and card be named, offering no choice of person until two are named', () => {
    const { onName } = renderPanel(['JANE DOE'])
    expect(screen.queryByRole('combobox', { name: 'Whose spending' })).toBeNull()
    expect(screen.getByText('card.csv · JANE DOE · 3 rows')).toBeTruthy()
    expect(screen.getByText('checking.csv · 1 row')).toBeTruthy()
    // Rows on a carded account with no card (a payment) aren't the whole account
    expect(screen.getByText('card.csv · no card named · 2 rows')).toBeTruthy()
    const [card, checking] = screen.getAllByRole('combobox')
    expect((card as HTMLInputElement).value).toBe('JANE DOE')
    expect((checking as HTMLInputElement).value).toBe('')
    // What's typed is kept until the field is left, or Enter is pressed
    fireEvent.change(checking, { target: { value: 'Shared' } })
    expect((checking as HTMLInputElement).value).toBe('Shared')
    expect(onName).not.toHaveBeenCalled()
    fireEvent.blur(checking)
    expect(onName).toHaveBeenCalledWith(holders[1], 'Shared')
    fireEvent.change(card, { target: { value: 'Jane' } })
    fireEvent.keyDown(card, { key: 'Enter' })
    expect(onName).toHaveBeenLastCalledWith(holders[0], 'Jane')
    // Leaving a field unchanged names nothing
    fireEvent.blur(card)
    expect(onName).toHaveBeenCalledTimes(2)
    // Escape drops what's typed; Enter while an input method composes isn't the end of the name
    fireEvent.change(checking, { target: { value: 'Sharde' } })
    fireEvent.keyDown(checking, { key: 'Escape' })
    expect((checking as HTMLInputElement).value).toBe('')
    fireEvent.blur(checking)
    fireEvent.change(checking, { target: { value: 'カ' } })
    fireEvent.keyDown(checking, { key: 'Enter', isComposing: true })
    expect(onName).toHaveBeenCalledTimes(2)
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
