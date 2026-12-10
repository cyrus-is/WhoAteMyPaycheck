import { afterEach, beforeEach, describe, it, expect, vi, type Mock } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'
import { useState } from 'react'
import { readFileSync } from 'fs'
import { resolve } from 'path'
import { useCategorization } from './useCategorization'
import { useTaxLens } from './useTaxLens'
import { STILL_WORKING, useVisitActions } from './useVisitActions'
import { DEMO_ANSWERS_PATH, DEMO_SAMPLE_PATH } from '../lib/demoData'
import { displayCategory, UNSORTED } from '../lib/classification'
import { taxAnswers } from '../lib/lenses/taxAreas'
import type { LensId } from '../lib/lenses/types'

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

function loadSampleFile(filename: string): File {
  const content = readFileSync(resolve(__dirname, '../../sample-data', filename), 'utf8')
  return new File([content], filename, { type: 'text/csv' })
}

const demoCsv = readFileSync(resolve(__dirname, '../../public/samples/sfbay-mid-career-tech-couple/checking.csv'), 'utf8')
const demoAnswers = readFileSync(resolve(__dirname, '../../public/samples/sfbay-mid-career-tech-couple/answers.json'), 'utf8')
const pdf = new File(['%PDF-1.7'], 'statement.pdf', { type: 'application/pdf' })
const NOT_CSV = "statement.pdf isn't a CSV file. On your bank's website, look for Download or Export and choose CSV."

// Node's experimental webstorage shadows jsdom's storage with a non-functional stub: every test
// gets a fresh working one (as App.test.tsx does)
function memoryStorage(): Storage {
  let store: Record<string, string> = {}
  return {
    get length() {
      return Object.keys(store).length
    },
    clear: () => {
      store = {}
    },
    getItem: (key: string) => store[key] ?? null,
    key: (index: number) => Object.keys(store)[index] ?? null,
    removeItem: (key: string) => {
      delete store[key]
    },
    setItem: (key: string, value: string) => {
      store[key] = value
    },
  }
}

/** The page's own state and hooks around useVisitActions, as App has them */
function renderActions({ apiKey = '', forgetKept = vi.fn(() => Promise.resolve()) } = {}) {
  const clearDateRange = vi.fn()
  const page = renderHook(() => {
    const [isDemoMode, setIsDemoMode] = useState(false)
    const [demoLoading, setDemoLoading] = useState(false)
    const [activeLens, setActiveLens] = useState<LensId>('spending')
    const cat = useCategorization(apiKey, !isDemoMode)
    const tax = useTaxLens()
    const actions = useVisitActions({
      cat, tax, forgetKept, apiKey, isDemoMode, setIsDemoMode, setDemoLoading, setActiveLens, clearDateRange,
    })
    return { cat, tax, actions, isDemoMode, demoLoading, activeLens }
  })
  const loaded = () => page.result.current.cat.files.map((f) => f.name)
  return { ...page, clearDateRange, forgetKept, loaded }
}

beforeEach(() => {
  vi.stubGlobal('localStorage', memoryStorage())
  vi.stubGlobal('sessionStorage', memoryStorage())
  vi.stubGlobal('fetch', vi.fn((url: string) => {
    if (url === DEMO_SAMPLE_PATH) return Promise.resolve(new Response(demoCsv))
    if (url === DEMO_ANSWERS_PATH) return Promise.resolve(new Response(demoAnswers))
    return Promise.reject(new Error('unexpected network request in test'))
  }))
})
afterEach(() => {
  vi.unstubAllGlobals()
})

