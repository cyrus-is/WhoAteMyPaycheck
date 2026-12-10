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

  it('names a file chosen with Browse that is not a CSV file, as a drop does', () => {
    const { onFiles, onRejected } = renderZone()
    const input = document.querySelector('input[type="file"]') as HTMLInputElement
    const checking = csv('checking.csv')
    Object.defineProperty(input, 'files', { value: [checking, pdf], configurable: true })
    fireEvent.change(input)
    expect(onFiles).toHaveBeenCalledWith([checking])
    expect(onRejected).toHaveBeenCalledWith(expect.stringContaining('statement.pdf'))
  })

  it('says nothing when every file is a CSV file', () => {
    const { onFiles, onRejected, zone } = renderZone()
    fireEvent.drop(zone, { dataTransfer: { files: [csv('a.csv'), csv('b.csv')] } })
    expect(onFiles).toHaveBeenCalledTimes(1)
    expect(onRejected).not.toHaveBeenCalled()
  })
})
