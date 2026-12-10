import { describe, it, expect, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { DropZone } from './DropZone'

const csv = (name: string) => new File(['Date,Description,Amount\n'], name, { type: 'text/csv' })
const pdf = new File(['%PDF-1.7'], 'statement.pdf', { type: 'application/pdf' })
const xlsx = new File(['PK'], 'activity.xlsx', { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })

function renderZone() {
  const onFiles = vi.fn()
  const onRejected = vi.fn()
  render(<DropZone onFiles={onFiles} onRejected={onRejected} />)
  const zone = screen.getByRole('button', { name: 'Drop CSV files here or click to browse' })
  return { onFiles, onRejected, zone }
}

describe('DropZone', () => {
  it('names a dropped PDF and says how to get a CSV, loading nothing', () => {
    const { onFiles, onRejected, zone } = renderZone()
    fireEvent.drop(zone, { dataTransfer: { files: [pdf] } })
    expect(onFiles).not.toHaveBeenCalled()
    expect(onRejected).toHaveBeenCalledWith(
      "statement.pdf isn't a CSV file. On your bank's website, look for Download or Export and choose CSV.",
    )
  })

  it('loads the CSV of a mixed drop and names only the files that are not CSV files', () => {
    const { onFiles, onRejected, zone } = renderZone()
    const checking = csv('checking.csv')
    const extract = new File(['Date,Description,Amount\n'], 'EXPORT.CSV', { type: '' })
    fireEvent.drop(zone, { dataTransfer: { files: [checking, pdf, extract, xlsx] } })
    expect(onFiles).toHaveBeenCalledWith([checking, extract])
    expect(onRejected).toHaveBeenCalledWith(expect.stringMatching(/^statement\.pdf and activity\.xlsx aren't CSV files\./))
    expect(onFiles.mock.invocationCallOrder[0]).toBeLessThan(onRejected.mock.invocationCallOrder[0])
  })

  it('loads a text export named .txt from a drop and from Browse alike, and still names a PDF', () => {
    const statement = new File(['Date\tDescription\tAmount\n'], 'Statement.txt', { type: 'text/plain' })
    const { onFiles, onRejected, zone } = renderZone()
    fireEvent.drop(zone, { dataTransfer: { files: [statement, pdf] } })
    expect(onFiles).toHaveBeenLastCalledWith([statement])
    expect(onRejected).toHaveBeenLastCalledWith(expect.stringMatching(/^statement\.pdf isn't a CSV file\./))

    const input = document.querySelector('input[type="file"]') as HTMLInputElement
    Object.defineProperty(input, 'files', { value: [statement, pdf], configurable: true })
    fireEvent.change(input)
    expect(onFiles).toHaveBeenCalledTimes(2)
    expect(onFiles).toHaveBeenLastCalledWith([statement])
    expect(onRejected).toHaveBeenCalledTimes(2)
    expect(onRejected).toHaveBeenLastCalledWith(expect.stringMatching(/^statement\.pdf isn't a CSV file\./))
  })

  it('loads a .tsv export, or a text file of any name, by its type', () => {
    const tsv = new File([''], 'activity.tsv', { type: '' })
    const plain = new File([''], 'download', { type: 'text/plain' })
    const { onFiles, onRejected, zone } = renderZone()
    fireEvent.drop(zone, { dataTransfer: { files: [tsv, plain] } })
    expect(onFiles).toHaveBeenCalledWith([tsv, plain])
    expect(onRejected).not.toHaveBeenCalled()
  })

  it('names each file once, and at most three before saying how many others', () => {
    const named = (name: string) => new File([''], name, { type: 'application/pdf' })
    const { onRejected, zone } = renderZone()
    fireEvent.drop(zone, { dataTransfer: { files: ['a.pdf', 'b.pdf', 'a.pdf', 'c.pdf', 'd.pdf'].map(named) } })
    expect(onRejected).toHaveBeenLastCalledWith(expect.stringMatching(/^a\.pdf, b\.pdf, c\.pdf and 1 other aren't CSV files\./))
    fireEvent.drop(zone, { dataTransfer: { files: Array.from({ length: 50 }, (_, i) => named(`page-${i + 1}.pdf`)) } })
    expect(onRejected).toHaveBeenLastCalledWith(
      "page-1.pdf, page-2.pdf, page-3.pdf and 47 others aren't CSV files. On your bank's website, look for Download or Export and choose CSV.",
    )
    fireEvent.drop(zone, { dataTransfer: { files: ['x.pdf', 'x.pdf'].map(named) } })
    expect(onRejected).toHaveBeenLastCalledWith(expect.stringMatching(/^x\.pdf isn't a CSV file\./))
  })

  it('says nothing when every file is a CSV file', () => {
    const { onFiles, onRejected, zone } = renderZone()
    fireEvent.drop(zone, { dataTransfer: { files: [csv('a.csv'), csv('b.csv')] } })
    expect(onFiles).toHaveBeenCalledTimes(1)
    expect(onRejected).not.toHaveBeenCalled()
  })

  it('links the guide to downloading bank files in a new tab, from under the zone rather than inside it', () => {
    const { zone } = renderZone()
    const link = screen.getByRole('link', { name: 'How to download these files from your bank' })
    expect(link.getAttribute('href')).toBe('/bank-files')
    expect(link.getAttribute('target')).toBe('_blank')
    expect(link.getAttribute('rel')).toBe('noopener')
    // Inside the zone, choosing the link would open the file picker as well
    expect(zone.contains(link)).toBe(false)
  })
})
