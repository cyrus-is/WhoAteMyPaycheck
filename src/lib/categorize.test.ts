import { describe, it, expect, vi, beforeEach } from 'vitest'
import { categorizeTransactions } from './categorize'
import { clearCache, getCached, setCached } from './categorizationCache'
import type { Transaction } from './types'
import { SUBCATEGORY_TAXONOMY } from './taxonomy'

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

async function getMockCreate() {
  const mod = await import('@anthropic-ai/sdk')
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return (mod as any).__mockCreate as ReturnType<typeof vi.fn>
}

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

/** Build a mock API response that echoes back a category for each id */
function mockResponse(items: Array<{ id: string; category: string; subcategory: string }>) {
  return {
    content: [{ type: 'text', text: JSON.stringify(items) }],
  }
}

describe('categorizeTransactions', () => {
  beforeEach(async () => {
    clearCache()
    const mockCreate = await getMockCreate()
    mockCreate.mockReset()
  })

  it('returns results for a basic batch', async () => {
    const mockCreate = await getMockCreate()
    mockCreate.mockResolvedValue(mockResponse([
      { id: 'tx-1', category: 'Dining', subcategory: 'Coffee Shop' },
      { id: 'tx-2', category: 'Groceries', subcategory: 'Supermarket' },
    ]))

    const txns = [
      makeTx({ id: 'tx-1', description: 'STARBUCKS' }),
      makeTx({ id: 'tx-2', description: 'WHOLE FOODS' }),
    ]
    const results = await categorizeTransactions(txns, 'test-key')
    expect(results).toHaveLength(2)
    // Known merchants are pre-classified without an API call
    expect(results.find((r) => r.id === 'tx-1')?.category).toBe('Dining')
    expect(results.find((r) => r.id === 'tx-2')?.category).toBe('Groceries')
    // No API calls — both merchants matched the static lookup
    expect(mockCreate).not.toHaveBeenCalled()
  })

  it('asks Sonnet 5.5 with thinking off and reads the text past a leading thinking block', async () => {
    const mockCreate = await getMockCreate()
    mockCreate.mockResolvedValue({
      stop_reason: 'end_turn',
      content: [
        { type: 'thinking', thinking: '', signature: 'sig' },
        { type: 'text', text: JSON.stringify([{ id: 'tx-1', category: 'Dining', subcategory: 'Restaurant' }]) },
      ],
    })

    const results = await categorizeTransactions([makeTx({ id: 'tx-1', description: 'JOES CRAB SHACK 9876' })], 'test-key')
    expect(results.find((r) => r.id === 'tx-1')?.category).toBe('Dining')
    expect(mockCreate).toHaveBeenCalledWith(expect.objectContaining({
      model: 'claude-sonnet-5-5',
      thinking: { type: 'between_tools' },
      output_config: { effort: 'low' },
    }), { signal: undefined })
  })

  it('leaves a declined batch out of the results after one call, and lets the other batches land', async () => {
    const mockCreate = await getMockCreate()
    mockCreate
      .mockResolvedValueOnce({ stop_reason: 'refusal', stop_details: { category: 'general_harms' }, content: [] })
      .mockImplementation(async (params: { messages: Array<{ content: string }> }) => {
        const items = JSON.parse(params.messages[0].content) as Array<{ id: string }>
        return mockResponse(items.map(({ id }) => ({ id, category: 'Shopping', subcategory: 'Online Retail' })))
      })

    // 51 rows: two batches of 50 and 1
    const txns = Array.from({ length: 51 }, (_, i) => makeTx({ id: `tx-${i}`, description: `ZQXV KIOSK ${i}` }))
    const results = await categorizeTransactions(txns, 'test-key')
    expect(mockCreate).toHaveBeenCalledTimes(2)
    expect(results).toEqual([{ id: 'tx-50', category: 'Shopping', subcategory: 'Online Retail' }])

    // Not cached: the declined rows are sent again, the answered one isn't
    await categorizeTransactions(txns, 'test-key')
    expect(mockCreate).toHaveBeenCalledTimes(3)
    const resent = JSON.parse(mockCreate.mock.calls[2][0].messages[0].content) as Array<{ id: string }>
    expect(resent).toHaveLength(50)
    expect(resent.some(({ id }) => id === 'tx-50')).toBe(false)
  })

  it('falls back to Claude API for unknown merchants', async () => {
    const mockCreate = await getMockCreate()
    mockCreate.mockResolvedValue(mockResponse([
      { id: 'tx-1', category: 'Dining', subcategory: 'Restaurant' },
    ]))

    const txns = [makeTx({ id: 'tx-1', description: 'JOES CRAB SHACK 9876' })]
    const results = await categorizeTransactions(txns, 'test-key')
    expect(results).toHaveLength(1)
    expect(results[0].category).toBe('Dining')
    expect(mockCreate).toHaveBeenCalledTimes(1)
  })

  it('skips API for cache hits and only calls for misses', async () => {
    // Use unknown merchants so they bypass the merchant pre-classifier
    setCached('OBSCURE VENDOR 1234', 'debit', { category: 'Dining', subcategory: 'Coffee Shop' })

    const mockCreate = await getMockCreate()
    mockCreate.mockResolvedValue(mockResponse([
      { id: 'tx-2', category: 'Groceries', subcategory: 'Supermarket' },
    ]))

    const txns = [
      makeTx({ id: 'tx-1', description: 'OBSCURE VENDOR 1234' }),
      makeTx({ id: 'tx-2', description: 'BOBS FARM STAND' }),
    ]
    const results = await categorizeTransactions(txns, 'test-key')

    // Only one API call — tx-1 was served from cache
    expect(mockCreate).toHaveBeenCalledTimes(1)
    expect(results).toHaveLength(2)
    expect(results.find((r) => r.id === 'tx-1')?.category).toBe('Dining')
    expect(results.find((r) => r.id === 'tx-2')?.category).toBe('Groceries')
  })

  it('makes zero API calls when all transactions are cache hits', async () => {
    setCached('STARBUCKS', 'debit', { category: 'Dining', subcategory: 'Coffee Shop' })

    const mockCreate = await getMockCreate()
    const txns = [makeTx({ id: 'tx-1', description: 'STARBUCKS' })]
    const results = await categorizeTransactions(txns, 'test-key')

    expect(mockCreate).not.toHaveBeenCalled()
    expect(results[0].category).toBe('Dining')
  })

  it('writes results to cache so a second call is a cache hit', async () => {
    const mockCreate = await getMockCreate()
    mockCreate.mockResolvedValue(mockResponse([
      { id: 'tx-1', category: 'Transport', subcategory: 'Gas Station' },
    ]))

    const txns = [makeTx({ id: 'tx-1', description: 'SHELL GAS', amount: 60 })]
    await categorizeTransactions(txns, 'test-key')

    // Second call — should be served from cache, no new API call
    mockCreate.mockClear()
    const results2 = await categorizeTransactions(txns, 'test-key')
    expect(mockCreate).not.toHaveBeenCalled()
    expect(results2[0].category).toBe('Transport')
  })

  it('fires concurrent API calls for multiple batches', async () => {
    // 110 transactions → 3 batches (50+50+10); with CONCURRENCY=5 all fire together
    const mockCreate = await getMockCreate()
    mockCreate.mockImplementation(({ messages }: { messages: Array<{ content: string }> }) => {
      const items = JSON.parse(messages[0].content) as Array<{ id: string }>
      return Promise.resolve(mockResponse(
        items.map((item) => ({ id: item.id, category: 'Other', subcategory: '' })),
      ))
    })

    const txns = Array.from({ length: 110 }, (_, i) =>
      makeTx({ id: `tx-${i}`, description: `MERCHANT ${i}`, amount: i }),
    )
    const results = await categorizeTransactions(txns, 'test-key')

    expect(mockCreate).toHaveBeenCalledTimes(3) // 3 batches
    expect(results).toHaveLength(110)
  })

  it('calls onProgress with (0, total) before any batches and updates atomically', async () => {
    const mockCreate = await getMockCreate()
    mockCreate.mockImplementation(({ messages }: { messages: Array<{ content: string }> }) => {
      const items = JSON.parse(messages[0].content) as Array<{ id: string }>
      return Promise.resolve(mockResponse(
        items.map((item) => ({ id: item.id, category: 'Other', subcategory: '' })),
      ))
    })

    const progressCalls: Array<[number, number]> = []
    const txns = Array.from({ length: 3 }, (_, i) =>
      makeTx({ id: `tx-${i}`, description: `MERCHANT ${i}`, amount: i }),
    )
    await categorizeTransactions(txns, 'test-key', (done, total) => progressCalls.push([done, total]))

    expect(progressCalls.length).toBeGreaterThan(0)
    // First call is at (0, total) from cache resolution pass
    expect(progressCalls[0]).toEqual([0, 3])
    // Final progress call should reach total
    const last = progressCalls[progressCalls.length - 1]
    expect(last[0]).toBe(last[1])
  })

  it("doesn't cache a reply that lands after a cancel", async () => {
    const controller = new AbortController()
    const mockCreate = await getMockCreate()
    mockCreate.mockImplementation(async () => {
      controller.abort()
      return mockResponse([{ id: 'tx-1', category: 'Shopping', subcategory: 'Online Retail' }])
    })
    const txns = [makeTx({ id: 'tx-1', description: 'ZQXV KIOSK', amount: 99 })]

    await expect(categorizeTransactions(txns, 'test-key', undefined, controller.signal)).rejects.toThrow(/cancelled/)
    expect(getCached('ZQXV KIOSK', 'debit')).toBeNull()
  })

  it('aborts when signal is triggered', async () => {
    const controller = new AbortController()
    controller.abort()

    const mockCreate = await getMockCreate()
    const txns = [makeTx({ id: 'tx-1', description: 'AMAZON', amount: 99 })]

    await expect(
      categorizeTransactions(txns, 'test-key', undefined, controller.signal),
    ).rejects.toThrow(/cancelled/)

    expect(mockCreate).not.toHaveBeenCalled()
  })

  it('stops the request in flight on cancel, rather than waiting for its reply', async () => {
    const controller = new AbortController()
    const mockCreate = await getMockCreate()
    // A reply that never comes: only the request's own signal ends it
    mockCreate.mockImplementation((_body: unknown, options?: { signal?: AbortSignal }) => new Promise((_resolve, reject) => {
      options?.signal?.addEventListener('abort', () => reject(new Error('Request was aborted.')))
    }))
    const run = categorizeTransactions([makeTx({ id: 'tx-1', description: 'ZQXV KIOSK', amount: 9 })], 'test-key', undefined, controller.signal)
    await vi.waitFor(() => expect(mockCreate).toHaveBeenCalled())
    expect(mockCreate.mock.calls[0][1]).toEqual({ signal: controller.signal })
    controller.abort()
    await expect(run).rejects.toThrow(/cancelled/)
    expect(mockCreate).toHaveBeenCalledTimes(1)
  })

  it("keeps a cached answer under the one prompt's key, as earlier Detailed runs in this tab wrote it", async () => {
    const mockCreate = await getMockCreate()
    mockCreate.mockResolvedValueOnce(mockResponse([{ id: 'tx-1', category: 'Dining', subcategory: 'Coffee Shop' }]))
    const txns = [makeTx({ id: 'tx-1', description: 'OBSCURE VENDOR 1234', amount: 5 })]
    await categorizeTransactions(txns, 'test-key')
    expect(Object.keys(JSON.parse(sessionStorage.getItem('whoatemypaycheck:cat-cache')!))).toEqual(['detailed|debit|OBSCURE VENDOR 1234'])
    expect(await categorizeTransactions(txns, 'test-key')).toEqual([{ id: 'tx-1', category: 'Dining', subcategory: 'Coffee Shop' }])
    expect(mockCreate).toHaveBeenCalledTimes(1)
  })
})

