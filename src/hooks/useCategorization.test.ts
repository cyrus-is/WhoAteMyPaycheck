/**
 * Offline-first classification tests for useCategorization.handleFiles
 * (docs/classification-improvement-fable.md §2.C, docs/product-review-fable.md §5 PR-2).
 */
import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { readFileSync } from 'fs'
import { resolve } from 'path'
import { useCategorization } from './useCategorization'
import { newFileId, newTransactionId } from '../lib/ids'
import type { SavedVisit } from '../lib/savedVisit'
import type { Transaction } from '../lib/types'
import { summarizeFiles } from '../lib/fileSummary'

function loadSampleFile(filename: string): File {
  const content = readFileSync(resolve(__dirname, '../../sample-data', filename), 'utf8')
  return new File([content], filename, { type: 'text/csv' })
}

// A Chase-format row for a fictional merchant unknown to both the shipped dictionary and
// the merchantLookup regex table, but carrying a bank Category column the harvester can
// resolve — isolates these tests from sample-data/*.csv, whose real merchants increasingly
// get intercepted upstream as the dictionary/regex tables grow (§4 PR-5/PR-7).
function bankCategoryOnlyFile(): File {
  const content = [
    'Transaction Date,Post Date,Description,Category,Type,Amount,Memo',
    '01/01/2024,01/02/2024,GADGET NOOK LLC,Electronics,Sale,45.00,',
  ].join('\n')
  return new File([content], 'bank-category-only.csv', { type: 'text/csv' })
}

function debitCreditFile(name: string, rows: string[]): File {
  return new File([['Date,Description,Debit,Credit', ...rows].join('\n')], name, { type: 'text/csv' })
}

// Node's experimental webstorage shadows jsdom's localStorage with a non-functional stub, and on
// Node 22 jsdom's storage carries corrections from one test to the next: every test gets a fresh
// working one (as App.test.tsx does)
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

beforeEach(() => {
  vi.stubGlobal('localStorage', memoryStorage())
})
afterEach(() => {
  vi.unstubAllGlobals()
})

describe('useCategorization — overlapping exports and same-named files', () => {
  it('counts the overlap of two exports of one account once, and again when one is removed', async () => {
    const { result } = renderHook(() => useCategorization(''))
    await act(async () => {
      await result.current.handleFiles([
        debitCreditFile('checking-jan-feb.csv', ['01/05/2024,GROCER,80.00,', '02/01/2024,RENT,1500.00,', '02/14/2024,GROCER,95.00,']),
        debitCreditFile('checking-feb-mar.csv', ['02/01/2024,RENT,1500.00,', '02/14/2024,GROCER,95.00,', '03/01/2024,RENT,1500.00,']),
      ])
    })
    expect(result.current.allTransactions).toHaveLength(4)
    // The files menu's count: the two rows both have are counted once, in the later file
    const duplicates = () => summarizeFiles(result.current.files).map((f) => f.duplicates)
    expect(duplicates()).toEqual([0, 2])

    const first = result.current.files[0].id
    act(() => result.current.handleRemove(first))
    expect(result.current.allTransactions).toHaveLength(3)
    expect(duplicates()).toEqual([0])
  })

  it("reports a file none of whose rows could be read, with the reason", async () => {
    const { result } = renderHook(() => useCategorization(''))
    await act(async () => {
      await result.current.handleFiles([debitCreditFile('odd.csv', ['13/45/2024,GROCER,80.00,', '99/99/2024,FUEL,5.00,'])])
    })
    expect(result.current.parseFailedFiles.map((f) => [f.name, f.parseError])).toEqual([
      ['odd.csv', 'no row could be read: 2 had an unreadable date or amount, or no description'],
    ])
  })

  it('reports a file with no header row whose columns cannot be told apart as such', async () => {
    const { result } = renderHook(() => useCategorization(''))
    const file = new File(['01/02/2024,CORNER GROCER,82.15,,917.85\n01/05/2024,ACME PAYROLL,,2500.00,3417.85\n'], 'nohead.csv', { type: 'text/csv' })
    await act(async () => {
      await result.current.handleFiles([file])
    })
    expect(result.current.parseFailedFiles[0].parseError).toMatch(/^no header row/)
  })

  it('skips the same export dropped again', async () => {
    const { result } = renderHook(() => useCategorization(''))
    const rows = ['01/05/2024,GROCER,80.00,', '01/09/2024,FUEL,5.00,']
    await act(async () => {
      await result.current.handleFiles([debitCreditFile('activity.csv', rows)])
    })
    await act(async () => {
      await result.current.handleFiles([debitCreditFile('activity.csv', rows)])
    })
    expect(result.current.files.map((f) => f.name)).toEqual(['activity.csv'])
    expect(summarizeFiles(result.current.files)[0].duplicates).toBe(0)
  })

  it('skips an export dropped again that loaded under a new name, and loads a different one', async () => {
    const { result } = renderHook(() => useCategorization(''))
    const mine = ['01/05/2024,GROCER,80.00,', '01/09/2024,FUEL,40.00,']
    await act(async () => {
      await result.current.handleFiles([debitCreditFile('activity.csv', ['03/02/2024,BOOKS,30.00,'])])
    })
    await act(async () => {
      await result.current.handleFiles([debitCreditFile('activity.csv', mine)])
    })
    await act(async () => {
      await result.current.handleFiles([debitCreditFile('activity.csv', mine)])
    })
    await act(async () => {
      await result.current.handleFiles([debitCreditFile('activity.csv', ['01/05/2024,GROCER,80.00,', '01/09/2024,FUEL,41.00,'])])
    })
    expect(result.current.files.map((f) => f.name)).toEqual(['activity.csv', 'activity (2).csv', 'activity (3).csv'])
  })

  it("carries the user's override to the row that counts once its twin's export is removed", async () => {
    const { result } = renderHook(() => useCategorization(''))
    const shared = ['02/01/2024,RENT,1500.00,', '02/14/2024,GROCER,95.00,']
    await act(async () => {
      await result.current.handleFiles([
        debitCreditFile('checking-jan-feb.csv', ['01/05/2024,GROCER,80.00,', ...shared]),
        debitCreditFile('checking-feb-mar.csv', [...shared, '03/01/2024,RENT,1500.00,']),
      ])
    })
    const groceryFeb = result.current.allTransactions.find((tx) => tx.description === 'GROCER' && tx.amount === 95)!
    act(() => result.current.handleOverride(groceryFeb.id, 'Dining'))
    act(() => result.current.handleRemove(result.current.files[0].id))

    const promoted = result.current.allTransactions.find((tx) => tx.description === 'GROCER' && tx.amount === 95)!
    expect(promoted.id).not.toBe(groceryFeb.id)
    expect(result.current.overrides[promoted.id]).toBe('Dining')
  })

  it('loads a second file with a name already loaded, under a unique name', async () => {
    const { result } = renderHook(() => useCategorization(''))
    await act(async () => {
      await result.current.handleFiles([debitCreditFile('Activity.csv', ['01/05/2024,GROCER,80.00,'])])
    })
    await act(async () => {
      await result.current.handleFiles([new File([['Posted Date,Payee,Amount', '01/09/2024,HARDWARE,-61.00'].join('\n')], 'Activity.csv', { type: 'text/csv' })])
    })
    expect(result.current.files.map((f) => f.name)).toEqual(['Activity.csv', 'Activity (2).csv'])
    expect(result.current.allTransactions.map((tx) => tx.sourceFile)).toEqual(['Activity.csv', 'Activity (2).csv'])
  })

  it('does not pair a debit and a credit from two exports of the same account as a transfer', async () => {
    const { result } = renderHook(() => useCategorization(''))
    await act(async () => {
      await result.current.handleFiles([
        debitCreditFile('checking-1.csv', ['01/02/2024,GROCER,80.00,', '01/10/2024,EXT TRNSFR,500.00,', '01/20/2024,RENT,1500.00,']),
        debitCreditFile('checking-2.csv', ['01/10/2024,EXT TRNSFR,500.00,', '01/20/2024,RENT,1500.00,', '01/12/2024,DEPOSIT,,500.00']),
      ])
    })
    const deposit = result.current.allTransactions.find((tx) => tx.description === 'DEPOSIT')
    expect(deposit?.category).not.toBe('Transfer')
  })
})