describe('useVisitActions — files dropped or chosen', () => {
  it('loads the CSV files and names the rest, after the load has cleared the last message', async () => {
    const { result, loaded } = renderActions()
    act(() => result.current.cat.setError('An earlier message'))

    act(() => result.current.actions.handleDroppedFiles([pdf, loadSampleFile('bofa-credit-card.csv')]))
    expect(result.current.cat.error).toBe(NOT_CSV)
    await waitFor(() => expect(loaded()).toEqual(['bofa-credit-card.csv']))
    expect(result.current.cat.error).toBe(NOT_CSV)
  })

  it('clears the sample data before loading the first files of your own, so none of it is mixed in', async () => {
    const { result, loaded, clearDateRange } = renderActions()
    await act(() => result.current.actions.handleTryDemo())
    expect(result.current.isDemoMode).toBe(true)
    expect(loaded()).toEqual(['sample-sfbay-tech-couple-checking.csv'])

    // A PDF alone loads nothing, so the sample stays
    act(() => result.current.actions.handleDroppedFiles([pdf]))
    expect(result.current.isDemoMode).toBe(true)
    expect(clearDateRange).not.toHaveBeenCalled()

    act(() => result.current.actions.handleDroppedFiles([loadSampleFile('bofa-credit-card.csv')]))
    expect(result.current.isDemoMode).toBe(false)
    expect(clearDateRange).toHaveBeenCalledTimes(1)
    await waitFor(() => expect(loaded()).toEqual(['bofa-credit-card.csv']))
  })

  it('says to drop files again when they came while others were read, loading none of them', () => {
    const { result, loaded } = renderActions()
    act(() => result.current.actions.handleDropWhileBusy())
    expect(result.current.cat.error).toBe("Still working on your files. Drop these again when it's done.")
    expect(result.current.cat.error).toBe(STILL_WORKING)
    expect(loaded()).toEqual([])
  })

  it('loads more files of your own beside the ones already loaded', async () => {
    const { result, loaded, clearDateRange } = renderActions()
    act(() => result.current.actions.handleDroppedFiles([loadSampleFile('amex-gold.csv')]))
    await waitFor(() => expect(loaded()).toEqual(['amex-gold.csv']))
    act(() => result.current.actions.handleDroppedFiles([loadSampleFile('chase-checking.csv')]))
    await waitFor(() => expect(loaded()).toEqual(['amex-gold.csv', 'chase-checking.csv']))
    expect(clearDateRange).not.toHaveBeenCalled()
  })
})

