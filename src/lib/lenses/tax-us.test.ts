import { describe, it, expect, vi, beforeEach } from 'vitest'
import { taxCategorize } from './tax-us'
import { clearTaxCache, getTaxCached } from './taxCache'
import type { Transaction } from '../types'

// Mock the Anthropic SDK
vi.mock('@anthropic-ai/sdk', () => {
  const mockCreate = vi.fn()
  return {
    // `function`, not an arrow: the SDK client is constructed with `new`,
    // and Vitest 4 mocks only support `new` with function/class implementations.
    default: vi.fn().mockImplementation(function () {
      return { messages: { create: mockCreate } }
    }),
    __mockCreate: mockCreate,
  }
})

function makeTx(overrides: Partial<Transaction>): Transaction {
  return {
    id: 'tx-1',
    date: new Date('2024-01-15'),
    description: 'TEST MERCHANT',
    amount: 50,
    type: 'debit',
    category: 'Other',
    subcategory: '',
    sourceFile: 'test.csv',
    ...overrides,
  }
}

async function getMockCreate() {
  const mod = await import('@anthropic-ai/sdk')
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return (mod as any).__mockCreate as ReturnType<typeof vi.fn>
}

describe('taxCategorize', () => {
  beforeEach(async () => {
    const mockCreate = await getMockCreate()
    mockCreate.mockReset()
    clearTaxCache()
  })

  it("doesn't cache a reply that lands after a cancel", async () => {
    const controller = new AbortController()
    const mockCreate = await getMockCreate()
    mockCreate.mockImplementation(async () => {
      controller.abort()
      return { content: [{ type: 'text', text: JSON.stringify([{ id: 'tx-1', taxArea: 'schedule-a', ambiguous: false }]) }] }
    })

    await expect(taxCategorize([makeTx({ id: 'tx-1', description: 'ZQXV KIOSK' })], 'test-key', undefined, controller.signal)).rejects.toThrow(/cancelled/)
    expect(getTaxCached('ZQXV KIOSK', 50, 'debit')).toBeNull()
  })

  it('parses a well-formed tax response', async () => {
    const mockCreate = await getMockCreate()
    mockCreate.mockResolvedValue({
      content: [{ type: 'text', text: JSON.stringify([
        { id: 'tx-1', taxArea: 'schedule-a', ambiguous: false },
        { id: 'tx-2', taxArea: 'hsa-medical', ambiguous: false },
      ])}],
    })

    const txns = [
      makeTx({ id: 'tx-1', description: 'RED CROSS DONATION' }),
      makeTx({ id: 'tx-2', description: 'DR SMITH DENTAL' }),
    ]
    const results = await taxCategorize(txns, 'test-key')
    expect(results).toHaveLength(2)
    expect(results[0]).toEqual({ id: 'tx-1', taxArea: 'schedule-a', ambiguous: false })
    expect(results[1]).toEqual({ id: 'tx-2', taxArea: 'hsa-medical', ambiguous: false })
  })

  it('asks Sonnet 5.5 with thinking off and reads the text past a leading thinking block', async () => {
    const mockCreate = await getMockCreate()
    mockCreate.mockResolvedValue({
      stop_reason: 'end_turn',
      content: [
        { type: 'thinking', thinking: '', signature: 'sig' },
        { type: 'text', text: JSON.stringify([{ id: 'tx-1', taxArea: 'schedule-a', ambiguous: false }]) },
      ],
    })

    const results = await taxCategorize([makeTx({ id: 'tx-1', description: 'RED CROSS DONATION' })], 'test-key')
    expect(results).toEqual([{ id: 'tx-1', taxArea: 'schedule-a', ambiguous: false }])
    expect(mockCreate).toHaveBeenCalledWith(expect.objectContaining({
      model: 'claude-sonnet-5-5',
      thinking: { type: 'between_tools' },
      output_config: { effort: 'low' },
    }), { signal: undefined })
  })

  it('flags a declined batch for review rather than failing, and asks again next time', async () => {
    const mockCreate = await getMockCreate()
    mockCreate.mockResolvedValue({ stop_reason: 'refusal', stop_details: { category: 'general_harms' }, content: [] })
    const txns = [makeTx({ id: 'tx-1', description: 'RED CROSS DONATION' })]

    expect(await taxCategorize(txns, 'test-key')).toEqual([{ id: 'tx-1', taxArea: 'non-deductible', ambiguous: true, declined: true }])
    expect(mockCreate).toHaveBeenCalledTimes(1)
    await taxCategorize(txns, 'test-key')
    expect(mockCreate).toHaveBeenCalledTimes(2)
  })

  it('parses ambiguous flag correctly', async () => {
    const mockCreate = await getMockCreate()
    mockCreate.mockResolvedValue({
      content: [{ type: 'text', text: JSON.stringify([
        { id: 'tx-1', taxArea: 'schedule-c', ambiguous: true },
      ])}],
    })

    const results = await taxCategorize([makeTx({ id: 'tx-1' })], 'test-key')
    expect(results[0].ambiguous).toBe(true)
    expect(results[0].taxArea).toBe('schedule-c')
  })

  it('fills missing IDs as non-deductible', async () => {
    const mockCreate = await getMockCreate()
    mockCreate.mockResolvedValue({
      content: [{ type: 'text', text: JSON.stringify([
        { id: 'tx-1', taxArea: 'schedule-a', ambiguous: false },
        // tx-2 is missing from the response
      ])}],
    })

    const txns = [
      makeTx({ id: 'tx-1' }),
      makeTx({ id: 'tx-2' }),
    ]
    const results = await taxCategorize(txns, 'test-key')
    const missing = results.find((r) => r.id === 'tx-2')
    expect(missing).toBeDefined()
    expect(missing?.taxArea).toBe('non-deductible')
    expect(missing?.ambiguous).toBe(false)
  })

  it('handles malformed JSON gracefully by throwing', async () => {
    const mockCreate = await getMockCreate()
    mockCreate.mockResolvedValue({
      content: [{ type: 'text', text: 'not json at all' }],
    })

    await expect(taxCategorize([makeTx({})], 'test-key')).rejects.toThrow(/non-JSON/)
  })

  it('normalizes tax area aliases', async () => {
    const mockCreate = await getMockCreate()
    mockCreate.mockResolvedValue({
      content: [{ type: 'text', text: JSON.stringify([
        { id: 'tx-1', taxArea: 'medical', ambiguous: false },  // alias for hsa-medical
      ])}],
    })

    const results = await taxCategorize([makeTx({ id: 'tx-1' })], 'test-key')
    expect(results[0].taxArea).toBe('hsa-medical')
  })

  it('falls back to non-deductible for unknown tax areas', async () => {
    const mockCreate = await getMockCreate()
    mockCreate.mockResolvedValue({
      content: [{ type: 'text', text: JSON.stringify([
        { id: 'tx-1', taxArea: 'completely-unknown-area', ambiguous: false },
      ])}],
    })

    const results = await taxCategorize([makeTx({ id: 'tx-1' })], 'test-key')
    expect(results[0].taxArea).toBe('non-deductible')
  })

  it('strips markdown code fences from response', async () => {
    const mockCreate = await getMockCreate()
    mockCreate.mockResolvedValue({
      content: [{ type: 'text', text: '```json\n[{"id":"tx-1","taxArea":"form-2441","ambiguous":false}]\n```' }],
    })

    const results = await taxCategorize([makeTx({ id: 'tx-1' })], 'test-key')
    expect(results[0].taxArea).toBe('form-2441')
  })

  it('calls API once per BATCH_SIZE transactions', async () => {
    const mockCreate = await getMockCreate()
    mockCreate.mockResolvedValue({
      content: [{ type: 'text', text: '[]' }],
    })

    // 51 transactions should produce 2 API calls (50 + 1)
    const txns = Array.from({ length: 51 }, (_, i) => makeTx({ id: `tx-${i}` }))
    await taxCategorize(txns, 'test-key')
    expect(mockCreate).toHaveBeenCalledTimes(2)
  })

  it('fires concurrent API calls for multiple batches (CONCURRENCY=5)', async () => {
    const mockCreate = await getMockCreate()
    // 110 transactions → 3 batches; all 3 fire concurrently in one round
    mockCreate.mockImplementation(({ messages }: { messages: Array<{ content: string }> }) => {
      const items = JSON.parse(messages[0].content) as Array<{ id: string }>
      return Promise.resolve({
        content: [{ type: 'text', text: JSON.stringify(
          items.map((item) => ({ id: item.id, taxArea: 'non-deductible', ambiguous: false })),
        )}],
      })
    })

    const txns = Array.from({ length: 110 }, (_, i) => makeTx({ id: `tx-${i}`, amount: i }))
    const results = await taxCategorize(txns, 'test-key')

    expect(mockCreate).toHaveBeenCalledTimes(3)
    expect(results).toHaveLength(110)
  })

  it("sends descriptions without the holder's name or account numbers", async () => {
    const mockCreate = await getMockCreate()
    mockCreate.mockResolvedValue({ content: [{ type: 'text', text: JSON.stringify([{ id: 'ach', taxArea: 'none', ambiguous: false }]) }] })
    await taxCategorize([makeTx({ id: 'ach', description: 'NORTHWIND RO 27 DES:CPC-CLIENT ID:XXXXX1234 INDN:ALEX DOE CO ID:9000313004 PPD' })], 'test-key')
    const sent = JSON.stringify(mockCreate.mock.calls[0][0].messages)
    expect(sent).toContain('NORTHWIND RO 27')
    expect(sent).not.toContain('ALEX DOE')
    expect(sent).not.toContain('XXXXX1234')
  })

  it('sends each row\'s description, amount and which way the money moved, and keeps answers apart by it', async () => {
    const mockCreate = await getMockCreate()
    mockCreate.mockImplementation(async (params: { messages: Array<{ content: string }> }) => {
      const items = JSON.parse(params.messages[0].content) as Array<{ id: string; type: string }>
      return { content: [{ type: 'text', text: JSON.stringify(items.map(({ id, type }) => ({ id, taxArea: type === 'credit' ? 'schedule-se' : 'schedule-c', ambiguous: false }))) }] }
    })
    const paid = makeTx({ id: 'paid', description: 'ZQXV STUDIO', amount: 40, holder: 'Card ending 1234', balanceCents: 99 })
    const refunded = makeTx({ id: 'refunded', description: 'ZQXV STUDIO', amount: 40, type: 'credit' })
    expect(await taxCategorize([paid], 'test-key')).toEqual([{ id: 'paid', taxArea: 'schedule-c', ambiguous: false }])
    expect(JSON.parse(mockCreate.mock.calls[0][0].messages[0].content)).toEqual([
      { id: 'paid', description: 'ZQXV STUDIO', amount: 40, type: 'debit' },
    ])
    // The same store and amount, the other way: not the purchase's cached answer
    expect(await taxCategorize([refunded], 'test-key')).toEqual([{ id: 'refunded', taxArea: 'schedule-se', ambiguous: false }])
    expect(mockCreate).toHaveBeenCalledTimes(2)
  })

  it('stops the request in flight on cancel, rather than waiting for its reply', async () => {
    const controller = new AbortController()
    const mockCreate = await getMockCreate()
    // A reply that never comes: only the request's own signal ends it
    mockCreate.mockImplementation((_body: unknown, options?: { signal?: AbortSignal }) => new Promise((_resolve, reject) => {
      options?.signal?.addEventListener('abort', () => reject(new Error('Request was aborted.')))
    }))
    const run = taxCategorize([makeTx({ id: 'tx-1', description: 'ZQXV KIOSK' })], 'test-key', undefined, controller.signal)
    await vi.waitFor(() => expect(mockCreate).toHaveBeenCalled())
    expect(mockCreate.mock.calls[0][1]).toEqual({ signal: controller.signal })
    controller.abort()
    await expect(run).rejects.toThrow('Request was aborted.')
    expect(getTaxCached('ZQXV KIOSK', 50, 'debit')).toBeNull()
  })
})
