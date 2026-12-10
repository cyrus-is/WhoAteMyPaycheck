import { describe, it, expect } from 'vitest'
import { useRef } from 'react'
import { act, fireEvent, render, screen } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'
import { usePopover } from './usePopover'

function Page({ ownRef = false }: { ownRef?: boolean }) {
  const held = useRef<HTMLButtonElement>(null)
  const popover = usePopover(ownRef ? undefined : held)
  return (
    <>
      <button {...popover.button}>Files</button>
      {popover.open && (
        <div {...popover.panel}>
          <button>Remove</button>
          <button onClick={popover.close}>Choose</button>
        </div>
      )}
      <button>Elsewhere</button>
      <p>Text</p>
      <button onClick={() => held.current?.focus()}>Focus the held button</button>
    </>
  )
}

const files = () => screen.getByRole('button', { name: 'Files' })
const panelOpen = () => screen.queryByRole('button', { name: 'Remove' }) !== null

describe('usePopover', () => {
  it('opens and closes from its button, saying so, and naming the panel it opens', () => {
    render(<Page />)
    expect(files()).toHaveAttribute('aria-expanded', 'false')
    expect(files()).not.toHaveAttribute('aria-controls')

    fireEvent.click(files())
    expect(panelOpen()).toBe(true)
    expect(files()).toHaveAttribute('aria-expanded', 'true')
    expect(files().getAttribute('aria-controls')).toBe(screen.getByRole('button', { name: 'Remove' }).parentElement!.id)

    fireEvent.click(files())
    expect(panelOpen()).toBe(false)
  })

  it('closes on Escape and gives the focus back to its button', () => {
    render(<Page />)
    fireEvent.click(files())
    screen.getByRole('button', { name: 'Remove' }).focus()
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' })
    expect(panelOpen()).toBe(false)
    expect(files()).toHaveFocus()
  })

  it('leaves an Escape something else has taken, and other keys, alone', () => {
    render(<Page />)
    fireEvent.click(files())
    const remove = screen.getByRole('button', { name: 'Remove' })
    remove.addEventListener('keydown', (e) => e.preventDefault())
    fireEvent.keyDown(remove, { key: 'Escape' })
    fireEvent.keyDown(document.body, { key: 'Enter' })
    expect(panelOpen()).toBe(true)
  })

  it('closes on a click outside it, leaving the focus where the click put it', () => {
    render(<Page />)
    fireEvent.click(files())
    fireEvent.pointerDown(screen.getByRole('button', { name: 'Remove' }))
    expect(panelOpen()).toBe(true)

    fireEvent.pointerDown(screen.getByText('Text'))
    expect(panelOpen()).toBe(false)
    expect(files()).not.toHaveFocus()
  })

  it('closes when the focus moves outside it, and stays open while it moves between the button and the panel', () => {
    render(<Page />)
    fireEvent.click(files())
    files().focus()
    screen.getByRole('button', { name: 'Remove' }).focus()
    expect(panelOpen()).toBe(true)

    // Its own update, as the browser's focus isn't a React event
    act(() => screen.getByRole('button', { name: 'Elsewhere' }).focus())
    expect(panelOpen()).toBe(false)
    expect(screen.getByRole('button', { name: 'Elsewhere' })).toHaveFocus()
  })

  it('closes once a choice in it is made, giving the focus back to its button', () => {
    render(<Page />)
    fireEvent.click(files())
    const choose = screen.getByRole('button', { name: 'Choose' })
    choose.focus()
    fireEvent.click(choose)
    expect(panelOpen()).toBe(false)
    expect(files()).toHaveFocus()
  })

  it('uses the ref it is given for its button, so another hook can hold the button too', () => {
    render(<Page />)
    fireEvent.click(screen.getByRole('button', { name: 'Focus the held button' }))
    expect(files()).toHaveFocus()
  })

  it('makes its own ref for the button without one', () => {
    render(<Page ownRef />)
    fireEvent.click(files())
    screen.getByRole('button', { name: 'Remove' }).focus()
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' })
    expect(files()).toHaveFocus()
  })
})