describe('useVisitActions — the sample data', () => {
  it("says why the sample data couldn't load, and doesn't show it as loaded", async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response('', { status: 404 }))))
    const { result, loaded } = renderActions()
    await act(() => result.current.actions.handleTryDemo())
    expect(result.current.cat.error).toBe('Failed to load sample data (404)')
    expect(result.current.isDemoMode).toBe(false)
    expect(result.current.demoLoading).toBe(false)
    expect(loaded()).toEqual([])
  })

  it('is loading while it is fetched and read', async () => {
    const { result } = renderActions()
    let tried: Promise<void> = Promise.resolve()
    act(() => {
      tried = result.current.actions.handleTryDemo()
    })
    expect(result.current.demoLoading).toBe(true)
    await act(() => tried)
    expect(result.current.demoLoading).toBe(false)
  })

  it('shows sorted, with its own tax answers and no key, and fetches them along with its file', async () => {
    const mockCreate = await getMockCreate()
    mockCreate.mockReset()
    const { result } = renderActions()
    await act(() => result.current.actions.handleTryDemo())
    expect(fetch).toHaveBeenCalledWith(DEMO_SAMPLE_PATH)
    expect(fetch).toHaveBeenCalledWith(DEMO_ANSWERS_PATH)
    const { cat } = result.current
    expect(cat.allTransactions.filter((tx) => displayCategory(tx, cat.overrides) === UNSORTED)).toEqual([])
    expect(cat.uncategorizedCount).toBe(0)

    await act(() => result.current.actions.handleLensChange('tax-us'))
    expect(result.current.activeLens).toBe('tax-us')
    expect(result.current.tax.taxResults).toHaveLength(cat.allTransactions.length)
    expect(result.current.tax.taxResults!.find((r) => r.taxArea === 'form-2441')).toBeDefined()
    expect(mockCreate).not.toHaveBeenCalled()

    // Put away, its answers go with it: your own files' tax view asks for its own
    act(() => result.current.actions.handleDismissDemo())
    expect(result.current.tax.taxResults).toBeNull()
    act(() => result.current.actions.handleDroppedFiles([loadSampleFile('amex-gold.csv')]))
    await waitFor(() => expect(result.current.cat.files).toHaveLength(1))
    await act(() => result.current.actions.handleLensChange('tax-us'))
    expect(result.current.tax.taxResults).toBeNull()
  })

  it('takes its tax answers as it loads, with the tax view already showing', async () => {
    const mockCreate = await getMockCreate()
    mockCreate.mockReset()
    const { result, loaded } = renderActions()
    // The tax view, chosen for a file of your own since removed
    act(() => result.current.actions.handleDroppedFiles([loadSampleFile('amex-gold.csv')]))
    await waitFor(() => expect(loaded()).toEqual(['amex-gold.csv']))
    await act(() => result.current.actions.handleLensChange('tax-us'))
    act(() => result.current.actions.handleRemove(result.current.cat.files[0].id))
    expect(loaded()).toEqual([])

    await act(() => result.current.actions.handleTryDemo())
    expect(result.current.activeLens).toBe('tax-us')
    const ids = new Set(result.current.cat.allTransactions.map((tx) => tx.id))
    expect(result.current.tax.taxResults).toHaveLength(ids.size)
    expect(result.current.tax.taxResults!.every((r) => ids.has(r.id))).toBe(true)
    expect(mockCreate).not.toHaveBeenCalled()
  })

  it("drops the tax view's answers with the last file removed, as they were for its rows", async () => {
    const { result, loaded } = renderActions()
    act(() => result.current.actions.handleDroppedFiles([loadSampleFile('amex-gold.csv'), loadSampleFile('chase-checking.csv')]))
    await waitFor(() => expect(loaded()).toHaveLength(2))
    // As a visit kept with the tax view's answers opens
    act(() => result.current.tax.adopt(result.current.cat.allTransactions.map((tx) => ({ id: tx.id, taxArea: 'non-deductible' as const, ambiguous: false }))))
    const [first, second] = result.current.cat.files
    act(() => result.current.actions.handleRemove(first.id))
    expect(result.current.tax.taxResults).not.toBeNull()
    act(() => result.current.actions.handleRemove(second.id))
    expect(result.current.tax.taxResults).toBeNull()
  })

  it("says why the example couldn't load when its answers don't read", async () => {
    vi.stubGlobal('fetch', vi.fn((url: string) => {
      if (url === DEMO_SAMPLE_PATH) return Promise.resolve(new Response(demoCsv))
      return Promise.resolve(new Response('{"format":1,"categories":{"ZQXV":["Pets","Dogs"]},"tax":{}}'))
    }))
    const { result, loaded } = renderActions()
    await act(() => result.current.actions.handleTryDemo())
    expect(result.current.cat.error).toMatch(/ZQXV/)
    expect(result.current.isDemoMode).toBe(false)
    expect(loaded()).toEqual([])
  })

  it('goes on Dismiss, with its date range, back to the spending view', async () => {
    const { result, loaded, clearDateRange } = renderActions()
    await act(() => result.current.actions.handleTryDemo())
    await act(() => result.current.actions.handleLensChange('essentials'))
    expect(result.current.activeLens).toBe('essentials')

    act(() => result.current.actions.handleDismissDemo())
    expect(loaded()).toEqual([])
    expect(result.current.isDemoMode).toBe(false)
    expect(result.current.activeLens).toBe('spending')
    expect(clearDateRange).toHaveBeenCalledTimes(1)
  })
})