describe('useCategorization — transfer re-detection', () => {
  it('releases a row whose transfer partner moves to a closer match in a later file', async () => {
    const { result } = renderHook(() => useCategorization(''))
    const byFile = (f: string) => result.current.allTransactions.find((tx) => tx.sourceFile === f)

    await act(async () => {
      await result.current.handleFiles([
        debitCreditFile('checking.csv', ['01/10/2024,EXT TRNSFR,500.00,']),
        debitCreditFile('savings.csv', ['01/14/2024,DEPOSIT,,500.00']),
      ])
    })
    expect(byFile('savings.csv')?.category).toBe('Transfer')

    await act(async () => {
      await result.current.handleFiles([debitCreditFile('brokerage.csv', ['01/10/2024,DEPOSIT,,500.00'])])
    })

    expect(byFile('checking.csv')?.category).toBe('Transfer')
    expect(byFile('brokerage.csv')?.category).toBe('Transfer')
    expect(byFile('savings.csv')?.category).not.toBe('Transfer')
  })
  it('releases a row whose transfer partner is removed', async () => {
    const { result } = renderHook(() => useCategorization(''))
    const byFile = (f: string) => result.current.allTransactions.find((tx) => tx.sourceFile === f)

    await act(async () => {
      await result.current.handleFiles([
        debitCreditFile('checking.csv', ['01/10/2024,EXT TRNSFR,500.00,']),
        debitCreditFile('savings.csv', ['01/11/2024,DEPOSIT,,500.00']),
      ])
    })
    expect(byFile('checking.csv')?.category).toBe('Transfer')

    const savings = result.current.files.find((f) => f.name === 'savings.csv')!
    act(() => result.current.handleRemove(savings.id))

    expect(byFile('savings.csv')).toBeUndefined()
    expect(byFile('checking.csv')?.category).not.toBe('Transfer')
  })
})

