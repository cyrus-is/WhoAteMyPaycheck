import { describe, it, expect, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'
import { Welcome } from './Welcome'

const csv = new File(['Date,Description,Amount\n'], 'checking.csv', { type: 'text/csv' })
const pdf = new File(['%PDF-1.7'], 'statement.pdf', { type: 'application/pdf' })

function renderWelcome(props: { dragging?: boolean; busy?: boolean; exampleLoading?: boolean; notice?: string } = {}) {
  const handlers = { onFiles: vi.fn(), onExample: vi.fn(), onHowItWorks: vi.fn() }
  const { container } = render(
    <Welcome
      {...handlers}
      dragging={props.dragging ?? false}
      busy={props.busy ?? false}
      exampleLoading={props.exampleLoading ?? false}
    >
      {props.notice && <p>{props.notice}</p>}
    </Welcome>,
  )
  const input = container.querySelector('input[type="file"]') as HTMLInputElement
  const box = container.querySelector('.welcome__box') as HTMLElement
  return { ...handlers, container, input, box }
}

describe('Welcome', () => {
  it('says what the app does, how to add files, and the three steps', () => {
    renderWelcome()
    expect(screen.getByRole('heading', { level: 1, name: 'See where your paycheck went' })).toBeInTheDocument()
    expect(screen.getByText('Drop your bank and card files here')).toBeInTheDocument()
    expect(screen.getByText('The CSV files, not the PDF statements. Any bank or card; add several at once.')).toBeInTheDocument()
    const steps = screen.getAllByRole('listitem')
    expect(steps.map((step) => step.querySelector('.welcome__step-title')?.textContent)).toEqual([
      'Download',
      'Add them here',
      'See where it went',
    ])
  })

  it('has the words for a phone in the page too, for the stylesheet to show on a narrow screen', () => {
    const { box } = renderWelcome()
    const phone = screen.getByRole('button', { name: 'Choose your bank files' })
    expect(phone).toHaveClass('welcome__narrow')
    expect(screen.getByRole('button', { name: 'Choose files' })).toHaveClass('welcome__wide')
    expect(screen.getByText('The CSV files, not the PDF statements. Pick several at once.')).toHaveClass('welcome__narrow')
    expect(screen.getByText('Drop your bank and card files here')).toHaveClass('welcome__wide')
    expect(box.contains(phone)).toBe(true)
  })

  it('opens the file picker from either Choose button, and hands on every file chosen', () => {
    const { input, onFiles } = renderWelcome()
    const click = vi.spyOn(input, 'click')
    fireEvent.click(screen.getByRole('button', { name: 'Choose files' }))
    fireEvent.click(screen.getByRole('button', { name: 'Choose your bank files' }))
    expect(click).toHaveBeenCalledTimes(2)
    expect(input).toHaveAttribute('multiple')

    Object.defineProperty(input, 'files', { value: [csv, pdf], configurable: true })
    fireEvent.change(input)
    // The page sorts out which load, as it does for a drop
    expect(onFiles).toHaveBeenCalledWith([csv, pdf])
    // Emptied, so the same file can be chosen again
    expect(input.value).toBe('')
  })

  it("can't add files or load the example while files are read", () => {
    const { onExample } = renderWelcome({ busy: true })
    expect(screen.getByRole('button', { name: 'Choose files' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Choose your bank files' })).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: 'Show me an example first' }))
    expect(onExample).not.toHaveBeenCalled()
  })

  it('loads the example', () => {
    const { onExample } = renderWelcome()
    fireEvent.click(screen.getByRole('button', { name: 'Show me an example first' }))
    expect(onExample).toHaveBeenCalledTimes(1)
  })

  it('says the example is loading, with the button off until it has', () => {
    renderWelcome({ exampleLoading: true, busy: true })
    expect(screen.getByRole('button', { name: 'Loading the example…' })).toBeDisabled()
  })

  it('links the guide to downloading bank files in a new tab', () => {
    renderWelcome()
    const link = screen.getByRole('link', { name: 'How to download these files from your bank' })
    expect(link).toHaveAttribute('href', '/bank-files')
    expect(link).toHaveAttribute('target', '_blank')
    expect(link).toHaveAttribute('rel', 'noopener')
  })

  it('lights the box while files are dragged over the page, which takes the drop', () => {
    const { box, onFiles } = renderWelcome({ dragging: true })
    expect(box).toHaveClass('welcome__box--dragging')
    // true: nothing here prevented the default, so the page's own handler still takes it
    expect(fireEvent.drop(box, { dataTransfer: { types: ['Files'], files: [csv] } })).toBe(true)
    expect(onFiles).not.toHaveBeenCalled()
  })

  it('shows How it works from the top of the page and from the privacy line', () => {
    const { onHowItWorks } = renderWelcome()
    const buttons = screen.getAllByRole('button', { name: 'How it works' })
    expect(buttons).toHaveLength(2)
    buttons.forEach((button) => fireEvent.click(button))
    expect(onHowItWorks).toHaveBeenCalledTimes(2)
  })

  it("says what Claude sees when asked to sort, and that the files themselves aren't uploaded", () => {
    const { container } = renderWelcome()
    const privacy = container.querySelector('.welcome__privacy')!.textContent
    expect(privacy).toMatch(/your files are never uploaded/)
    expect(privacy).toMatch(/If you ask Claude to sort your spending, it sees only each store's name and the amount\./)
    // Every word on the page agrees: no claim that nothing at all leaves the browser
    expect(container.textContent).not.toMatch(/nothing (is )?uploaded/i)
  })

  it('shows what came of the files added under the box, and leaves the place empty when there is none', () => {
    renderWelcome({ notice: 'notes.csv could not be read' })
    expect(screen.getByText('notes.csv could not be read').closest('.welcome__notices')).not.toBeNull()
    expect(renderWelcome().container.querySelector('.welcome__notices')).toBeEmptyDOMElement()
  })

  it('asks for no API key', () => {
    const { container } = renderWelcome()
    // The one field is the file picker's
    expect([...container.querySelectorAll('input')].map((input) => input.type)).toEqual(['file'])
  })
})