describe('useVisitActions — forgetting the visit', () => {
  it("clears the files, this tab's answers from Claude and the date range, and forgets what's kept", async () => {
    const { result, loaded, clearDateRange, forgetKept } = renderActions()
    act(() => result.current.actions.handleDroppedFiles([loadSampleFile('amex-gold.csv')]))
    await waitFor(() => expect(loaded()).toEqual(['amex-gold.csv']))
    await act(() => result.current.actions.handleLensChange('essentials'))
    sessionStorage.setItem('whoatemypaycheck:cat-cache', '{}')
    sessionStorage.setItem('whoatemypaycheck:tax-cache', '{}')

    act(() => result.current.actions.handleForgetVisit())
    expect(loaded()).toEqual([])
    expect(sessionStorage.getItem('whoatemypaycheck:cat-cache')).toBeNull()
    expect(sessionStorage.getItem('whoatemypaycheck:tax-cache')).toBeNull()
    expect(clearDateRange).toHaveBeenCalledTimes(1)
    expect(result.current.activeLens).toBe('spending')
    expect(forgetKept).toHaveBeenCalledTimes(1)
    expect(result.current.cat.error).toBeNull()
  })

  it("says so when the browser won't forget what it keeps", async () => {
    const { result } = renderActions({ forgetKept: vi.fn(() => Promise.reject(new Error('refused'))) })
    await act(async () => result.current.actions.handleForgetVisit())
    expect(result.current.cat.error).toBe("This browser couldn't forget the saved visit. Try again, or clear this site's data.")
  })
})

