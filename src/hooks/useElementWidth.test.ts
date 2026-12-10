import { describe, it, expect, afterEach, vi } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { useElementWidth } from './useElementWidth'

type Callback = (entries: { contentRect: { width: number } }[]) => void

describe('useElementWidth', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('is null where ResizeObserver is missing', () => {
    vi.stubGlobal('ResizeObserver', undefined)
    expect(renderHook(() => useElementWidth(document.createElement('div'))).result.current).toBeNull()
  })

  it('follows the element as it resizes, in whole pixels, and stops watching on unmount', () => {
    let report: Callback = () => {}
    const disconnect = vi.fn()
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: Callback) {
          report = callback
        }
        observe() {}
        disconnect = disconnect
      },
    )
    const el = document.createElement('div')
    const { result, unmount } = renderHook(() => useElementWidth(el))
    expect(result.current).toBeNull()
    act(() => report([{ contentRect: { width: 327.4 } }]))
    expect(result.current).toBe(327)
    act(() => report([{ contentRect: { width: 600 } }]))
    expect(result.current).toBe(600)
    unmount()
    expect(disconnect).toHaveBeenCalled()
  })

  it('watches a new element in place of the old one', () => {
    const watched: Element[] = []
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe(el: Element) {
          watched.push(el)
        }
        disconnect() {}
      },
    )
    const first = document.createElement('div')
    const second = document.createElement('div')
    const { rerender } = renderHook(({ el }) => useElementWidth(el), { initialProps: { el: first } })
    rerender({ el: second })
    expect(watched).toEqual([first, second])
  })
})