describe('categorizeTransactions — the subcategory list', () => {
  beforeEach(async () => {
    clearCache()
    const mockCreate = await getMockCreate()
    mockCreate.mockReset()
  })

  it("names a subcategory off the list by its category's name", async () => {
    const mockCreate = await getMockCreate()
    mockCreate.mockResolvedValue(mockResponse([
      { id: 'tx-1', category: 'Dining', subcategory: 'Sushi Place' }, // not in taxonomy
    ]))

    const txns = [makeTx({ id: 'tx-1', description: 'OBSCURE VENDOR 9012', amount: 120 })]
    const results = await categorizeTransactions(txns, 'test-key')
    expect(results[0].subcategory).toBe('Dining')
  })

  it('keeps a subcategory on the list, as the list spells it', async () => {
    const mockCreate = await getMockCreate()
    mockCreate.mockResolvedValue(mockResponse([
      { id: 'tx-1', category: 'Dining', subcategory: 'Restaurant' },
      { id: 'tx-2', category: 'Dining', subcategory: 'coffee shop' },
    ]))

    const txns = [
      makeTx({ id: 'tx-1', description: 'OBSCURE VENDOR 9012', amount: 120 }),
      makeTx({ id: 'tx-2', description: 'OBSCURE VENDOR 3456', amount: 6 }),
    ]
    const results = await categorizeTransactions(txns, 'test-key')
    expect(results.map((r) => r.subcategory)).toEqual(['Restaurant', 'Coffee Shop'])
  })

  it('asks for a subcategory from the list, and says what debit and credit mean', async () => {
    const mockCreate = await getMockCreate()
    mockCreate.mockResolvedValue(mockResponse([
      { id: 'tx-1', category: 'Dining', subcategory: 'Restaurant' },
    ]))

    const txns = [makeTx({ id: 'tx-1', description: 'OBSCURE VENDOR 5678', amount: 120 })]
    await categorizeTransactions(txns, 'test-key')

    const callArgs = mockCreate.mock.calls[0][0] as { system: string }
    expect(callArgs.system).toContain('Rent/Mortgage')
    expect(callArgs.system).toContain('Software/SaaS')
    expect(callArgs.system).toContain('"debit" is money going out, "credit" is money coming in')
    // Every category's list, as the chart opens it and the table offers it
    for (const [category, parts] of Object.entries(SUBCATEGORY_TAXONOMY)) {
      expect(callArgs.system).toMatch(new RegExp(`^${category}:\\s+${parts.map((p) => p.replace('/', '\\/')).join(' \\| ')}$`, 'm'))
    }
  })
})

