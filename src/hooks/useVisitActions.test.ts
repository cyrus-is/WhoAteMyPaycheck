import { afterEach, beforeEach, describe, it, expect, vi, type Mock } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'
import { useState } from 'react'
import { readFileSync } from 'fs'
import { resolve } from 'path'
import { useCategorization } from './useCategorization'
import { useTaxLens } from './useTaxLens'
import { STILL_WORKING, useVisitActions } from './useVisitActions'
import { DEMO_SAMPLE_PATH } from '../lib/demoData'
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

  it("goes back to the spending view when Claude can't answer for the tax view, and says why", async () => {
    ;(await getMockCreate()).mockRejectedValue(new Error('Claude is unavailable'))
    const { result, loaded } = renderActions({ apiKey: 'sk-ant-test-key' })
    act(() => result.current.actions.handleDroppedFiles([loadSampleFile('amex-gold.csv')]))
    await waitFor(() => expect(loaded()).toEqual(['amex-gold.csv']))

    await act(() => result.current.actions.handleLensChange('tax-us'))
    expect(result.current.activeLens).toBe('spending')
    expect(result.current.cat.error).toMatch(/Claude is unavailable/)
  })
})