describe('useCategorization — offline-first classification', () => {
  it('classifies known merchants via classifyByMerchant in handleFiles with no API key', async () => {
    const { result } = renderHook(() => useCategorization(''))

    await act(async () => {
      await result.current.handleFiles([loadSampleFile('bofa-credit-card.csv')])
    })

    expect(result.current.allTransactions.length).toBeGreaterThan(0)
    expect(result.current.hasCategorized).toBe(true)
    // bofa-credit-card.csv has a known offline miss (AMAZON MKTPLACE PMTS variant) — partial, not full, coverage
    expect(result.current.uncategorizedCount).toBeGreaterThan(0)
    expect(result.current.percentCategorized).toBeGreaterThanOrEqual(80)
    expect(result.current.percentCategorized).toBeLessThan(100)
    // No API key — the Claude button must stay hidden regardless of the remainder
    expect(result.current.showCategorizeBtn).toBe(false)
  })

  it('gates the Claude button on both a present API key and a nonzero remainder', async () => {
    const { result } = renderHook(() => useCategorization('sk-ant-test-key'))

    await act(async () => {
      await result.current.handleFiles([loadSampleFile('bofa-credit-card.csv')])
    })

    expect(result.current.uncategorizedCount).toBeGreaterThan(0)
    expect(result.current.showCategorizeBtn).toBe(true)
  })

  it('does not overwrite transactions already classified offline when more files are added', async () => {
    const { result } = renderHook(() => useCategorization(''))

    await act(async () => {
      await result.current.handleFiles([loadSampleFile('bofa-credit-card.csv')])
    })

    const classified = result.current.allTransactions.find((tx) => tx.subcategory !== '')
    expect(classified).toBeDefined()
    const before = { category: classified!.category, subcategory: classified!.subcategory }

    await act(async () => {
      await result.current.handleFiles([loadSampleFile('amex-gold.csv')])
    })

    expect(result.current.files.length).toBe(2)
    const after = result.current.allTransactions.find((tx) => tx.id === classified!.id)
    expect(after?.category).toBe(before.category)
    expect(after?.subcategory).toBe(before.subcategory)
  })

  it('harvests bank-provided categories for merchants unknown to the dictionary and regex table (§4 PR-5)', async () => {
    const { result } = renderHook(() => useCategorization(''))

    await act(async () => {
      await result.current.handleFiles([loadSampleFile('monzo-uk.csv'), bankCategoryOnlyFile()])
    })

    // "GADGET NOOK LLC" doesn't match any merchantLookup rule or shipped dictionary entry,
    // but its bank Category column says "Electronics".
    const gadgetNook = result.current.allTransactions.find((tx) => tx.description === 'GADGET NOOK LLC')
    expect(gadgetNook).toBeDefined()
    expect(gadgetNook?.category).toBe('Shopping')
    expect(gadgetNook?.subcategory).toBe('Electronics')
    expect(gadgetNook?.source).toBe('bank')

    // Known merchants classified by the dictionary must NOT be tagged with a bank source.
    const tesco = result.current.allTransactions.find((tx) => tx.description.includes('Tesco Express'))
    expect(tesco?.category).toBe('Groceries')
    expect(tesco?.source).toBeUndefined()
  })

  it('never touches the network while classifying offline', async () => {
    const fetchSpy = vi.fn(() => Promise.reject(new Error('unexpected network request in test')))
    vi.stubGlobal('fetch', fetchSpy)
    try {
      const { result } = renderHook(() => useCategorization(''))
      await act(async () => {
        await result.current.handleFiles([loadSampleFile('bofa-credit-card.csv')])
      })
      expect(result.current.allTransactions.length).toBeGreaterThan(0)
      expect(fetchSpy).not.toHaveBeenCalled()
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('a finished run goes back to idle when the files are cleared', async () => {
    vi.doMock('../lib/categorize', () => ({
      categorizeTransactions: vi.fn(async (transactions: { id: string }[]) =>
        transactions.map((tx) => ({ id: tx.id, category: 'Shopping', subcategory: 'Online shopping' })),
      ),
    }))
    try {
      const { result } = renderHook(() => useCategorization('sk-ant-test-key'))
      // bofa-credit-card.csv has an offline miss, so the run goes to Claude and ends as done
      await act(async () => {
        await result.current.handleFiles([loadSampleFile('bofa-credit-card.csv')])
      })
      await act(async () => {
        await result.current.handleCategorize()
      })
      expect(result.current.appState).toBe('done')

      act(() => result.current.handleClearAll())
      expect(result.current.appState).toBe('idle')
    } finally {
      vi.doUnmock('../lib/categorize')
    }
  })

  it('clears the bank source tag when a mode-change re-run overwrites it with a Claude result', async () => {
    vi.doMock('../lib/categorize', () => ({
      categorizeTransactions: vi.fn(async (transactions: { id: string }[]) =>
        transactions.map((tx) => ({ id: tx.id, category: 'Shopping', subcategory: 'Online shopping' })),
      ),
    }))
    try {
      const { result } = renderHook(() => useCategorization('sk-ant-test-key'))

      // monzo-uk.csv + bankCategoryOnlyFile() alone are fully covered by the offline layers
      // (dictionary + bank harvesting), so they never reach Claude on their own.
      // bofa-credit-card.csv has a genuine offline miss (see the "gates the Claude button"
      // test above), which forces the first handleCategorize call to actually run and
      // record lastCategorizedMode — required for a later mode switch to be recognized as
      // a mode-change re-run.
      await act(async () => {
        await result.current.handleFiles([loadSampleFile('monzo-uk.csv'), bankCategoryOnlyFile(), loadSampleFile('bofa-credit-card.csv')])
      })

      const gadgetNook = result.current.allTransactions.find((tx) => tx.description === 'GADGET NOOK LLC')
      expect(gadgetNook?.source).toBe('bank')

      await act(async () => {
        await result.current.handleCategorize()
      })
      expect(result.current.lastCategorizedMode).toBe('simple')
      expect(result.current.allTransactions.find((tx) => tx.description === 'GADGET NOOK LLC')?.source).toBe('bank')

      // Now switch modes and re-run — a mode-change run resends ALL non-Transfer
      // transactions to Claude, including the already bank-categorized GADGET NOOK row.
      act(() => {
        result.current.setCategorizationMode('detailed')
      })

      await act(async () => {
        await result.current.handleCategorize()
      })

      const reCategorized = result.current.allTransactions.find((tx) => tx.description === 'GADGET NOOK LLC')
      expect(reCategorized?.category).toBe('Shopping')
      expect(reCategorized?.subcategory).toBe('Online shopping')
      expect(reCategorized?.source).toBeUndefined()
    } finally {
      vi.doUnmock('../lib/categorize')
    }
  })

  it('after a mode change, a released transfer is categorized again instead of keeping the old answer', async () => {
    vi.doMock('../lib/categorize', () => ({
      categorizeTransactions: vi.fn(async (transactions: { id: string }[]) =>
        transactions.map((tx) => ({ id: tx.id, category: 'Shopping', subcategory: 'Online shopping' })),
      ),
    }))
    try {
      const { result } = renderHook(() => useCategorization('sk-ant-test-key'))
      const row = () => result.current.allTransactions.find((tx) => tx.description === 'NORTHWIND TRNSFR')

      await act(async () => {
        await result.current.handleFiles([
          debitCreditFile('checking.csv', ['01/10/2024,NORTHWIND TRNSFR,500.00,', '01/12/2024,SOUTHWIND GADGETS,30.00,']),
        ])
      })
      await act(async () => {
        await result.current.handleCategorize()
      })
      expect(row()?.category).toBe('Shopping')

      await act(async () => {
        await result.current.handleFiles([debitCreditFile('savings.csv', ['01/11/2024,DEPOSIT,,500.00'])])
      })
      expect(row()?.category).toBe('Transfer')

      act(() => result.current.setCategorizationMode('detailed'))
      await act(async () => {
        await result.current.handleCategorize()
      })
      const savings = result.current.files.find((f) => f.name === 'savings.csv')!
      act(() => result.current.handleRemove(savings.id))

      expect(row()).toMatchObject({ category: 'Other', subcategory: '' })
    } finally {
      vi.doUnmock('../lib/categorize')
    }
  })

  it('after a mode change, a transfer released mid-run waits for a run in the new mode', async () => {
    let calls = 0
    let finish: () => void = () => {}
    vi.doMock('../lib/categorize', () => ({
      categorizeTransactions: vi.fn(async (transactions: { id: string }[]) => {
        calls += 1
        if (calls === 2) await new Promise<void>((resolve) => { finish = resolve })
        return transactions.map((tx) => ({ id: tx.id, category: 'Shopping', subcategory: 'Online shopping' }))
      }),
    }))
    try {
      const { result } = renderHook(() => useCategorization('sk-ant-test-key'))
      const row = () => result.current.allTransactions.find((tx) => tx.description === 'NORTHWIND TRNSFR')

      await act(async () => {
        await result.current.handleFiles([
          debitCreditFile('checking.csv', ['01/10/2024,NORTHWIND TRNSFR,500.00,', '01/12/2024,SOUTHWIND GADGETS,30.00,']),
        ])
      })
      await act(async () => {
        await result.current.handleCategorize()
      })
      await act(async () => {
        await result.current.handleFiles([debitCreditFile('savings.csv', ['01/11/2024,DEPOSIT,,500.00'])])
      })
      expect(row()?.category).toBe('Transfer')

      act(() => result.current.setCategorizationMode('detailed'))
      let run: Promise<void> = Promise.resolve()
      act(() => {
        run = result.current.handleCategorize()
      })
      await vi.waitFor(() => expect(calls).toBe(2))
      const savings = result.current.files.find((f) => f.name === 'savings.csv')!
      act(() => result.current.handleRemove(savings.id))
      await act(async () => {
        finish()
        await run
      })

      expect(row()).toMatchObject({ category: 'Other', subcategory: '' })
    } finally {
      vi.doUnmock('../lib/categorize')
    }
  })

  it('a row paired mid-run keeps the answer the run brought back, for when it is released', async () => {
    let finish: () => void = () => {}
    vi.doMock('../lib/categorize', () => ({
      categorizeTransactions: vi.fn(async (transactions: { id: string }[]) => {
        await new Promise<void>((resolve) => { finish = resolve })
        return transactions.map((tx) => ({ id: tx.id, category: 'Shopping', subcategory: 'Online shopping' }))
      }),
    }))
    try {
      const { result } = renderHook(() => useCategorization('sk-ant-test-key'))
      const row = () => result.current.allTransactions.find((tx) => tx.description === 'NORTHWIND TRNSFR')

      await act(async () => {
        await result.current.handleFiles([debitCreditFile('checking.csv', ['01/10/2024,NORTHWIND TRNSFR,500.00,'])])
      })
      let run: Promise<void> = Promise.resolve()
      act(() => {
        run = result.current.handleCategorize()
      })
      const { categorizeTransactions } = await import('../lib/categorize')
      await vi.waitFor(() => expect(categorizeTransactions).toHaveBeenCalled())
      await act(async () => {
        await result.current.handleFiles([debitCreditFile('savings.csv', ['01/11/2024,DEPOSIT,,500.00'])])
      })
      expect(row()?.category).toBe('Transfer')
      await act(async () => {
        finish()
        await run
      })
      expect(row()?.category).toBe('Transfer')

      const savings = result.current.files.find((f) => f.name === 'savings.csv')!
      act(() => result.current.handleRemove(savings.id))
      expect(row()).toMatchObject({ category: 'Shopping', subcategory: 'Online shopping' })
    } finally {
      vi.doUnmock('../lib/categorize')
    }
  })

  it("keeps Claude's answer over an offline match even when it comes back without a subcategory, as files change", async () => {
    vi.doMock('../lib/categorize', () => ({
      categorizeTransactions: vi.fn(async (transactions: { id: string }[]) =>
        transactions.map((tx) => ({ id: tx.id, category: 'Shopping', subcategory: '' })),
      ),
    }))
    try {
      const { result } = renderHook(() => useCategorization('sk-ant-test-key'))
      const row = () => result.current.allTransactions.find((tx) => tx.description === 'NETFLIX.COM')

      await act(async () => {
        await result.current.handleFiles([
          debitCreditFile('checking.csv', ['01/10/2024,NETFLIX.COM,15.49,', '01/12/2024,SOUTHWIND GADGETS,30.00,']),
        ])
      })
      expect(row()).toMatchObject({ category: 'Subscriptions', subcategory: 'Streaming' })
      await act(async () => {
        await result.current.handleCategorize()
      })
      act(() => result.current.setCategorizationMode('detailed'))
      await act(async () => {
        await result.current.handleCategorize()
      })
      expect(row()).toMatchObject({ category: 'Shopping', subcategory: '' })
      await act(async () => {
        await result.current.handleFiles([debitCreditFile('savings.csv', ['02/01/2024,DEPOSIT,,75.00'])])
      })
      expect(row()).toMatchObject({ category: 'Shopping', subcategory: '' })
    } finally {
      vi.doUnmock('../lib/categorize')
    }
  })

  it('still counts as categorized when every categorized row pairs as a transfer', async () => {
    vi.doMock('../lib/categorize', () => ({
      categorizeTransactions: vi.fn(async (transactions: { id: string }[]) =>
        transactions.map((tx) => ({ id: tx.id, category: 'Shopping', subcategory: 'Online shopping' })),
      ),
    }))
    try {
      const { result } = renderHook(() => useCategorization('sk-ant-test-key'))
      await act(async () => {
        await result.current.handleFiles([debitCreditFile('checking.csv', ['01/10/2024,NORTHWIND TRNSFR,500.00,'])])
      })
      await act(async () => {
        await result.current.handleCategorize()
      })
      expect(result.current.hasCategorized).toBe(true)
      await act(async () => {
        await result.current.handleFiles([debitCreditFile('savings.csv', ['01/11/2024,DEPOSIT,,500.00'])])
      })
      expect(result.current.allTransactions.find((tx) => tx.description === 'NORTHWIND TRNSFR')?.category).toBe('Transfer')
      expect(result.current.hasCategorized).toBe(true)
    } finally {
      vi.doUnmock('../lib/categorize')
    }
  })

  it('says how many rows Claude declined, and sends them again on the next run', async () => {
    // First run: the first row's batch is declined, so it gets no answer (lib/categorize.ts);
    // later runs answer everything
    let runs = 0
    vi.doMock('../lib/categorize', () => ({
      categorizeTransactions: vi.fn(async (transactions: { id: string }[]) => {
        runs++
        return transactions
          .filter((_, i) => runs > 1 || i > 0)
          .map((tx) => ({ id: tx.id, category: 'Shopping', subcategory: 'Online shopping' }))
      }),
    }))
    try {
      const { result } = renderHook(() => useCategorization('sk-ant-test-key'))
      await act(async () => {
        await result.current.handleFiles([
          debitCreditFile('checking.csv', ['01/10/2024,SOUTHWIND GADGETS,30.00,', '01/12/2024,EASTWIND CRAFTS,12.00,']),
        ])
      })
      await act(async () => {
        await result.current.handleCategorize()
      })
      expect(result.current.error).toBe('Claude declined to categorize 1 transaction, so it was left unchanged. You can set it by hand.')
      expect(result.current.hasCategorized).toBe(true)
      const unanswered = result.current.allTransactions.filter((tx) => tx.subcategory === '')
      expect(unanswered).toHaveLength(1)

      await act(async () => {
        await result.current.handleCategorize()
      })
      expect(result.current.error).toBeNull()
      expect(result.current.allTransactions.find((tx) => tx.id === unanswered[0].id)).toMatchObject({ category: 'Shopping', subcategory: 'Online shopping' })
    } finally {
      vi.doUnmock('../lib/categorize')
    }
  })

  it('keeps the categories of rows Claude declines after a mode change', async () => {
    // Simple mode answers both rows; the detailed run that follows is declined outright
    let runs = 0
    vi.doMock('../lib/categorize', () => ({
      categorizeTransactions: vi.fn(async (transactions: { id: string }[]) => {
        runs++
        return runs === 1 ? transactions.map((tx) => ({ id: tx.id, category: 'Shopping', subcategory: 'General' })) : []
      }),
    }))
    try {
      const { result } = renderHook(() => useCategorization('sk-ant-test-key'))
      await act(async () => {
        await result.current.handleFiles([
          debitCreditFile('checking.csv', ['01/10/2024,SOUTHWIND GADGETS,30.00,', '01/12/2024,EASTWIND CRAFTS,12.00,']),
        ])
      })
      await act(async () => {
        await result.current.handleCategorize()
      })
      act(() => result.current.setCategorizationMode('detailed'))
      await act(async () => {
        await result.current.handleCategorize()
      })
      expect(runs).toBe(2)
      expect(result.current.error).toBe('Claude declined to categorize 2 transactions, so they were left unchanged. You can set them by hand.')
      expect(result.current.allTransactions.map(({ category, subcategory }) => ({ category, subcategory }))).toEqual([
        { category: 'Shopping', subcategory: 'General' },
        { category: 'Shopping', subcategory: 'General' },
      ])
    } finally {
      vi.doUnmock('../lib/categorize')
    }
  })
})

describe('useCategorization — corrections kept between visits', () => {
  const checking = () => debitCreditFile('checking.csv', ['01/05/2024,CORNER GROCER,80.00,', '01/09/2024,CORNER GROCER,12.00,', '01/12/2024,FUEL STOP,41.20,'])
  const byAmount = (txs: { id: string; amount: number }[], amount: number) => txs.find((tx) => tx.amount === amount)!.id

  it("keeps a row's correction for the same row in a later visit", async () => {
    const first = renderHook(() => useCategorization(''))
    await act(async () => {
      await first.result.current.handleFiles([checking()])
    })
    const id = byAmount(first.result.current.allTransactions, 80)
    act(() => first.result.current.handleOverride(id, 'Dining'))
    expect(first.result.current.correctionCount).toBe(1)
    act(() => first.result.current.handleClearAll())
    expect(first.result.current.correctionCount).toBe(1)
    first.unmount()

    const later = renderHook(() => useCategorization(''))
    await act(async () => {
      await later.result.current.handleFiles([checking()])
    })
    const again = byAmount(later.result.current.allTransactions, 80)
    expect(again).not.toBe(id)
    expect(later.result.current.overrides).toEqual({ [again]: 'Dining' })
  })

  it("undoes a row's correction when its original category is chosen again", async () => {
    const { result } = renderHook(() => useCategorization(''))
    await act(async () => {
      await result.current.handleFiles([debitCreditFile('coffee.csv', ['01/05/2024,STARBUCKS STORE 01234,6.50,'])])
    })
    // A row a classifier has filed (an untouched one shows Uncategorized: Other for it is a choice)
    const filed = result.current.allTransactions.find((tx) => tx.subcategory !== '')!
    const [id, original] = [filed.id, filed.category]
    act(() => result.current.handleOverride(id, original === 'Dining' ? 'Travel' : 'Dining'))
    expect(result.current.correctionCount).toBe(1)
    act(() => result.current.handleOverride(id, original))
    expect(result.current.correctionCount).toBe(0)
    expect(result.current.overrides).toEqual({})
    expect(localStorage.getItem('whoatemypaycheck:corrections')).toBeNull()
  })

  it("doesn't keep corrections made to sample data, and takes up the kept ones after", async () => {
    localStorage.setItem('whoatemypaycheck:corrections', JSON.stringify({ v: 1, rows: {}, merchants: { kept: 'Travel' } }))
    const { result, rerender } = renderHook(({ keep }) => useCategorization('', keep), { initialProps: { keep: false } })
    await act(async () => {
      await result.current.handleFiles([checking()])
    })
    act(() => result.current.handleOverride(byAmount(result.current.allTransactions, 80), 'Dining'))
    // Sample data starts with none of the kept corrections
    expect(result.current.correctionCount).toBe(1)
    expect(result.current.correctionsKept).toBe(false)
    expect(JSON.parse(localStorage.getItem('whoatemypaycheck:corrections')!).rows).toEqual({})
    act(() => result.current.handleClearAll())
    rerender({ keep: true })
    expect(result.current.correctionCount).toBe(1)
    expect(result.current.correctionsKept).toBe(true)
  })

  it("sets the kept corrections aside for sample data, so Forget all there doesn't seem to drop them", async () => {
    localStorage.setItem('whoatemypaycheck:corrections', JSON.stringify({ v: 1, rows: {}, merchants: { kept: 'Travel' } }))
    const { result, rerender } = renderHook(({ keep }) => useCategorization('', keep), { initialProps: { keep: true } })
    expect(result.current.correctionCount).toBe(1)
    rerender({ keep: false })
    expect(result.current.correctionCount).toBe(0)
    act(() => result.current.handleForgetAll())
    rerender({ keep: true })
    expect(result.current.correctionCount).toBe(1)
  })

  it('files a row no classifier has touched as Other when asked, and undoes it on request', async () => {
    const { result } = renderHook(() => useCategorization(''))
    await act(async () => {
      await result.current.handleFiles([debitCreditFile('odd.csv', ['01/05/2024,GADGET NOOK LLC,45.00,'])])
    })
    const id = byAmount(result.current.allTransactions, 45)
    act(() => result.current.handleOverride(id, 'Dining'))
    act(() => result.current.handleOverride(id, 'Other'))
    expect(result.current.overrides).toEqual({ [id]: 'Other' })
    expect(result.current.uncategorizedCount).toBe(0)
    act(() => result.current.handleUndo(id))
    expect(result.current.overrides).toEqual({})
    expect(result.current.uncategorizedCount).toBe(1)
  })

  it("leaves storage alone on loading, and takes up another tab's change", async () => {
    const other = JSON.stringify({ v: 2, everything: 'else' })
    localStorage.setItem('whoatemypaycheck:corrections', other)
    const { result } = renderHook(() => useCategorization(''))
    await act(async () => {
      await result.current.handleFiles([checking()])
    })
    expect(localStorage.getItem('whoatemypaycheck:corrections')).toBe(other)

    const id = byAmount(result.current.allTransactions, 80)
    act(() => result.current.handleOverride(id, 'Dining'))
    const stored = JSON.parse(localStorage.getItem('whoatemypaycheck:corrections')!)
    // Another tab adds a merchant correction; this tab's next change keeps it
    localStorage.setItem('whoatemypaycheck:corrections', JSON.stringify({ ...stored, merchants: { fromTab: 'Travel' } }))
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: 'whoatemypaycheck:corrections' }))
    })
    expect(result.current.correctionCount).toBe(2)
    act(() => result.current.handleOverride(byAmount(result.current.allTransactions, 12), 'Dining'))
    expect(JSON.parse(localStorage.getItem('whoatemypaycheck:corrections')!).merchants).toEqual({ fromTab: 'Travel' })
  })

  it("gives a merchant's other rows a correction on request, in later visits too, until it is forgotten", async () => {
    const first = renderHook(() => useCategorization(''))
    await act(async () => {
      await first.result.current.handleFiles([checking()])
    })
    const [big, small] = [80, 12].map((amount) => byAmount(first.result.current.allTransactions, amount))
    act(() => first.result.current.handleOverride(big, 'Dining'))
    expect(first.result.current.correctionInfo[big]).toMatchObject({ others: 1, source: 'row' })
    expect(first.result.current.overrides[small]).toBeUndefined()
    act(() => first.result.current.handleRemember(big))
    expect(first.result.current.overrides[small]).toBe('Dining')
    expect(first.result.current.correctionInfo[small]).toMatchObject({ source: 'merchant' })
    first.unmount()

    const later = renderHook(() => useCategorization(''))
    await act(async () => {
      await later.result.current.handleFiles([checking()])
    })
    const [big2, small2, fuel] = [80, 12, 41.2].map((amount) => byAmount(later.result.current.allTransactions, amount))
    expect(later.result.current.overrides).toEqual({ [big2]: 'Dining', [small2]: 'Dining' })
    act(() => later.result.current.handleForget(small2))
    expect(later.result.current.overrides).toEqual({ [big2]: 'Dining' })
    expect(later.result.current.overrides[fuel]).toBeUndefined()
    act(() => later.result.current.handleForgetAll())
    expect(later.result.current.overrides).toEqual({})
    expect(localStorage.getItem('whoatemypaycheck:corrections')).toBeNull()
  })

  it('has no mode change to act on when every row left is one the user has corrected', async () => {
    vi.doMock('../lib/categorize', () => ({
      categorizeTransactions: vi.fn(async (transactions: { id: string }[]) =>
        transactions.map((tx) => ({ id: tx.id, category: 'Shopping', subcategory: 'Online shopping' })),
      ),
    }))
    try {
      const { result } = renderHook(() => useCategorization('sk-ant-test-key'))
      await act(async () => {
        await result.current.handleFiles([debitCreditFile('odd.csv', ['01/05/2024,GADGET NOOK LLC,45.00,'])])
      })
      await act(async () => {
        await result.current.handleCategorize()
      })
      act(() => result.current.handleOverride(byAmount(result.current.allTransactions, 45), 'Dining'))
      act(() => result.current.setCategorizationMode('detailed'))
      // Nothing to ask about: no "Mode changed" banner, no "classify 0 transactions" button
      expect(result.current.modeChanged).toBe(false)
      expect(result.current.showCategorizeBtn).toBe(false)
      await act(async () => {
        await result.current.handleCategorize()
      })
      expect(result.current.modeChanged).toBe(false)
      expect(result.current.showCategorizeBtn).toBe(false)
    } finally {
      vi.doUnmock('../lib/categorize')
    }
  })

  it("doesn't ask Claude about a row the user has corrected", async () => {
    const asked: string[] = []
    vi.doMock('../lib/categorize', () => ({
      categorizeTransactions: vi.fn(async (transactions: { id: string; description: string }[]) => {
        asked.push(...transactions.map((tx) => tx.description))
        return transactions.map((tx) => ({ id: tx.id, category: 'Shopping', subcategory: 'Online shopping' }))
      }),
    }))
    try {
      const { result } = renderHook(() => useCategorization('sk-ant-test-key'))
      await act(async () => {
        await result.current.handleFiles([debitCreditFile('odd.csv', ['01/05/2024,GADGET NOOK LLC,45.00,', '01/07/2024,ZORVANTA QUILLWORKS,12.00,'])])
      })
      expect(result.current.uncategorizedCount).toBe(2)
      act(() => result.current.handleOverride(byAmount(result.current.allTransactions, 45), 'Shopping'))
      expect(result.current.uncategorizedCount).toBe(1)
      await act(async () => {
        await result.current.handleCategorize()
      })
      expect(asked).toEqual(['ZORVANTA QUILLWORKS'])
    } finally {
      vi.doUnmock('../lib/categorize')
    }
  })
})

