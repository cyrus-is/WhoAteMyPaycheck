import { afterEach, describe, it, expect, vi } from 'vitest'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'
import { FilesMenu } from './FilesMenu'
import type { FileSummary } from '../lib/fileSummary'
import type { CardGap } from '../lib/fileCoverage'
import type { Holder } from '../lib/people'
import type { KeptKey } from './ForgetKey'
import { NamingContext } from '../hooks/useNaming'
import type { BarStatus } from './saveStatus'

const checking: FileSummary = { id: 'f1', name: 'checking.csv', count: 104, duplicates: 0, skipped: 0, first: '2026-01-01', last: '2026-03-31' }
const card: FileSummary = { id: 'f2', name: 'card.csv', count: 41, duplicates: 0, skipped: 2, first: '2026-02-03', last: '2026-03-31' }
const unread: FileSummary = { id: 'f3', name: 'notes.csv', count: 0, duplicates: 0, skipped: 0, failed: 'no amount column (columns: Date, Notes)' }

const holders: Holder[] = [
  { key: 'checking.csv\u0000', account: 'checking.csv', files: ['checking.csv', 'checking-feb-mar.csv'], rows: 104 },
  { key: 'card.csv\u0000', account: 'card.csv', files: ['card.csv'], rows: 41 },
]

function show(files: FileSummary[], status: BarStatus = 'saved', busy = false, gaps: CardGap[] = [], kept: KeptKey | null = null) {
  const on = { onRemove: vi.fn(), onAdd: vi.fn(), onForget: vi.fn(), onPutAway: vi.fn(), onDelete: vi.fn(() => Promise.resolve(true)) }
  const naming = { holders, names: { 'card.csv\u0000': 'Sam' }, people: ['Sam'], name: vi.fn() }
  // App gives the names around the menu
  const menu = (keptNow: KeptKey | null) => (
    <NamingContext value={naming}>
      <FilesMenu files={files} status={status} busy={busy} gaps={gaps} kept={keptNow} {...on} />
    </NamingContext>
  )
  const view = render(menu(kept))
  return { ...on, name: naming.name, rerender: (keptNow: KeptKey | null) => view.rerender(menu(keptNow)) }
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

  it('says whose each file is, and an export of an account listed above it is the same account', () => {
    const { name } = show([checking, card, { ...checking, id: 'f4', name: 'checking-feb-mar.csv', duplicates: 41 }])
    expect(within(row('card.csv')).getByRole('combobox', { name: 'Whose: card.csv' })).toHaveValue('person:Sam')
    const whose = within(row('checking.csv')).getByRole('combobox', { name: 'Whose: checking.csv' })
    expect(whose).toHaveValue('not-set')
    fireEvent.change(whose, { target: { value: 'person:Sam' } })
    expect(name).toHaveBeenCalledWith(holders[0], 'Sam')
    expect(within(row('checking-feb-mar.csv')).queryByRole('combobox')).not.toBeInTheDocument()
    expect(within(row('checking-feb-mar.csv')).getByText('Same account as checking.csv')).toBeInTheDocument()
  })

  it('says which months a file misses, and which cards the files pay that are not loaded', () => {
    show([{ ...checking, missing: ['2026-02'] }, card], 'saved', false, [{ fileId: 'f1', issuer: 'American Express', count: 3, amount: 4210 }])
    expect(within(row('checking.csv')).getByText('February is missing from this file.')).toHaveClass('file-row__note--problem')
    expect(screen.getByText(
      "checking.csv paid $4,210 in 3 payments to an American Express card that isn't here. Add its file to see what was bought with it.",
    )).toBeInTheDocument()
  })

  it('deletes my data once the user confirms, after saying everything it deletes', async () => {
    const { onDelete, onForget } = show([checking])
    fireEvent.click(screen.getByRole('button', { name: 'Delete my data' }))
    const question = screen.getByRole('group', { name: 'Delete my data?' })
    expect(screen.getByRole('heading', { name: 'Delete my data?' })).toHaveFocus()
    expect(within(question).getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      'your files, with the names and tax picks you gave them',
      'your category corrections',
      'your budget, and the types you picked for its stores',
      'the categories you hid from the chart',
      'the answers Claude gave, kept until you close the tab',
      'your Claude API key, whether remembered or for this tab only',
    ])
    expect(question).toHaveTextContent("Other tabs open on this app reload empty. This can't be undone.")
    // Put away, nothing is deleted, and the focus is back on the button
    fireEvent.click(within(question).getByRole('button', { name: 'Cancel' }))
    expect(onDelete).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Delete my data' })).toHaveFocus()

    fireEvent.click(screen.getByRole('button', { name: 'Delete my data' }))
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Delete everything' }))
    })
    expect(onDelete).toHaveBeenCalledTimes(1)
    // Forget this visit is its own
    expect(onForget).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Forget this visit' })).toBeInTheDocument()
  })

  it('says nothing was deleted, and to try again, when the browser refused, keeping the question open', async () => {
    const { onDelete } = show([checking])
    onDelete.mockResolvedValueOnce(false)
    fireEvent.click(screen.getByRole('button', { name: 'Delete my data' }))
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Delete everything' }))
    })
    expect(screen.getByRole('alert')).toHaveTextContent(/^Nothing was deleted: .* Try again\.$/)
    // Asked again, it goes through
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Delete everything' }))
    })
    expect(onDelete).toHaveBeenCalledTimes(2)
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('offers Delete my data with the example too, for what an earlier visit kept', () => {
    show([checking], 'example')
    expect(screen.getByRole('button', { name: 'Delete my data' })).toBeInTheDocument()
  })

  it('offers to forget the Claude key only with one kept, saying whether it is remembered or for this tab', () => {
    const { rerender } = show([checking])
    expect(screen.queryByRole('button', { name: 'Forget my key' })).not.toBeInTheDocument()
    expect(screen.queryByText(/Your Claude key/)).not.toBeInTheDocument()

    rerender({ remembered: true, forget: vi.fn() })
    expect(screen.getByText('Your Claude key is kept in this browser.')).toBeInTheDocument()
    rerender({ remembered: false, forget: vi.fn() })
    expect(screen.getByText('Your Claude key is kept in this browser for this tab.')).toBeInTheDocument()
  })

  it('forgets only the key, and says so in its place', () => {
    const forget = vi.fn()
    const { rerender, onForget, onDelete } = show([checking], 'saved', false, [], { remembered: true, forget })
    fireEvent.click(screen.getByRole('button', { name: 'Forget my key' }))
    expect(forget).toHaveBeenCalledTimes(1)
    rerender(null)
    expect(screen.queryByRole('button', { name: 'Forget my key' })).not.toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('Your Claude key is forgotten.')
    expect(screen.getByRole('status')).toHaveFocus()
    expect(onForget).not.toHaveBeenCalled()
    expect(onDelete).not.toHaveBeenCalled()
    // A key given again is offered again
    rerender({ remembered: false, forget })
    expect(screen.getByRole('button', { name: 'Forget my key' })).toBeInTheDocument()
  })
})
