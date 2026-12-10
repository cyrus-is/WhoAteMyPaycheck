import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest'
import { StrictMode } from 'react'
import { act, renderHook } from '@testing-library/react'
import type { SavedVisit, VisitStore } from '../lib/savedVisit'
import { useSaveVisit } from './useSaveVisit'

function visitNamed(name: string): SavedVisit {
  return {
    files: [], categorizationMode: 'simple', lastCategorizedMode: null, names: { 'checking.csv\u0000': name },
    taxResults: null, taxOverrides: {},
  }
}

function fakeStore() {
  return {
    load: vi.fn<VisitStore['load']>(),
    save: vi.fn<VisitStore['save']>(() => Promise.resolve('saved')),
    forget: vi.fn<VisitStore['forget']>(() => Promise.resolve()),
  }
}

beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  vi.useRealTimers()
})

describe('useSaveVisit', () => {
  it("doesn't write back what the page loaded with, and saves a change once changes stop", async () => {
    const store = fakeStore()
    const { result, rerender } = renderHook(({ visit }) => useSaveVisit(visit, true, store), {
      initialProps: { visit: visitNamed('') },
    })
    await act(() => vi.advanceTimersByTimeAsync(1000))
    expect(store.save).not.toHaveBeenCalled()

    // A name typed a key at a time is written once
    for (const typed of ['Z', 'ZQ', 'ZQX', 'Joint ZQX']) {
      rerender({ visit: visitNamed(typed) })
      await act(() => vi.advanceTimersByTimeAsync(100))
    }
    await act(() => vi.advanceTimersByTimeAsync(300))
    expect(store.save).toHaveBeenCalledTimes(1)
    expect(store.save).toHaveBeenCalledWith(visitNamed('Joint ZQX'))
    expect(result.current.status).toBe('saved')
  })

  it("doesn't write back what the page loaded with under StrictMode either, which runs effects twice", async () => {
    const store = fakeStore()
    // One visit across renders, as App's is (useMemo)
    const visit = visitNamed('Joint ZQX')
    renderHook(() => useSaveVisit(visit, true, store), { wrapper: StrictMode })
    await act(() => vi.advanceTimersByTimeAsync(1000))
    expect(store.save).not.toHaveBeenCalled()
  })

  it('saves at once when the page is hidden or closed during the delay', async () => {
    const store = fakeStore()
    const { rerender } = renderHook(({ visit }) => useSaveVisit(visit, true, store), {
      initialProps: { visit: visitNamed('') },
    })
    rerender({ visit: visitNamed('Joint ZQX') })
    await act(async () => {
      window.dispatchEvent(new Event('pagehide'))
    })
    expect(store.save).toHaveBeenCalledTimes(1)

    rerender({ visit: visitNamed('ZQX Pair') })
    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    visibility.mockRestore()
    expect(store.save).toHaveBeenCalledTimes(2)
    expect(store.save).toHaveBeenLastCalledWith(visitNamed('ZQX Pair'))

    // Nothing left to save: the delay ending writes nothing more
    await act(() => vi.advanceTimersByTimeAsync(1000))
    expect(store.save).toHaveBeenCalledTimes(2)
  })

  it('leaves the visit kept alone while there is none to keep (sample data)', async () => {
    const store = fakeStore()
    const { rerender } = renderHook(({ visit }) => useSaveVisit(visit, true, store), {
      initialProps: { visit: visitNamed('Joint ZQX') as SavedVisit | null },
    })
    rerender({ visit: null })
    await act(() => vi.advanceTimersByTimeAsync(1000))
    expect(store.save).not.toHaveBeenCalled()
  })

  it("says when the browser refuses a save or another tab overtook it, until one goes through, and when it can't keep a visit", async () => {
    const store = fakeStore()
    store.save.mockRejectedValueOnce(new DOMException('full', 'QuotaExceededError'))
    store.save.mockResolvedValueOnce('overtaken')
    const { result, rerender } = renderHook(({ visit, canSave }) => useSaveVisit(visit, canSave, store), {
      initialProps: { visit: visitNamed(''), canSave: true },
    })
    rerender({ visit: visitNamed('Joint ZQX'), canSave: true })
    await act(() => vi.advanceTimersByTimeAsync(300))
    expect(result.current.status).toBe('failed')

    rerender({ visit: visitNamed('ZQX Pair'), canSave: true })
    await act(() => vi.advanceTimersByTimeAsync(300))
    expect(result.current.status).toBe('overtaken')

    rerender({ visit: visitNamed('Joint ZQX'), canSave: true })
    await act(() => vi.advanceTimersByTimeAsync(300))
    expect(result.current.status).toBe('saved')

    rerender({ visit: visitNamed('ZQX Pair'), canSave: false })
    await act(() => vi.advanceTimersByTimeAsync(300))
    expect(store.save).toHaveBeenCalledTimes(3)
    expect(result.current.status).toBe('off')
  })

  it('forgets the visit kept right away, and tries quietly where the page could not read it', async () => {
    const store = fakeStore()
    store.save.mockResolvedValueOnce('overtaken')
    const { result, rerender } = renderHook(({ visit, canSave }) => useSaveVisit(visit, canSave, store), {
      initialProps: { visit: visitNamed(''), canSave: true },
    })
    rerender({ visit: visitNamed('Joint ZQX'), canSave: true })
    await act(() => vi.advanceTimersByTimeAsync(300))
    expect(result.current.status).toBe('overtaken')
    // Forgotten here, the next change is this tab's to save
    await act(() => result.current.forget())
    expect(store.forget).toHaveBeenCalledTimes(1)
    expect(result.current.status).toBe('saved')

    // A load that timed out may have left a visit kept: it is deleted if it can be, and a browser
    // that refuses doesn't make Forget fail
    store.forget.mockRejectedValueOnce(new Error('This browser has no IndexedDB'))
    rerender({ visit: visitNamed('Joint ZQX'), canSave: false })
    await act(() => result.current.forget())
    expect(store.forget).toHaveBeenCalledTimes(2)
    expect(result.current.status).toBe('off')
  })

  it('ends: forgets the visit kept and saves nothing more, not a save waiting out its delay nor one on leaving', async () => {
    const store = fakeStore()
    const { result, rerender } = renderHook(({ visit }) => useSaveVisit(visit, true, store), {
      initialProps: { visit: visitNamed('') },
    })
    rerender({ visit: visitNamed('Joint ZQX') })
    await act(() => result.current.end())
    expect(store.forget).toHaveBeenCalledTimes(1)
    await act(() => vi.advanceTimersByTimeAsync(1000))
    rerender({ visit: visitNamed('ZQX Pair') })
    await act(async () => {
      window.dispatchEvent(new Event('pagehide'))
    })
    await act(() => vi.advanceTimersByTimeAsync(1000))
    expect(store.save).not.toHaveBeenCalled()
  })
})
