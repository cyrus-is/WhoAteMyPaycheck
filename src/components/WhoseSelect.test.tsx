import { describe, it, expect, vi } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'
import { WhoseSelect } from './WhoseSelect'
import { FileWhose } from './FileWhose'
import type { Naming } from './FileWhose'
import type { Holder } from '../lib/people'

const checking: Holder = { key: 'checking.csv\u0000', account: 'checking.csv', files: ['checking.csv', 'checking-2.csv'], rows: 4 }
const jane: Holder = { key: 'card.csv\u0000JANE DOE', account: 'card.csv', holder: 'JANE DOE', files: ['card.csv'], rows: 3 }
const payments: Holder = { key: 'card.csv\u0000', account: 'card.csv', files: ['card.csv'], rows: 1 }

function show(name: string, people: string[]) {
  const onName = vi.fn()
  render(<WhoseSelect holder={checking} caption="Whose" label="Whose: checking.csv" name={name} people={people} onName={onName} />)
  const select = () => screen.getByRole('combobox', { name: 'Whose: checking.csv' }) as HTMLSelectElement
  return { onName, select }
}

const options = (select: HTMLSelectElement) => Array.from(select.options, (o) => o.textContent)

describe('WhoseSelect', () => {
  it('offers the names used, Shared, someone else and not set, showing the name it has whatever its capitals', () => {
    const { select, onName } = show('  jane doe ', ['JANE DOE', 'Alex'])
    expect(options(select())).toEqual(['JANE DOE', 'Alex', 'Shared', 'Someone else…', 'Not set'])
    expect(select().selectedOptions[0].textContent).toBe('JANE DOE')
    fireEvent.change(select(), { target: { value: 'person:Shared' } })
    expect(onName).toHaveBeenLastCalledWith(checking, 'Shared')
    fireEvent.change(select(), { target: { value: 'person:Alex' } })
    expect(onName).toHaveBeenLastCalledWith(checking, 'Alex')
    fireEvent.change(select(), { target: { value: 'not-set' } })
    expect(onName).toHaveBeenLastCalledWith(checking, '')
  })

  it('shows Not set for an account with no name', () => {
    const { select } = show('', [])
    expect(options(select())).toEqual(['Shared', 'Someone else…', 'Not set'])
    expect(select().selectedOptions[0].textContent).toBe('Not set')
  })

  it("names someone else from a field, kept until it's left or Enter is pressed, and dropped on Escape", () => {
    const { select, onName } = show('', ['Alex'])
    fireEvent.change(select(), { target: { value: 'someone-else' } })
    const field = screen.getByRole('textbox', { name: 'Whose: checking.csv' })
    expect(field).toHaveFocus()
    fireEvent.change(field, { target: { value: 'Sam Lee' } })
    expect(onName).not.toHaveBeenCalled()
    // Enter while an input method composes isn't the end of the name
    fireEvent.keyDown(field, { key: 'Enter', isComposing: true })
    expect(onName).not.toHaveBeenCalled()
    fireEvent.keyDown(field, { key: 'Enter' })
    expect(onName).toHaveBeenCalledTimes(1)
    expect(onName).toHaveBeenCalledWith(checking, 'Sam Lee')
    // Back on the select, from the keyboard
    expect(select()).toHaveFocus()

    // Escape drops what's typed, and is the field's: the files menu around it stays open
    fireEvent.change(select(), { target: { value: 'someone-else' } })
    const again = screen.getByRole('textbox', { name: 'Whose: checking.csv' })
    fireEvent.change(again, { target: { value: 'Sma' } })
    const escape = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
    act(() => {
      again.dispatchEvent(escape)
    })
    expect(escape.defaultPrevented).toBe(true)
    expect(select()).toHaveFocus()

    // Leaving it names who was typed; leaving it empty names no one
    fireEvent.change(select(), { target: { value: 'someone-else' } })
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Robin' } })
    fireEvent.blur(screen.getByRole('textbox'))
    expect(onName).toHaveBeenLastCalledWith(checking, 'Robin')
    fireEvent.change(select(), { target: { value: 'someone-else' } })
    fireEvent.blur(screen.getByRole('textbox'))
    expect(onName).toHaveBeenCalledTimes(2)
    expect(select()).toBeInTheDocument()
  })
})

describe('FileWhose', () => {
  const naming = (holders: Holder[]): Naming => ({ holders, names: { [jane.key]: 'Jane' }, people: ['Jane'], name: vi.fn() })

  it("gives an export one Whose, or one for each card when it names several, rows with no card among them", () => {
    render(<FileWhose file="card.csv" naming={naming([checking, jane, payments])} />)
    expect(screen.getByRole('combobox', { name: 'Whose: card.csv, JANE DOE' })).toHaveValue('person:Jane')
    expect(screen.getByRole('combobox', { name: 'Whose: card.csv, No card named' })).toHaveValue('not-set')
    expect(screen.getByText('No card named')).toBeInTheDocument()
  })

  it("names a later export of an account by the account's own, which it's named with", () => {
    const { rerender } = render(<FileWhose file="checking.csv" naming={naming([checking])} />)
    expect(screen.getByText('Whose')).toBeInTheDocument()
    expect(screen.getByRole('combobox', { name: 'Whose: checking.csv' })).toHaveValue('not-set')
    rerender(<FileWhose file="checking-2.csv" naming={naming([checking])} />)
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument()
    expect(screen.getByText('Same account as checking.csv')).toBeInTheDocument()
  })
})
