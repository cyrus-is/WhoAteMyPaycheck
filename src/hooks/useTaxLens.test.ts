import { beforeEach, describe, it, expect, vi, type Mock } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { useTaxLens } from './useTaxLens'
import { clearTaxCache } from '../lib/lenses/taxCache'
import type { Transaction } from '../lib/types'

vi.mock('@anthropic-ai/sdk', () => {
  const mockCreate = vi.fn()
  return {
    // `function`, not an arrow: the SDK client is constructed with `new`
    default: vi.fn().mockImplementation(function () {
      return { messages: { create: mockCreate } }
    }),
    __mockCreate: mockCreate,
  }
})

async function getMockCreate() {
  const mod = await import('@anthropic-ai/sdk')
  return (mod as unknown as { __mockCreate: Mock }).__mockCreate
}

const tx: Transaction = {
  id: 'tx-1',
  date: new Date('2024-01-15'),
  description: 'RED CROSS DONATION',
  amount: 50,
  type: 'debit',
  category: 'Other',
  subcategory: '',
  sourceFile: 'test.csv',
}

async function fetchFor(result: ReturnType<typeof useTaxLens>) {
  const setError = vi.fn()
  const setAppState = vi.fn()
  let ok = false
  await act(async () => {
    ok = await result.fetchTaxResults([tx], 'test-key', { current: null }, setError, setAppState)
  })
  return { ok, setError, setAppState }
}

describe('useTaxLens.fetchTaxResults', () => {
  beforeEach(async () => {
    clearTaxCache()
    ;(await getMockCreate()).mockReset()
  })

  it('loads the tax lens on first use and keeps its results', async () => {
    ;(await getMockCreate()).mockResolvedValue({
      stop_reason: 'end_turn',
      content: [{ type: 'text', text: JSON.stringify([{ id: 'tx-1', taxArea: 'schedule-a', ambiguous: false }]) }],
    })
    const { result } = renderHook(() => useTaxLens())

    const { ok, setError, setAppState } = await fetchFor(result.current)
    expect(ok).toBe(true)
    expect(setError.mock.calls).toEqual([[null]])
    expect(setAppState).toHaveBeenLastCalledWith('done')
    expect(result.current.taxResults).toEqual([{ id: 'tx-1', taxArea: 'schedule-a', ambiguous: false }])
  })

  it('flags the rows of a declined batch for review, and says so', async () => {
    ;(await getMockCreate()).mockResolvedValue({ stop_reason: 'refusal', stop_details: null, content: [] })
    const { result } = renderHook(() => useTaxLens())

    const { ok, setError } = await fetchFor(result.current)
    expect(ok).toBe(true)
    expect(setError).toHaveBeenLastCalledWith("Claude declined to classify 1 transaction for taxes. It's flagged for your review.")
    expect(result.current.taxResults).toEqual([{ id: 'tx-1', taxArea: 'non-deductible', ambiguous: true, declined: true }])
  })

  it('asks for a reload when the tax lens fails to load', async () => {
    vi.resetModules()
    vi.doMock('../lib/lenses/tax-us', () => {
      throw new Error('Failed to fetch dynamically imported module')
    })
    try {
      const { useTaxLens: freshHook } = await import('./useTaxLens')
      const { result } = renderHook(() => freshHook())

      const { ok, setError } = await fetchFor(result.current)
      expect(ok).toBe(false)
      expect(setError).toHaveBeenLastCalledWith("The tax lens couldn't load. Reload the page and try again.")
    } finally {
      vi.doUnmock('../lib/lenses/tax-us')
    }
  })
})

describe('useTaxLens — a saved visit', () => {
  beforeEach(async () => {
    clearTaxCache()
    ;(await getMockCreate()).mockReset()
  })

  it('starts from the answers and picks kept, and drops them on reset', () => {
    const saved = { taxResults: [{ id: 'tx-1', taxArea: 'schedule-a' as const, ambiguous: false }], taxOverrides: { 'tx-1': 'schedule-c' as const } }
    const { result } = renderHook(() => useTaxLens(saved))
    expect(result.current.taxResults).toEqual(saved.taxResults)
    expect(result.current.taxOverrides).toEqual(saved.taxOverrides)

    act(() => result.current.reset())
    expect(result.current.taxResults).toBeNull()
    expect(result.current.taxOverrides).toEqual({})
  })

  it('drops the answers of a run a reset overtook', async () => {
    let answer: (reply: unknown) => void = () => {}
    ;(await getMockCreate()).mockReturnValue(new Promise((resolve) => (answer = resolve)))
    const { result } = renderHook(() => useTaxLens())

    let ok: boolean | undefined
    let running: Promise<void> = Promise.resolve()
    act(() => {
      running = result.current.fetchTaxResults([tx], 'test-key', { current: null }, vi.fn(), vi.fn()).then((r) => {
        ok = r
      })
    })
    await vi.waitFor(async () => expect(await getMockCreate()).toHaveBeenCalled())
    act(() => result.current.reset())
    await act(async () => {
      answer({
        stop_reason: 'end_turn',
        content: [{ type: 'text', text: JSON.stringify([{ id: 'tx-1', taxArea: 'schedule-a', ambiguous: false }]) }],
      })
      await running
    })
    expect(ok).toBe(false)
    expect(result.current.taxResults).toBeNull()
  })
})
