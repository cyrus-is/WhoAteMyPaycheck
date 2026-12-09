import { beforeEach, describe, it, expect, vi } from 'vitest'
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
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return (mod as any).__mockCreate as ReturnType<typeof vi.fn>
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
    expect(setError).toHaveBeenCalledWith(null)
    expect(setAppState).toHaveBeenLastCalledWith('done')
    expect(result.current.taxResults).toEqual([{ id: 'tx-1', taxArea: 'schedule-a', ambiguous: false }])
  })

  it("shows Claude's decline as the error", async () => {
    ;(await getMockCreate()).mockResolvedValue({ stop_reason: 'refusal', stop_details: null, content: [] })
    const { result } = renderHook(() => useTaxLens())

    const { ok, setError } = await fetchFor(result.current)
    expect(ok).toBe(false)
    expect(setError).toHaveBeenLastCalledWith('Claude declined this batch of transactions.')
    expect(result.current.taxResults).toBeNull()
  })
})
