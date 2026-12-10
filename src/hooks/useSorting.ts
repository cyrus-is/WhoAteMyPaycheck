import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Transaction } from '../lib/types'
import type { LensId } from '../lib/lenses/types'
import type { Store, UnsortedSummary } from '../lib/unsorted'
import { purchasesAndDeposits, unsortedSummary } from '../lib/unsorted'
import { estimateClaudeCents } from '../lib/claudeRequest'
import { isKeyRemembered, storeApiKey } from '../lib/apiKey'
import type { AiSetupCardProps } from '../components/AiSetupCard'
import type { KeptKey } from '../components/ForgetKey'
import type { ProgressProps } from '../components/Progress'
import type { CategorizationState } from './useCategorization'
import type { TaxLensState } from './useTaxLens'

interface SortingInput {
  cat: CategorizationState
  tax: TaxLensState
  /** The rows in view: the chosen period and person's */
  rows: Transaction[]
  lens: LensId
  apiKey: string
  setApiKey: (key: string) => void
  /** Asks Claude for the tax view's answers with this key (useVisitActions) */
  runTax: (key: string) => Promise<void>
}

export interface Sorting {
  /** The results, or the Sort screen over them */
  screen: 'results' | 'sort'
  open: () => void
  close: () => void
  /** What's not sorted yet in the rows in view, as the chart's Not sorted yet node has it */
  unsorted: UnsortedSummary
  /** A store's purchases given a category, or the pick taken back */
  pick: (store: Store, category: string | null) => void
  /** The Sort screen's card: Claude sorting what's left, in every file. Null when there's nothing to send */
  sortCard: AiSetupCardProps | null
  /** The tax view's card, while it has no answers */
  taxCard: AiSetupCardProps
  /** A run of Claude's under way that the results show, as its own card isn't in view */
  running: ProgressProps | null
  /** The key kept in this browser, for the files menu to forget too. Null with none */
  key: KeptKey | null
}

/**
 * The Sort screen, and Claude's two optional runs: sorting what's left, and the tax view. The key
 * they need is entered on their cards, and forgotten there or in the files menu.
 */
export function useSorting({ cat, tax, rows, lens, apiKey, setApiKey, runTax }: SortingInput): Sorting {
  const [screen, setScreen] = useState<'results' | 'sort'>('results')
  // With the files gone (the last removed, the example put away), the next ones open on the results
  if (screen === 'sort' && cat.allTransactions.length === 0) setScreen('results')
  const unsorted = useMemo(() => unsortedSummary(rows, cat.overrides), [rows, cat.overrides])
  // What opened the Sort screen, for the focus to go back to on Done. The chart's node is drawn
  // anew meanwhile, so for it the focus goes to the Sort them button; with everything sorted
  // there's none, and it goes to the view shown, in the row of views, which is always there
  const opener = useRef<HTMLElement | null>(null)
  const returning = useRef(false)

  useEffect(() => {
    if (screen !== 'results' || !returning.current) return
    returning.current = false
    const back = opener.current?.isConnected
      ? opener.current
      : document.querySelector<HTMLElement>('.sort-line__btn') ?? document.querySelector<HTMLElement>('.lens-switcher [aria-pressed="true"]')
    back?.focus()
  }, [screen])

  // Kept the same between renders: the chart's drawing effect depends on its onSort, and would
  // otherwise tear the chart down and draw it again on every render of the page
  const open = useCallback(() => {
    opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
    setScreen('sort')
  }, [])
  const close = useCallback(() => {
    returning.current = true
    setScreen('results')
  }, [])

  const pick = (store: Store, category: string | null) => {
    if (category === null) cat.handleForget(store.sampleId)
    else cat.handleSortStore(store.sampleId, category)
  }

  const forgetKey = () => {
    storeApiKey('', false)
    setApiKey('')
  }
  const keyProps = {
    hasKey: apiKey !== '',
    remembered: apiKey !== '' && isKeyRemembered(),
    onForgetKey: forgetKey,
    onCancel: cat.handleCancel,
  }
  const keep = (key: string, remember: boolean) => {
    storeApiKey(key, remember)
    setApiKey(key)
  }

  // One run of Claude's at a time: the two share the abort ref and the page's state, so while one
  // runs, the other's card says so in place of its button
  const sortCard: AiSetupCardProps | null = cat.uncategorizedCount === 0 && !cat.progress ? null : {
    ...keyProps,
    task: 'sort',
    count: cat.uncategorizedCount,
    items: purchasesAndDeposits(cat.forClaude),
    cents: estimateClaudeCents(cat.uncategorizedCount),
    sample: cat.forClaude.find((tx) => tx.type === 'debit') ?? cat.forClaude[0],
    progress: cat.progress,
    busy: tax.taxProgress ? 'finding tax deductions' : null,
    onKey: keep,
    onRun: () => void cat.handleCategorize(),
  }

  const count = cat.allTransactions.length
  const taxCard: AiSetupCardProps = {
    ...keyProps,
    task: 'tax',
    count,
    items: `${count} ${count === 1 ? 'transaction' : 'transactions'}`,
    cents: estimateClaudeCents(count),
    sample: cat.allTransactions.find((tx) => tx.type === 'debit'),
    progress: tax.taxProgress,
    busy: cat.progress ? 'sorting your transactions' : null,
    // Saving a key here is asking for the answers: the card has said what it costs
    onKey: (key, remember) => {
      keep(key, remember)
      void runTax(key)
    },
    onRun: () => void runTax(apiKey),
  }

  // The Sort screen's card shows sorting's progress, and the tax view's card the tax lens's
  const running: ProgressProps | null =
    cat.progress && screen === 'results'
      ? { label: 'Sorting', ...cat.progress, onCancel: cat.handleCancel, cancelName: 'Cancel categorization' }
      : tax.taxProgress && lens !== 'tax-us'
        ? { label: 'Looking for deductions', ...tax.taxProgress, onCancel: cat.handleCancel, cancelName: 'Cancel tax categorization', tone: 'tax' }
        : null

  const key = keyProps.hasKey ? { remembered: keyProps.remembered, forget: forgetKey } : null

  return { screen, open, close, unsorted, pick, sortCard, taxCard, running, key }
}
