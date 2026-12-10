import { useCallback, useMemo, useRef, useState } from 'react'
import { DropZone } from './components/DropZone'
import { RawTable } from './components/RawTable'
import { ApiKeyEntry } from './components/ApiKeyEntry'
import { SankeyChart } from './components/SankeyChart'
import { TransactionTable } from './components/TransactionTable'
import { TransactionFilters } from './components/TransactionFilters'
import { useTableFilters } from './hooks/useTableFilters'
import { DateFilter } from './components/DateFilter'
import { LensSwitcher } from './components/LensSwitcher'
import { CategorizationModeSelector } from './components/CategorizationModeSelector'
import { TaxFlagPanel } from './components/TaxFlagPanel'
import { BudgetPanel } from './components/BudgetPanel'
import type { LensId } from './lib/lenses/types'
import { exportTaxCSV } from './lib/lenses/export'
import { getStoredApiKey } from './lib/apiKey'
import { fetchDemoFile } from './lib/demoData'
import type { ChartPick } from './lib/sankey'
import { inRange } from './lib/dateRange'
import { useCategorization } from './hooks/useCategorization'
import { useTaxLens } from './hooks/useTaxLens'
import { useBudget } from './hooks/useBudget'
import { usePeople } from './hooks/usePeople'
import { useSaveVisit } from './hooks/useSaveVisit'
import { useDateRange } from './hooks/useDateRange'
import { useHiddenCategories } from './hooks/useHiddenCategories'
import { useChart } from './hooks/useChart'
import { useInsights } from './hooks/useInsights'
import { SavedVisitNote } from './components/SavedVisitNote'
import type { SavedVisit, VisitOnLoad } from './lib/savedVisit'
import { clearCache } from './lib/categorizationCache'
import { clearTaxCache } from './lib/lenses/taxCache'
import { PeoplePanel } from './components/PeoplePanel'
import { HowItWorksModal } from './components/HowItWorksModal'
import { AnomalyInsights } from './components/AnomalyInsights'
import { RecurringPanel } from './components/RecurringPanel'
import { CategoryVisibilityToggle } from './components/CategoryVisibilityToggle'
import { ErrorBoundary } from './components/ErrorBoundary'

interface AppProps {
  /** The visit kept from last time (main.tsx loads it). Without one, nothing is kept */
  saved?: VisitOnLoad
}

const NOTHING_KEPT: VisitOnLoad = { visit: null, canSave: false }