describe('useVisitActions — changing the view', () => {
  beforeEach(async () => {
    ;(await getMockCreate()).mockReset()
  })

  it('shows the tax view once Claude has answered for it', async () => {
    ;(await getMockCreate()).mockResolvedValue({
      stop_reason: 'end_turn',
      content: [{ type: 'text', text: '[]' }],
    })
    const { result, loaded } = renderActions({ apiKey: 'sk-ant-test-key' })
    act(() => result.current.actions.handleDroppedFiles([loadSampleFile('amex-gold.csv')]))
    await waitFor(() => expect(loaded()).toEqual(['amex-gold.csv']))

    await act(() => result.current.actions.handleLensChange('tax-us'))
    expect(result.current.activeLens).toBe('tax-us')
    expect(result.current.tax.taxResults).not.toBeNull()
  })

  it("stays on the tax view when Claude can't answer for it, and says why", async () => {
    ;(await getMockCreate()).mockRejectedValue(new Error('Claude is unavailable'))
    const { result, loaded } = renderActions({ apiKey: 'sk-ant-test-key' })
    act(() => result.current.actions.handleDroppedFiles([loadSampleFile('amex-gold.csv')]))
    await waitFor(() => expect(loaded()).toEqual(['amex-gold.csv']))

    await act(() => result.current.actions.handleLensChange('tax-us'))
    expect(result.current.activeLens).toBe('tax-us')
    expect(result.current.tax.taxResults).toBeNull()
    expect(result.current.cat.error).toMatch(/Claude is unavailable/)
  })

  it('shows the tax view with no key, asking nothing, and asks Claude once a key is given for it', async () => {
    const mockCreate = await getMockCreate()
    mockCreate.mockResolvedValue({ stop_reason: 'end_turn', content: [{ type: 'text', text: '[]' }] })
    const { result, loaded } = renderActions()
    act(() => result.current.actions.handleDroppedFiles([loadSampleFile('amex-gold.csv')]))
    await waitFor(() => expect(loaded()).toEqual(['amex-gold.csv']))

    await act(() => result.current.actions.handleLensChange('tax-us'))
    expect(result.current.activeLens).toBe('tax-us')
    expect(result.current.tax.taxResults).toBeNull()
    expect(mockCreate).not.toHaveBeenCalled()

    await act(() => result.current.actions.handleTaxRun('sk-ant-test-key'))
    expect(mockCreate).toHaveBeenCalled()
    expect(result.current.tax.taxResults).not.toBeNull()
  })

  it('asks Claude about every row, so a donation moved back to tuition after a run has its answer', async () => {
    const mockCreate = await getMockCreate()
    mockCreate.mockReset()
    mockCreate.mockResolvedValue({ stop_reason: 'end_turn', content: [{ type: 'text', text: '[]' }] })
    const { result, loaded } = renderActions()
    const school = new File([['Date,Description,Debit,Credit', '01/03/2024,QWZX ACADEMY BURSAR,4200.00,', '01/10/2024,QWZX ACADEMY BURSAR,250.00,'].join('\n')],
      'school.csv', { type: 'text/csv' })
    act(() => result.current.actions.handleDroppedFiles([school]))
    await waitFor(() => expect(loaded()).toEqual(['school.csv']))
    const [tuition, donation] = [4200, 250].map((amount) => result.current.cat.allTransactions.find((tx) => tx.amount === amount)!)
    act(() => result.current.cat.handleOverride(donation.id, 'Other', 'Donation'))

    await act(() => result.current.actions.handleTaxRun('sk-ant-test-key'))
    const asked = JSON.parse((mockCreate.mock.calls[0][0] as { messages: { content: string }[] }).messages[0].content) as { id: string }[]
    expect(asked.map((row) => row.id).sort()).toEqual([tuition.id, donation.id].sort())
    // As the view shows them (useChart): the donation's area is its category's, Claude's answer the tuition's
    const shown = () => taxAnswers(result.current.cat.allTransactions, result.current.tax.taxResults ?? [], result.current.cat.overrides, result.current.cat.subcategories)
    expect(shown().find((r) => r.id === donation.id)).toMatchObject({ taxArea: 'schedule-a', ambiguous: true, donation: true })
    expect(shown().find((r) => r.id === tuition.id)).toEqual({ id: tuition.id, taxArea: 'non-deductible', ambiguous: false })

    // Moved back to tuition, it has Claude's answer, with no run again
    act(() => result.current.cat.handleOverride(donation.id, 'Education', 'Tuition'))
    expect(shown().find((r) => r.id === donation.id)).toEqual({ id: donation.id, taxArea: 'non-deductible', ambiguous: false })
    expect(mockCreate).toHaveBeenCalledTimes(1)
  })

  it('leaves the tax view waiting for a run when there are no rows to ask about', async () => {
    const mockCreate = await getMockCreate()
    mockCreate.mockReset()
    const { result } = renderActions()
    await act(() => result.current.actions.handleTaxRun('sk-ant-test-key'))
    expect(mockCreate).not.toHaveBeenCalled()
    expect(result.current.tax.taxResults).toBeNull()
  })

  it("starts no run of Claude's while another is going, from the tax view or from sorting", async () => {
    const mockCreate = await getMockCreate()
    mockCreate.mockReset()
    // Claude's replies wait until the run is cancelled
    mockCreate.mockImplementation((_body: unknown, options?: { signal?: AbortSignal }) => new Promise((_resolve, reject) => {
      options?.signal?.addEventListener('abort', () => reject(new Error('Request was aborted.')))
    }))
    const { result, loaded } = renderActions({ apiKey: 'sk-ant-test-key' })
    act(() => result.current.actions.handleDroppedFiles([loadSampleFile('bofa-credit-card.csv')]))
    await waitFor(() => expect(loaded()).toEqual(['bofa-credit-card.csv']))

    // Sorting runs: the tax view neither starts one on showing, nor when asked
    act(() => void result.current.cat.handleCategorize())
    await waitFor(() => expect(mockCreate).toHaveBeenCalled())
    const sorting = mockCreate.mock.calls.length
    await act(() => result.current.actions.handleLensChange('tax-us'))
    await act(() => result.current.actions.handleTaxRun('sk-ant-test-key'))
    expect(mockCreate).toHaveBeenCalledTimes(sorting)
    expect(result.current.tax.taxProgress).toBeNull()
    act(() => result.current.cat.handleCancel())
    await waitFor(() => expect(result.current.cat.appState).toBe('idle'))

    // The tax lens runs: sorting doesn't start
    act(() => void result.current.actions.handleTaxRun('sk-ant-test-key'))
    await waitFor(() => expect(mockCreate.mock.calls.length).toBeGreaterThan(sorting))
    const both = mockCreate.mock.calls.length
    await act(() => result.current.cat.handleCategorize())
    expect(mockCreate).toHaveBeenCalledTimes(both)
    expect(result.current.cat.progress).toBeNull()
    // Cancel stops it, request and all
    act(() => result.current.cat.handleCancel())
    await waitFor(() => expect(result.current.tax.taxProgress).toBeNull())
    expect(result.current.cat.appState).toBe('done')
    expect(result.current.tax.taxResults).toBeNull()
  })
})
