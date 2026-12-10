import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'
import { useFocusOnArrival } from './useFocusOnArrival'

/** The welcome's button while hidden, then the summary the focus goes to */
function Page({ shown, covered }: { shown: boolean; covered?: boolean }) {
  const ref = useFocusOnArrival<HTMLDivElement>(shown, covered)
  return shown ? <div ref={ref} tabIndex={-1}>1 file loaded</div> : <button>Choose files</button>
}

describe('useFocusOnArrival', () => {
  it('focuses the element when it comes to be shown, the focus having gone with what it replaced', () => {
    const { rerender } = render(<Page shown={false} />)
    screen.getByRole('button').focus()
    rerender(<Page shown />)
    expect(screen.getByText('1 file loaded')).toHaveFocus()
  })

  it("doesn't take the focus when the page opens on it", () => {
    render(<Page shown />)
    expect(document.body).toHaveFocus()
  })

  it("doesn't take the focus again while it stays shown", () => {
    const outside = document.body.appendChild(document.createElement('input'))
    const { rerender } = render(<Page shown={false} />)
    rerender(<Page shown />)
    outside.focus()
    rerender(<Page shown />)
    expect(outside).toHaveFocus()
    outside.remove()
  })

  it('leaves the focus where it is when it is somewhere still on the page, such as a dialog', () => {
    const dialog = document.body.appendChild(document.createElement('button'))
    const { rerender } = render(<Page shown={false} />)
    dialog.focus()
    rerender(<Page shown />)
    expect(dialog).toHaveFocus()
    dialog.remove()
  })

  it("leaves the focus alone while a dialog is open over it, and doesn't take it once the dialog closes", () => {
    const { rerender } = render(<Page shown={false} covered />)
    rerender(<Page shown covered />)
    expect(document.body).toHaveFocus()
    rerender(<Page shown />)
    expect(document.body).toHaveFocus()
  })

  it('takes it again after being hidden and shown once more', () => {
    const { rerender } = render(<Page shown={false} />)
    rerender(<Page shown />)
    rerender(<Page shown={false} />)
    screen.getByRole('button').focus()
    rerender(<Page shown />)
    expect(screen.getByText('1 file loaded')).toHaveFocus()
  })
})