export function App({ saved = NOTHING_KEPT }: AppProps) {
  const [apiKey, setApiKey] = useState<string>(() => getStoredApiKey())
  const [mergeThreshold, setMergeThreshold] = useState(0.02)
  const [activeLens, setActiveLens] = useState<LensId>('spending')
  const [showHowItWorks, setShowHowItWorks] = useState(false)
  const [isDemoMode, setIsDemoMode] = useState(false)
  const [demoLoading, setDemoLoading] = useState(false)
  const [hiddenCategories, setHiddenCategories] = useHiddenCategories()

  // Corrections to the sample data aren't kept: they'd apply to the user's own rows later
  const cat = useCategorization(apiKey, !isDemoMode, saved.visit)
  const tax = useTaxLens(saved.visit)
  const people = usePeople(cat.allTransactions, cat.files, saved.visit?.names)

  // What's kept for the next visit: never the sample data, nor what's on the page while it loads
  const visit = useMemo<SavedVisit | null>(
    () => (isDemoMode || demoLoading ? null : {
      files: cat.files,
      categorizationMode: cat.categorizationMode,
      lastCategorizedMode: cat.lastCategorizedMode,
      names: people.typed,
      taxResults: tax.taxResults,
      taxOverrides: tax.taxOverrides,
    }),
    [isDemoMode, demoLoading, cat.files, cat.categorizationMode, cat.lastCategorizedMode, people.typed, tax.taxResults, tax.taxOverrides],
  )
  const keeping = useSaveVisit(visit, saved.canSave)

  const { range: dateRange, setRange: setDateRange, minDate, maxDate, clear: clearDateRange } = useDateRange(cat.allTransactions)

  // The chosen person's rows in the date range, or everyone's. The budget is the household's: it's
  // hidden while one person's rows are shown
  const filteredTransactions = useMemo(() => inRange(people.shown, dateRange), [people.shown, dateRange])

  const budget = useBudget(
    cat.allTransactions,
    filteredTransactions,
    cat.hasCategorized,
    cat.overrides,
    minDate,
    maxDate,
    dateRange,
    activeLens,
  )

  const handleApiKey = useCallback((key: string) => {
    setApiKey(key)
  }, [])

  const handleCloseHowItWorks = useCallback(() => {
    setShowHowItWorks(false)
  }, [])

  // Wipes the sample data + everything derived from it (date range, demo flag) so it can
  // never linger mixed into a subsequent real import — used by both the drop path below and
  // the explicit "Dismiss" button.
  const resetDemoState = useCallback(() => {
    cat.handleClearAll()
    // The sample rows' tax answers would stand in for the user's own, and be kept with them
    tax.reset()
    setIsDemoMode(false)
    clearDateRange()
  }, [cat, tax, clearDateRange])

  // Routes real drops/browses through the same handleFiles pipeline as the demo button. If a
  // demo was active, the sample file is cleared first — otherwise it would merge unlabeled
  // into the user's real data.
  const handleDroppedFiles = useCallback((newFiles: File[]) => {
    if (isDemoMode) resetDemoState()
    cat.handleFiles(newFiles)
  }, [cat, isDemoMode, resetDemoState])

  const handleTryDemo = useCallback(async () => {
    setDemoLoading(true)
    cat.setError(null)
    try {
      const file = await fetchDemoFile()
      await cat.handleFiles([file])
      setIsDemoMode(true)
    } catch (e) {
      cat.setError(e instanceof Error ? e.message : 'Failed to load sample data')
    } finally {
      setDemoLoading(false)
    }
  }, [cat])

  const handleDismissDemo = useCallback(() => {
    cat.handleCancel()
    resetDemoState()
    setActiveLens('spending')
  }, [cat, resetDemoState])

  // Names are dropped with the files they were given for (usePeople); corrections and the budget
  // are kept apart from the visit, and stay. Claude's answers for this tab go too: their keys hold
  // the rows' descriptions and amounts
  const handleForgetVisit = useCallback(() => {
    cat.handleCancel()
    cat.handleClearAll()
    tax.reset()
    clearCache()
    clearTaxCache()
    clearDateRange()
    setActiveLens('spending')
    keeping.forget().catch(() => cat.setError("This browser couldn't forget the saved visit. Try again, or clear this site's data."))
  }, [cat, tax, keeping, clearDateRange])

  const handleLensChange = useCallback(async (lens: LensId) => {
    setActiveLens(lens)
    if (lens === 'tax-us') {
      const ok = await tax.fetchTaxResults(
        cat.allTransactions,
        apiKey,
        cat.abortRef,
        cat.setError,
        cat.setAppState,
      )
      if (!ok) setActiveLens('spending')
    }
  }, [tax, cat.allTransactions, apiKey, cat.abortRef, cat.setError, cat.setAppState])

  const { data: sankeyData, empty: sankeyIsEmpty, spendingCategories } = useChart({
    loaded: cat.allTransactions.length > 0, rows: filteredTransactions, overrides: cat.overrides, lens: activeLens,
    hidden: hiddenCategories, tax, mode: cat.categorizationMode, mergeThreshold,
  })

  // The table's own filters, and the chart node or flow clicked to list its rows
  const tableFilters = useTableFilters(filteredTransactions, cat.overrides, sankeyData)
  const tableRef = useRef<HTMLDivElement>(null)
  const pickFlow = tableFilters.pick
  // Kept the same between renders: the chart redraws whenever its onSelect changes
  const handleSelectFlow = useCallback((pick: ChartPick) => {
    pickFlow(pick)
    const still = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches ?? false
    tableRef.current?.scrollIntoView?.({ behavior: still ? 'auto' : 'smooth', block: 'start' })
  }, [pickFlow])

  const { anomalies, recurring: recurringMerchants } = useInsights({
    history: people.shown, rows: filteredTransactions, range: dateRange, overrides: cat.overrides,
    categorized: cat.hasCategorized, lens: activeLens,
  })

  return (
    <div className="app">
      <header className="app-header">
        <img className="app-header__logo" src="/favicon.svg" alt="" width={56} height={56} />
        <div className="app-header__text">
          <h1>WhoAteMyPaycheck</h1>
          <p className="tagline">Drag-drop your bank CSVs, see where your money goes.</p>
        </div>
        <button
          className="app-header__hiw-btn"
          onClick={() => setShowHowItWorks(true)}
          title="How WhoAteMyPaycheck works"
        >
          How it works
        </button>
      </header>

      <main className="app-main">
        <ApiKeyEntry onKey={handleApiKey} hasKey={!!apiKey} />

        <DropZone
          onFiles={handleDroppedFiles}
          onRejected={cat.setError}
          disabled={cat.appState === 'categorizing' || cat.appState === 'loading' || demoLoading}
        />

        {cat.files.length === 0 && cat.appState !== 'loading' && (
          <div className="demo-prompt">
            <span className="demo-prompt__text">Don't have a CSV handy?</span>
            <button
              className="demo-prompt__btn"
              onClick={handleTryDemo}
              disabled={demoLoading}
            >
              {demoLoading ? 'Loading sample data…' : 'Try with sample data'}
            </button>
          </div>
        )}

        {isDemoMode && (
          <div className="demo-banner" role="status" aria-live="polite">
            <span>
              Viewing sample data — a fictional household, not your real spending.
            </span>
            <button className="demo-banner__dismiss" onClick={handleDismissDemo}>
              Dismiss
            </button>
          </div>
        )}

        {cat.appState === 'loading' && (
          <div className="loading-state">
            <span className="loading-spinner" />
            Reading files…
          </div>
        )}

        {cat.error && (
          <div className="error-banner">
            <span>{cat.error}</span>
            <button className="error-banner__dismiss" onClick={() => cat.setError(null)} aria-label="Dismiss">✕</button>
          </div>
        )}

        {cat.parseFailedFiles.length > 0 && (
          <div className="warn-banner">
            <strong>Format detection failed</strong> for:{' '}
            {cat.parseFailedFiles.map((f) => (f.parseError ? `${f.name} (${f.parseError})` : f.name)).join('; ')}.
            {' '}Check that it is a transaction export from your bank.
          </div>
        )}

        {(() => {
          const totalSkipped = cat.files.reduce((sum, f) => sum + (f.skippedRows ?? 0), 0)
          return totalSkipped > 0 ? (
            <div className="warn-banner">
              <strong>{totalSkipped} row{totalSkipped !== 1 ? 's' : ''} skipped</strong>: their date or amount couldn't be read.
              {' '}These transactions were excluded from the analysis.
            </div>
          ) : null
        })()}

        {cat.duplicateCount > 0 && (
          <div className="warn-banner">
            <strong>{cat.duplicateCount} row{cat.duplicateCount !== 1 ? 's' : ''} counted once</strong>: another
            {' '}loaded export of the same account already has {cat.duplicateCount !== 1 ? 'them' : 'it'}.
          </div>
        )}

        {cat.allTransactions.length > 0 && (
          <div className="file-summary">
            <span>{cat.files.length} file{cat.files.length !== 1 ? 's' : ''} loaded</span>
            <span className="file-summary__sep">·</span>
            <span>{cat.allTransactions.length} transactions</span>
            {cat.hasCategorized && filteredTransactions.length !== cat.allTransactions.length && (
              <>
                <span className="file-summary__sep">·</span>
                <span>
                  {filteredTransactions.length}{' '}
                  {people.person === null ? 'in range' : people.person ? `for ${people.person}` : 'with no one named'}
                  {people.person !== null && (dateRange.start !== minDate || dateRange.end !== maxDate) && ' in range'}
                </span>
              </>
            )}
            {!isDemoMode && <SavedVisitNote status={keeping.status} onForget={handleForgetVisit} />}
          </div>
        )}

        {cat.allTransactions.length > 0 && apiKey && cat.appState !== 'categorizing' && (
          <CategorizationModeSelector
            mode={cat.categorizationMode}
            onChange={cat.setCategorizationMode}
          />
        )}

        {cat.showCategorizeBtn && (
          <div className="categorize-wrap">
            <button className="categorize-btn" onClick={cat.handleCategorize}>
              {cat.modeChanged
                ? 'Re-categorize with Claude'
                : `Categorize remaining ${cat.uncategorizedCount} with Claude`}
            </button>
            <p className="categorize-hint">
              Sends merchant names and amounts to Claude API to classify{' '}
              {cat.uncategorizedCount} transaction{cat.uncategorizedCount !== 1 ? 's' : ''} into
              spending categories. Your browser calls Claude directly — no data passes through our
              servers.
            </p>
          </div>
        )}

        {cat.modeChanged && cat.appState !== 'categorizing' && (
          <div className="warn-banner">
            Mode changed to <strong>{cat.categorizationMode}</strong>. Hit{' '}
            <em>Re-categorize with Claude</em> to apply the new breakdown.
          </div>
        )}

        {!apiKey && cat.allTransactions.length > 0 && cat.uncategorizedCount > 0 && (
          <div className="warn-banner">
            {cat.percentCategorized}% categorized on-device. Add a Claude API key to categorize
            the rest.
          </div>
        )}

        {cat.appState === 'categorizing' && cat.progress && (
          <div className="progress-bar-wrap">
            <div
              className="progress-bar"
              style={{ width: `${Math.round((cat.progress.done / cat.progress.total) * 100)}%` }}
            />
            <span className="progress-label">
              Categorizing… {cat.progress.done}/{cat.progress.total}
            </span>
            <button className="progress-cancel" onClick={cat.handleCancel} aria-label="Cancel categorization">
              Cancel
            </button>
          </div>
        )}

        {cat.appState === 'categorizing' && tax.taxProgress && (
          <div className="progress-bar-wrap">
            <div
              className="progress-bar progress-bar--tax"
              style={{ width: `${Math.round((tax.taxProgress.done / tax.taxProgress.total) * 100)}%` }}
            />
            <span className="progress-label">
              Tax analysis… {tax.taxProgress.done}/{tax.taxProgress.total}
            </span>
            <button className="progress-cancel" onClick={cat.handleCancel} aria-label="Cancel tax categorization">
              Cancel
            </button>
          </div>
        )}

        {cat.allTransactions.length > 0 && (
          <LensSwitcher
            active={activeLens}
            onChange={handleLensChange}
            taxReady={cat.hasCategorized && (!!apiKey || tax.taxResults !== null)}
            taxDisabledReason={
              !apiKey
                ? 'Add a Claude API key to unlock the Tax lens'
                : 'Categorize at least one transaction first to unlock the Tax lens'
            }
          />
        )}

        {cat.allTransactions.length > 0 && minDate && (
          <DateFilter
            range={dateRange}
            minDate={minDate}
            maxDate={maxDate}
            onChange={setDateRange}
          />
        )}

        {people.holders.length >= 2 && (
          <PeoplePanel
            holders={people.holders}
            names={people.names}
            people={people.people}
            unnamed={people.unnamed}
            person={people.person}
            onChoose={people.choose}
            onName={people.name}
          />
        )}

        {activeLens === 'tax-us' && cat.appState === 'categorizing' && tax.taxProgress && (
          <div className="lens-loading-state">
            <span className="loading-spinner" />
            Analyzing {tax.taxProgress.total} transactions for tax areas…
          </div>
        )}

        {activeLens === 'tax-us' && !tax.taxResults && cat.appState !== 'categorizing' && cat.hasCategorized && (
          <div className="empty-state">
            <p>Tax analysis failed. Check your API key and try again.</p>
          </div>
        )}

        {budget.budget && activeLens === 'spending' && cat.hasCategorized && people.person === null && (
          <div className="budget-overlay-toggle">
            <label className="budget-overlay-label">
              <input
                type="checkbox"
                checked={budget.showBudgetOverlay}
                onChange={(e) => budget.setShowBudgetOverlay(e.target.checked)}
              />
              Show budget limits on chart
            </label>
          </div>
        )}

        {spendingCategories.length > 0 && (
          <CategoryVisibilityToggle
            categories={spendingCategories}
            hidden={hiddenCategories}
            onChange={setHiddenCategories}
          />
        )}

        {sankeyIsEmpty ? (
          <div className="empty-state">
            <p>
              No {activeLens === 'tax-us' ? 'deductible expenses' : 'income or expenses'} to
              display for this date range.
            </p>
            <p className="empty-state__hint">
              {activeLens === 'tax-us'
                ? 'Everything in this period was classified as Non-Deductible, or try expanding the date range.'
                : "Try expanding the date range, or check that transfers aren't masking income/expenses."}
            </p>
          </div>
        ) : (
          sankeyData && (
            <ErrorBoundary>
              <SankeyChart
                data={sankeyData}
                mergeThreshold={mergeThreshold}
                onMergeThresholdChange={setMergeThreshold}
                onSelect={handleSelectFlow}
                width={cat.categorizationMode === 'detailed' && activeLens === 'spending' ? 1200 : undefined}
                height={cat.categorizationMode === 'detailed' && activeLens === 'spending' ? 560 : undefined}
                budgetOverlay={people.person === null ? budget.budgetOverlayMap : undefined}
              />
            </ErrorBoundary>
          )
        )}

        {activeLens === 'tax-us' && tax.taxResults && (
          <>
            <div className="tax-export-wrap">
              <button
                className="tax-export-btn"
                onClick={() => exportTaxCSV(filteredTransactions, tax.taxResults!, tax.taxOverrides)}
              >
                Export for CPA
              </button>
              <span className="tax-export-hint">
                CSV sorted by tax area — share with your accountant
              </span>
            </div>
            <TaxFlagPanel
              transactions={filteredTransactions}
              taxResults={tax.taxResults}
              taxOverrides={tax.taxOverrides}
              onOverride={tax.handleTaxOverride}
            />
          </>
        )}

        <AnomalyInsights anomalies={anomalies} />

        {/* Deliberately lens-independent, like BudgetPanel below — subscriptions don't change
            meaning across spending/essentials/tax views, so the panel stays visible on all three. */}
        <ErrorBoundary>
          <RecurringPanel merchants={recurringMerchants} />
        </ErrorBoundary>

        {people.person !== null && (
          <p className="people-panel__note">The budget covers everyone's spending: choose Everyone to see it.</p>
        )}
        {/* Hidden rather than removed while one person is shown, so it stays as the user left it */}
        <div hidden={people.person !== null}>
        <ErrorBoundary>
          <BudgetPanel
            budget={budget.budget}
            comparison={budget.budgetComparison}
            canGenerate={cat.hasCategorized && !isDemoMode && !demoLoading}
            hasEnoughHistory={budget.hasEnoughHistory}
            sampleData={isDemoMode || demoLoading}
            onGenerate={budget.handleGenerateBudget}
            onUpdate={budget.handleUpdateBudget}
            onImport={budget.handleImportBudget}
            onClear={budget.handleClearBudget}
          />
        </ErrorBoundary>
        </div>

        {cat.allTransactions.length > 0 ? (
          <TransactionTable
            ref={tableRef}
            transactions={tableFilters.shown}
            total={filteredTransactions.length}
            filters={
              <TransactionFilters
                search={tableFilters.search}
                onSearch={tableFilters.setSearch}
                category={tableFilters.category}
                categories={tableFilters.categories}
                onCategory={tableFilters.setCategory}
                flow={tableFilters.flow}
                onClearFlow={tableFilters.clearFlow}
                onClear={tableFilters.clear}
              />
            }
            overrides={cat.overrides}
            correctionInfo={cat.correctionInfo}
            correctionCount={cat.correctionCount}
            correctionsKept={cat.correctionsKept}
            onOverride={cat.handleOverride}
            onRemember={cat.handleRemember}
            onUndo={cat.handleUndo}
            onForget={cat.handleForget}
            onForgetAll={cat.handleForgetAll}
          />
        ) : (
          <RawTable files={cat.files} onRemove={cat.handleRemove} />
        )}
      </main>

      <HowItWorksModal open={showHowItWorks} onClose={handleCloseHowItWorks} />
    </div>
  )
}
