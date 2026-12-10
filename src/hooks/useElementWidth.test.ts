import { describe, it, expect, afterEach, vi } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { useElementWidth } from './useElementWidth'

type Callback = (entries: { contentRect: { width: number } }[]) => void

describe('useElementWidth', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('is null where ResizeObserver is missing', () => {
    vi.stubGlobal('ResizeObserver', undefined)
    const ref = { current: document.createElement('div') }
    expect(renderHook(() => useElementWidth(ref)).result.current).toBeNull()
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
    const ref = { current: document.createElement('div') }
    const { result, unmount } = renderHook(() => useElementWidth(ref))
    expect(result.current).toBeNull()
    act(() => report([{ contentRect: { width: 327.4 } }]))
    expect(result.current).toBe(327)
    act(() => report([{ contentRect: { width: 600 } }]))
    expect(result.current).toBe(600)
    unmount()
    expect(disconnect).toHaveBeenCalled()
  })
})
