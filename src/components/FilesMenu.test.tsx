import { afterEach, describe, it, expect, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'
import { FilesMenu } from './FilesMenu'
import type { FileSummary } from '../lib/fileSummary'
import type { BarStatus } from './saveStatus'

const checking: FileSummary = { id: 'f1', name: 'checking.csv', count: 104, duplicates: 0, skipped: 0, first: '2026-01-01', last: '2026-03-31' }
const card: FileSummary = { id: 'f2', name: 'card.csv', count: 41, duplicates: 0, skipped: 2, first: '2026-02-03', last: '2026-03-31' }
const unread: FileSummary = { id: 'f3', name: 'notes.csv', count: 0, duplicates: 0, skipped: 0, failed: 'no amount column (columns: Date, Notes)' }

function show(files: FileSummary[], status: BarStatus = 'saved', busy = false) {
  const on = { onRemove: vi.fn(), onAdd: vi.fn(), onForget: vi.fn(), onPutAway: vi.fn() }
  render(<FilesMenu files={files} status={status} busy={busy} {...on} />)
  return on
}

const row = (name: string) => screen.getByText(name).closest('li')!

afterEach(() => {
  vi.restoreAllMocks()
})

describe('FilesMenu', () => {
  it('lists each file with its rows and days, naming the year once when they share it', () => {
    show([checking, card])
    expect(screen.getByRole('heading', { name: 'Your files' })).toBeInTheDocument()
    expect(screen.getByText('Jan 1 to Mar 31, 2026')).toBeInTheDocument()
    expect(within(row('checking.csv')).getByText('104 transactions, Jan 1 to Mar 31')).toBeInTheDocument()
    expect(within(row('card.csv')).getByText('41 transactions, Feb 3 to Mar 31')).toBeInTheDocument()
  })

  it('names the years of each file when the files span more than one', () => {
    show([{ ...checking, first: '2025-12-01', last: '2025-12-31' }, { ...card, count: 1 }])
    expect(screen.getByText('Dec 1, 2025 to Mar 31, 2026')).toBeInTheDocument()
    expect(within(row('checking.csv')).getByText('104 transactions, Dec 1 to Dec 31, 2025')).toBeInTheDocument()
    expect(within(row('card.csv')).getByText('1 transaction, Feb 3 to Mar 31, 2026')).toBeInTheDocument()
  })

  it("says what there is to check in a file, and why one couldn't be read, with no rows or days for it", () => {
    show([card, unread])
    const skipped = within(row('card.csv')).getByText("2 rows skipped: their date or amount couldn't be read.")
    expect(skipped).toHaveClass('file-row__note--problem')
    const notes = row('notes.csv')
    expect(within(notes).getByText(/^Couldn't be read: no amount column \(columns: Date, Notes\)\./)).toHaveClass('file-row__note--problem')
    expect(within(notes).queryByText(/transactions/)).not.toBeInTheDocument()
    // Its days aren't any: the heading names those of the files read
    expect(screen.getByText('Feb 3 to Mar 31, 2026')).toBeInTheDocument()
    // It isn't kept for next time with the others
    expect(screen.getByText(
      "Your files and fixes are saved in this browser for next time, and nowhere else. Files that couldn't be read aren't kept.",
    )).toBeInTheDocument()
  })

  it("gives a file's own rows, and says those another file of the account has are counted once, as no problem", () => {
    show([checking, { ...card, name: 'checking-feb-mar.csv', skipped: 0, duplicates: 41 }])
    const shared = row('checking-feb-mar.csv')
    expect(within(shared).getByText('41 transactions, Feb 3 to Mar 31')).toBeInTheDocument()
    const note = within(shared).getByText("All 41 were already in another file of this account, so they're counted once.")
    expect(note).not.toHaveClass('file-row__note--problem')
  })

  it('removes a file, keeping the focus in the menu on its heading', () => {
    const { onRemove } = show([checking, card])
    fireEvent.click(screen.getByRole('button', { name: 'Remove card.csv' }))
    expect(onRemove).toHaveBeenCalledWith('f2')
    expect(screen.getByRole('heading', { name: 'Your files' })).toHaveFocus()
  })

  it('adds the files chosen from Add more files, and says they can be dropped too', () => {
    const { onAdd } = show([checking])
    const click = vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(() => {})
    fireEvent.click(screen.getByRole('button', { name: 'Add more files' }))
    const input = click.mock.contexts[0] as HTMLInputElement
    const file = new File(['Date,Description,Amount'], 'more.csv', { type: 'text/csv' })
    Object.defineProperty(input, 'files', { value: [file], configurable: true })
    fireEvent.change(input)
    expect(onAdd).toHaveBeenCalledWith([file])
    expect(screen.getByText('Or drop them anywhere on the page.')).toBeInTheDocument()
    const guide = screen.getByRole('link', { name: 'How to download these files from your bank' })
    expect(guide).toHaveAttribute('href', '/bank-files')
    expect(guide).toHaveAttribute('target', '_blank')
  })

  it('adds and removes nothing while files are read or Claude is at work', () => {
    show([checking], 'saved', true)
    expect(screen.getByRole('button', { name: 'Add more files' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Remove checking.csv' })).toBeDisabled()
  })

  it('forgets the visit once the user confirms, saying what stays', () => {
    const { onForget } = show([checking])
    expect(screen.getByText('Your files and fixes are saved in this browser for next time, and nowhere else.')).toBeInTheDocument()
    const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true)
    fireEvent.click(screen.getByRole('button', { name: 'Forget this visit' }))
    expect(onForget).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Forget this visit' }))
    expect(onForget).toHaveBeenCalledTimes(1)
    expect(confirm).toHaveBeenLastCalledWith(
      'Forget this visit? Its files, names and tax picks are cleared from this page and this browser. Your corrections and budget stay.',
    )
  })

  it("says when the files aren't kept for next time", () => {
    show([checking, unread], 'failed')
    expect(screen.getByText("This browser couldn't save the latest changes, so your next visit won't have them.")).toBeInTheDocument()
    expect(screen.queryByText(/^Your files and fixes are saved/)).not.toBeInTheDocument()
    expect(screen.queryByText(/aren't kept/)).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Forget this visit' })).toBeInTheDocument()
  })

  it('offers to put the example away, with no Remove or Forget, and says it is not saved', () => {
    const { onPutAway } = show([checking], 'example')
    expect(screen.getByRole('heading', { name: 'The example' })).toBeInTheDocument()
    expect(screen.getByText("A made-up household, not your spending. It isn't saved.")).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Remove / })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Forget this visit' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Add your own files' })).toBeInTheDocument()
    expect(screen.getByText("They take the example's place. Or drop them anywhere on the page.")).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Put the example away' }))
    expect(onPutAway).toHaveBeenCalledTimes(1)
  })
})
