import { afterEach, describe, it, expect, vi } from 'vitest'
import { fireEvent, renderHook } from '@testing-library/react'
import { usePageDrop } from './usePageDrop'

const csv = new File(['Date,Description,Amount\n'], 'checking.csv', { type: 'text/csv' })

/** What a browser gives while files are dragged: their type, but no files until the drop */
const dragging = () => ({ dataTransfer: { types: ['Files'], files: [], dropEffect: 'none' } })
const dropping = (files: File[]) => ({ dataTransfer: { types: ['Files'], files } })
const text = () => ({ dataTransfer: { types: ['text/plain'], files: [], dropEffect: 'none' } })

function renderDrop(accepting = true) {
  const onFiles = vi.fn()
  const hook = renderHook(({ accepting }) => usePageDrop(onFiles, accepting), { initialProps: { accepting } })
  return { onFiles, ...hook }
}

/** Nested elements on the page, as the drag moves over them */
function nested() {
  const outer = document.createElement('div')
  const inner = document.createElement('p')
  outer.appendChild(inner)
  document.body.appendChild(outer)
  return { outer, inner }
}

afterEach(() => {
  document.body.innerHTML = ''
})

describe('usePageDrop', () => {
  it('shows while files are dragged over the page, takes them to drop there, and keeps them from the browser', () => {
    const { onFiles, result } = renderDrop()
    expect(result.current.dragging).toBe(false)

    fireEvent.dragEnter(document.body, dragging())
    expect(result.current.dragging).toBe(true)

    const over = dragging()
    // false: the default prevented, which makes the page somewhere files can drop
    expect(fireEvent.dragOver(document.body, over)).toBe(false)
    expect(over.dataTransfer.dropEffect).toBe('copy')

    expect(fireEvent.drop(document.body, dropping([csv]))).toBe(false)
    expect(onFiles).toHaveBeenCalledWith([csv])
    expect(result.current.dragging).toBe(false)
  })

  it('leaves a drag of text to the browser, as into a search field', () => {
    const { onFiles, result } = renderDrop()
    const field = document.body.appendChild(document.createElement('input'))

    expect(fireEvent.dragEnter(field, text())).toBe(true)
    expect(result.current.dragging).toBe(false)
    const over = text()
    expect(fireEvent.dragOver(field, over)).toBe(true)
    expect(over.dataTransfer.dropEffect).toBe('none')
    expect(fireEvent.drop(field, { dataTransfer: { types: ['text/plain'], files: [] } })).toBe(true)
    expect(onFiles).not.toHaveBeenCalled()
  })

  it("stays up as the drag moves over the page's elements, entering each before leaving the last, until it leaves the page", () => {
    const { result } = renderDrop()
    const { outer, inner } = nested()

    fireEvent.dragEnter(document.body, dragging())
    fireEvent.dragEnter(outer, dragging())
    fireEvent.dragLeave(document.body, dragging())
    expect(result.current.dragging).toBe(true)
    fireEvent.dragEnter(inner, dragging())
    fireEvent.dragLeave(outer, dragging())
    expect(result.current.dragging).toBe(true)
    fireEvent.dragEnter(outer, dragging())
    fireEvent.dragLeave(inner, dragging())
    expect(result.current.dragging).toBe(true)

    // Out of the window: the last element is left, and nothing entered
    fireEvent.dragLeave(outer, dragging())
    expect(result.current.dragging).toBe(false)
  })

  it.each([
    ['a drop', () => fireEvent.drop(document.body, dropping([csv]))],
    ['the end of a drag', () => fireEvent.dragEnd(window)],
    ['the window losing focus', () => fireEvent.blur(window)],
  ])('starts counting again after %s', (_, end) => {
    const { result } = renderDrop()
    const { outer } = nested()
    fireEvent.dragEnter(document.body, dragging())
    fireEvent.dragEnter(outer, dragging())
    end()
    expect(result.current.dragging).toBe(false)

    // A count left at 2 would keep the overlay up after the next drag left the page
    fireEvent.dragEnter(outer, dragging())
    expect(result.current.dragging).toBe(true)
    fireEvent.dragLeave(outer, dragging())
    expect(result.current.dragging).toBe(false)
  })

  it("keeps a drop from the browser while files are read or Claude works, but doesn't take its files", () => {
    const { onFiles, result, rerender } = renderDrop(false)

    fireEvent.dragEnter(document.body, dragging())
    expect(result.current.dragging).toBe(false)
    expect(fireEvent.dragOver(document.body, dragging())).toBe(false)
    expect(fireEvent.drop(document.body, dropping([csv]))).toBe(false)
    expect(onFiles).not.toHaveBeenCalled()

    // Done during a drag: the overlay comes up, and the drop is taken
    fireEvent.dragEnter(document.body, dragging())
    rerender({ accepting: true })
    expect(result.current.dragging).toBe(true)
    fireEvent.drop(document.body, dropping([csv]))
    expect(onFiles).toHaveBeenCalledWith([csv])
  })

  it('leaves a drop to an element inside the page that took it first', () => {
    const { onFiles, result } = renderDrop()
    const { outer, inner } = nested()
    const own = vi.fn((e: Event) => e.preventDefault())
    outer.addEventListener('dragover', (e) => {
      e.preventDefault()
      ;(e as DragEvent).dataTransfer!.dropEffect = 'move'
    })
    outer.addEventListener('drop', own)

    fireEvent.dragEnter(inner, dragging())
    const over = dragging()
    fireEvent.dragOver(inner, over)
    expect(over.dataTransfer.dropEffect).toBe('move')

    fireEvent.drop(inner, dropping([csv]))
    expect(own).toHaveBeenCalledTimes(1)
    expect(onFiles).not.toHaveBeenCalled()
    expect(result.current.dragging).toBe(false)
  })

  it('gives a drop to the onFiles of the latest render', () => {
    const first = vi.fn()
    const latest = vi.fn()
    const { rerender } = renderHook(({ onFiles }) => usePageDrop(onFiles, true), { initialProps: { onFiles: first } })
    rerender({ onFiles: latest })
    fireEvent.drop(document.body, dropping([csv]))
    expect(first).not.toHaveBeenCalled()
    expect(latest).toHaveBeenCalledWith([csv])
  })

  it('stops listening once the page no longer uses it', () => {
    const { onFiles, unmount } = renderDrop()
    unmount()
    expect(fireEvent.drop(document.body, dropping([csv]))).toBe(true)
    expect(onFiles).not.toHaveBeenCalled()
  })
})
