import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import type { SavedVisit, VisitStore } from '../lib/savedVisit'
import { useSaveVisit } from './useSaveVisit'

function visitNamed(name: string): SavedVisit {
  return {
    files: [], categorizationMode: 'simple', lastCategorizedMode: null, names: { 'checking.csv\u0000': name },
    taxResults: null, taxOverrides: {},
  }
}

function fakeStore(): VisitStore & { save: ReturnType<typeof vi.fn>; forget: ReturnType<typeof vi.fn> } {
  return {
    load: vi.fn(),
    save: vi.fn<VisitStore['save']>(() => Promise.resolve()),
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
    for (const typed of ['S', 'Sh', 'Sha', 'Joint ZQX']) {
      rerender({ visit: visitNamed(typed) })
      await act(() => vi.advanceTimersByTimeAsync(100))
    }
    await act(() => vi.advanceTimersByTimeAsync(300))
    expect(store.save).toHaveBeenCalledTimes(1)
    expect(store.save).toHaveBeenCalledWith(visitNamed('Joint ZQX'))
    expect(result.current.status).toBe('saved')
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

  it("says when the browser refuses a save, until one goes through, and when it can't keep a visit", async () => {
    const store = fakeStore()
    store.save.mockRejectedValueOnce(new DOMException('full', 'QuotaExceededError'))
    const { result, rerender } = renderHook(({ visit, canSave }) => useSaveVisit(visit, canSave, store), {
      initialProps: { visit: visitNamed(''), canSave: true },
    })
    rerender({ visit: visitNamed('Joint ZQX'), canSave: true })
    await act(() => vi.advanceTimersByTimeAsync(300))
    expect(result.current.status).toBe('failed')

    rerender({ visit: visitNamed('Joint ZQX'), canSave: true })
    await act(() => vi.advanceTimersByTimeAsync(300))
    expect(result.current.status).toBe('saved')

    rerender({ visit: visitNamed('Joint ZQX'), canSave: false })
    await act(() => vi.advanceTimersByTimeAsync(300))
    expect(store.save).toHaveBeenCalledTimes(2)
    expect(result.current.status).toBe('off')
  })

  it('forgets the visit kept right away', async () => {
    const store = fakeStore()
    const { result } = renderHook(() => useSaveVisit(visitNamed(''), true, store))
    await act(() => result.current.forget())
    expect(store.forget).toHaveBeenCalledTimes(1)
  })
})
