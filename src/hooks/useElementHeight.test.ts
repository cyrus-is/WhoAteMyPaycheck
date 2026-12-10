import { describe, it, expect, afterEach, vi } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { useElementHeight } from './useElementHeight'

type Callback = (entries: { contentRect: { height: number } }[]) => void

describe('useElementHeight', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('is null where ResizeObserver is missing', () => {
    vi.stubGlobal('ResizeObserver', undefined)
    expect(renderHook(() => useElementHeight(document.createElement('div'))).result.current).toBeNull()
  })

  it('follows the element as it resizes, to the fraction of a pixel, and stops watching on unmount', () => {
    let report: Callback = () => {}
    const watched: Element[] = []
    const disconnect = vi.fn()
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: Callback) {
          report = callback
        }
        observe(el: Element) {
          watched.push(el)
        }
        disconnect = disconnect
      },
    )
    const first = document.createElement('div')
    const { result, rerender, unmount } = renderHook(({ el }: { el: HTMLElement }) => useElementHeight(el), { initialProps: { el: first } })
    expect(result.current).toBeNull()
    act(() => report([{ contentRect: { height: 68.5 } }]))
    expect(result.current).toBe(68.5)
    act(() => report([{ contentRect: { height: 120 } }]))
    expect(result.current).toBe(120)
    // A new element is watched in place of the old one, its height unknown until it is measured
    const second = document.createElement('div')
    rerender({ el: second })
    expect(watched).toEqual([first, second])
    expect(result.current).toBeNull()
    act(() => report([{ contentRect: { height: 44 } }]))
    expect(result.current).toBe(44)
    unmount()
    expect(disconnect).toHaveBeenCalledTimes(2)
  })

  it('forgets the height once the element goes', () => {
    let report: Callback = () => {}
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: Callback) {
          report = callback
        }
        observe() {}
        disconnect() {}
      },
    )
    const { result, rerender } = renderHook(({ el }: { el: HTMLElement | null }) => useElementHeight(el), {
      initialProps: { el: document.createElement('div') as HTMLElement | null },
    })
    act(() => report([{ contentRect: { height: 68 } }]))
    expect(result.current).toBe(68)
    rerender({ el: null })
    expect(result.current).toBeNull()
  })
})