describe('categorizeTransactions — peer payments stay offline', () => {
  beforeEach(async () => {
    clearCache()
    const mockCreate = await getMockCreate()
    mockCreate.mockReset()
  })

  it("categorization never sends a peer payment, or its recipient's name, to the API", async () => {
    // A mode-change re-run sends every non-Transfer row; outgoing Zelle/Venmo rows are no
    // longer Transfers, so the offline layer must resolve them before any request is built.
    const mockCreate = await getMockCreate()
    const results = await categorizeTransactions(
      [makeTx({ id: 'p2p', description: 'ZELLE*JANE SITTER', type: 'debit', amount: 280 })],
      'sk-ant-test',
    )
    expect(mockCreate).not.toHaveBeenCalled()
    expect(results).toEqual([{ id: 'p2p', category: 'Other', subcategory: 'Peer Payment' }])
  })
})

describe('categorizeTransactions — bank fields stay out of the request', () => {
  beforeEach(async () => {
    clearCache()
    const mockCreate = await getMockCreate()
    mockCreate.mockReset()
  })

  it('sends each row\'s description, amount and which way the money moved, and nothing else', async () => {
    const mockCreate = await getMockCreate()
    mockCreate.mockResolvedValue(mockResponse([{ id: 'refund', category: 'Shopping', subcategory: 'Online Retail' }]))
    await categorizeTransactions(
      [makeTx({ id: 'refund', description: 'ZQXV OUTFITTERS', amount: 42.5, type: 'credit', holder: 'Card ending 1234', balanceCents: 99, identity: ['x'] })],
      'sk-ant-test',
    )
    expect(JSON.parse(mockCreate.mock.calls[0][0].messages[0].content)).toEqual([
      { id: 'refund', description: 'ZQXV OUTFITTERS', amount: 42.5, type: 'credit' },
    ])
  })

  it('sends the stripped description to the API', async () => {
    const mockCreate = await getMockCreate()
    mockCreate.mockResolvedValue(mockResponse([{ id: 'ach', category: 'Other', subcategory: 'Other' }]))
    await categorizeTransactions(
      [makeTx({ id: 'ach', description: 'NORTHWIND RO 27 DES:CPC-CLIENT ID:XXXXX1234 INDN:ALEX DOE CO ID:9000313004 PPD', amount: 88 })],
      'sk-ant-test',
    )
    const sent = JSON.stringify(mockCreate.mock.calls[0][0].messages)
    expect(sent).toContain('NORTHWIND RO 27')
    expect(sent).not.toContain('ALEX DOE')
    expect(sent).not.toContain('XXXXX1234')
    expect(sent).not.toContain('9000313004')
  })

  it("doesn't cache a row Claude skipped, so a retry reaches Claude", async () => {
    const mockCreate = await getMockCreate()
    mockCreate.mockResolvedValue(mockResponse([]))
    const txns = [makeTx({ id: 'tx-1', description: 'OBSCURE VENDOR 1234', amount: 60 })]
    expect((await categorizeTransactions(txns, 'test-key'))[0]).toMatchObject({ category: 'Other', subcategory: '' })

    mockCreate.mockClear()
    mockCreate.mockResolvedValue(mockResponse([{ id: 'tx-1', category: 'Shopping', subcategory: 'General' }]))
    expect((await categorizeTransactions(txns, 'test-key'))[0].category).toBe('Shopping')
    expect(mockCreate).toHaveBeenCalledTimes(1)
  })
})
