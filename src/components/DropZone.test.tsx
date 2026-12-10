import { describe, it, expect, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { DropZone } from './DropZone'

const csv = new File(['Date,Description,Amount\n'], 'checking.csv', { type: 'text/csv' })
const pdf = new File(['%PDF-1.7'], 'statement.pdf', { type: 'application/pdf' })

function renderZone(props: { dragging?: boolean; disabled?: boolean } = {}) {
  const onFiles = vi.fn()
  render(<DropZone onFiles={onFiles} dragging={props.dragging ?? false} disabled={props.disabled} />)
  const zone = screen.getByRole('button', { name: 'Drop CSV files here or click to browse' })
  const input = document.querySelector('input[type="file"]') as HTMLInputElement
  return { onFiles, zone, input }
}

function choose(input: HTMLInputElement, files: File[]) {
  Object.defineProperty(input, 'files', { value: files, configurable: true })
  fireEvent.change(input)
}

describe('DropZone', () => {
  it('hands on every file chosen, for the page to sort out as it does a drop, and lets the same file be chosen again', () => {
    const { onFiles, input } = renderZone()
    choose(input, [csv, pdf])
    expect(onFiles).toHaveBeenCalledWith([csv, pdf])
    expect(input.value).toBe('')
  })

  it('leaves a drop on it to the page, which takes a drop anywhere', () => {
    const { onFiles, zone } = renderZone()
    // true: nothing here prevented the default, so the page's own handler still takes it
    expect(fireEvent.drop(zone, { dataTransfer: { types: ['Files'], files: [csv] } })).toBe(true)
    expect(fireEvent.dragOver(zone, { dataTransfer: { types: ['Files'], files: [] } })).toBe(true)
    expect(onFiles).not.toHaveBeenCalled()
  })

  it('lights up while files are dragged over the page', () => {
    const { zone } = renderZone({ dragging: true })
    expect(zone.className).toContain('drop-zone--dragging')
  })

  it("doesn't open the file picker while disabled", () => {
    const { zone, input } = renderZone({ disabled: true })
    const click = vi.spyOn(input, 'click')
    fireEvent.click(zone)
    fireEvent.keyDown(zone, { key: 'Enter' })
    expect(click).not.toHaveBeenCalled()
    expect(zone.className).toContain('drop-zone--disabled')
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
