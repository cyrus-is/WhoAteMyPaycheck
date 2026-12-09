import { describe, it, expect, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { PeoplePanel } from './PeoplePanel'
import type { Holder } from '../lib/people'

const holders: Holder[] = [
  { key: 'a', account: 'card.csv', holder: 'JANE DOE', files: ['card.csv'], rows: 3 },
  { key: 'b', account: 'checking.csv', files: ['checking.csv'], rows: 1 },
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
    const [card, checking] = screen.getAllByRole('combobox')
    expect((card as HTMLInputElement).value).toBe('JANE DOE')
    expect((checking as HTMLInputElement).value).toBe('')
    fireEvent.change(checking, { target: { value: 'Shared' } })
    expect(onName).toHaveBeenCalledWith(holders[1], 'Shared')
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
