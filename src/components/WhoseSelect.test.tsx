import { describe, it, expect, vi } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { StrictMode } from 'react'
import '@testing-library/jest-dom/vitest'
import { WhoseSelect } from './WhoseSelect'
import type { Holder } from '../lib/people'

const checking: Holder = { key: 'checking.csv\u0000', account: 'checking.csv', files: ['checking.csv', 'checking-2.csv'], rows: 4 }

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

  it('keeps a name typed when the field goes before it is left, as when a click outside closes the files menu', () => {
    const onName = vi.fn()
    const select = <WhoseSelect holder={checking} caption="Whose" label="Whose: checking.csv" name="" people={[]} onName={onName} />
    const { unmount } = render(<StrictMode>{select}</StrictMode>)
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'someone-else' } })
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Robin' } })
    unmount()
    expect(onName).toHaveBeenCalledTimes(1)
    expect(onName).toHaveBeenCalledWith(checking, 'Robin')

    // Nothing typed, and StrictMode's trial unmount as it opens, name no one
    const second = render(<StrictMode>{select}</StrictMode>)
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'someone-else' } })
    second.unmount()
    expect(onName).toHaveBeenCalledTimes(1)
  })
})