describe('useCategorization — a saved visit', () => {
  it('starts from the files and modes kept, and gives files dropped later ids of their own', async () => {
    // Kept with the ids this page would give next, as a fresh page's would be: a file dropped now
    // would share them unless the ids continue past the kept ones
    const file = Number(newFileId().split('-')[1]) + 1
    const first = Number(newTransactionId().split('-')[1]) + 1
    const row = (n: number): Transaction => ({
      id: `tx-${n}`, date: new Date(2024, 0, n), description: 'CORNER GROCER', amount: 80, type: 'debit',
      category: 'Groceries', subcategory: 'Supermarket', sourceFile: 'checking.csv',
    })
    const saved: SavedVisit = {
      files: [{ id: `file-${file}`, name: 'checking.csv', rawHeaders: ['Date', 'Description', 'Debit', 'Credit'], transactions: [row(first), row(first + 1)] }],
      categorizationMode: 'detailed',
      lastCategorizedMode: 'detailed',
      names: {},
      taxResults: null,
      taxOverrides: {},
    }

    const { result } = renderHook(() => useCategorization('', true, saved))
    expect(result.current.files).toEqual(saved.files)
    expect(result.current.categorizationMode).toBe('detailed')
    expect(result.current.lastCategorizedMode).toBe('detailed')
    expect(result.current.hasCategorized).toBe(true)

    await act(async () => {
      await result.current.handleFiles([debitCreditFile('savings.csv', ['03/01/2024,ZQXV KIOSK,4.00,', '03/02/2024,ZQXV KIOSK,5.00,'])])
    })
    expect(result.current.files).toHaveLength(2)
    const ids = result.current.files.flatMap((f) => [f.id, ...f.transactions.map((t) => t.id)])
    expect(new Set(ids).size).toBe(ids.length)
  })
})

describe('useCategorization — a saved visit, forgotten or categorized again', () => {
  it("doesn't add files still being read when everything is cleared", async () => {
    const { result } = renderHook(() => useCategorization(''))
    let reading: Promise<void> = Promise.resolve()
    act(() => {
      reading = result.current.handleFiles([debitCreditFile('savings.csv', ['03/01/2024,ZQXV KIOSK,4.00,'])])
    })
    act(() => result.current.handleClearAll())
    await act(() => reading)
    expect(result.current.files).toEqual([])
    expect(result.current.appState).toBe('idle')
  })

  it("gives a row Claude leaves out the dictionary's answer on a page opened on a saved visit", async () => {
    // A fresh page: the shipped dictionary isn't loaded until something asks for it
    vi.resetModules()
    vi.doMock('../lib/categorize', () => ({
      // Claude's reply leaves the row out: categorize answers it with the placeholder
      categorizeTransactions: vi.fn(async (transactions: { id: string }[]) =>
        transactions.map((tx) => ({ id: tx.id, category: 'Other', subcategory: '' })),
      ),
    }))
    try {
      const { useCategorization: fresh } = await import('./useCategorization')
      const { classifyByMerchant } = await import('../lib/merchantLookup')
      // Known to the dictionary only, not the merchant table
      expect(classifyByMerchant('RESY', 'debit')).toBeNull()
      const row: Transaction = {
        id: 'tx-1', date: new Date(2024, 0, 5), description: 'RESY', amount: 60, type: 'debit',
        category: 'Dining', subcategory: 'Restaurant', sourceFile: 'card.csv',
      }
      const saved: SavedVisit = {
        files: [{ id: 'file-1', name: 'card.csv', rawHeaders: [], transactions: [row] }],
        categorizationMode: 'simple', lastCategorizedMode: 'simple', names: {}, taxResults: null, taxOverrides: {},
      }
      const { result } = renderHook(() => fresh('sk-ant-test-key', true, saved))
      act(() => result.current.setCategorizationMode('detailed'))
      await act(async () => {
        await result.current.handleCategorize()
      })
      expect(result.current.allTransactions.map(({ category, subcategory }) => ({ category, subcategory }))).toEqual([
        { category: 'Dining', subcategory: 'Restaurant' },
      ])
    } finally {
      vi.doUnmock('../lib/categorize')
    }
  })
})
