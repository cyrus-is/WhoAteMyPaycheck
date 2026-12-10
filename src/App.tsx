import { lazy, useCallback, useMemo, useState } from 'react'
import { RawTable } from './components/RawTable'
import { SankeyChart } from './components/SankeyChart'
import { ResultsView } from './components/ResultsView'
import { TransactionsTab } from './components/TransactionsTab'
import { useTableFilters } from './hooks/useTableFilters'
import { ControlsRow } from './components/ControlsRow'
import { MoneyTotals } from './components/MoneyTotals'
import { ResultTabs } from './components/ResultTabs'
import type { LensId } from './lib/lenses/types'
import { getStoredApiKey } from './lib/apiKey'
import { inRange } from './lib/dateRange'
import { useCategorization } from './hooks/useCategorization'
import { useTaxLens } from './hooks/useTaxLens'
import { useBudget } from './hooks/useBudget'
import { usePeople } from './hooks/usePeople'
import { useSaveVisit } from './hooks/useSaveVisit'
import { useDateRange } from './hooks/useDateRange'
import { useHiddenCategories } from './hooks/useHiddenCategories'
import { useChart } from './hooks/useChart'
import { useChartClicks } from './hooks/useChartClicks'
import { useInsights } from './hooks/useInsights'
import { useVisitActions } from './hooks/useVisitActions'
import { useSorting } from './hooks/useSorting'
import { usePageDrop } from './hooks/usePageDrop'
import { useFocusOnArrival } from './hooks/useFocusOnArrival'
import { useDeleteData } from './hooks/useDeleteData'
import { hasKeptData } from './lib/deleteData'
import type { SavedVisit, VisitOnLoad } from './lib/savedVisit'
import { RecurringPanel } from './components/RecurringPanel'
import { ErrorBoundary } from './components/ErrorBoundary'
import { Welcome } from './components/Welcome'
import { AppFrame } from './components/AppFrame'
import { TopBar } from './components/TopBar'
import { FilesMenu } from './components/FilesMenu'
import { NamingContext } from './hooks/useNaming'
import { summarizeFiles } from './lib/fileSummary'
import { unloadedCards } from './lib/fileCoverage'
import { SortLine } from './components/SortLine'
import { Progress } from './components/Progress'
import { LazyPart } from './components/LazyPart'

// Each opens on a click, so each loads then, not with the page
const SortScreen = lazy(() => import('./components/SortScreen').then((m) => ({ default: m.SortScreen })))
const AiSetupCard = lazy(() => import('./components/AiSetupCard').then((m) => ({ default: m.AiSetupCard })))
// One shows in Tax deductions once it has answers; the other once the results do, in a tab hidden until opened
const TaxPanel = lazy(() => import('./components/TaxPanel').then((m) => ({ default: m.TaxPanel })))
const BudgetTab = lazy(() => import('./components/BudgetTab').then((m) => ({ default: m.BudgetTab })))

interface AppProps {
  /** The visit kept from last time (main.tsx loads it). Without one, nothing is kept */
  saved?: VisitOnLoad
}

const NOTHING_KEPT: VisitOnLoad = { visit: null, canSave: false }

export function App({ saved = NOTHING_KEPT }: AppProps) {
  const [apiKey, setApiKey] = useState<string>(() => getStoredApiKey())
  const [activeLens, setActiveLens] = useState<LensId>('spending')
  const [showHowItWorks, setShowHowItWorks] = useState(false)
  // The tab open under the chart: not kept between visits
  const [tab, setTab] = useState<'transactions' | 'bills' | 'budget'>('transactions')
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
      names: people.typed,
      taxResults: tax.taxResults,
      taxOverrides: tax.taxOverrides,
    }),
    [isDemoMode, demoLoading, cat.files, people.typed, tax.taxResults, tax.taxOverrides],
  )
  const keeping = useSaveVisit(visit, saved.canSave)
  const deleteData = useDeleteData(keeping.end, cat.handleCancel)

  const { range: dateRange, typed: typedRange, setRange: setDateRange, minDate, maxDate, clear: clearDateRange } = useDateRange(cat.allTransactions)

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

  const handleCloseHowItWorks = useCallback(() => {
    setShowHowItWorks(false)
  }, [])

  const actions = useVisitActions({
    cat, tax, forgetKept: keeping.forget, apiKey, isDemoMode, setIsDemoMode, setDemoLoading, setActiveLens, clearDateRange,
  })
  const busy = cat.appState === 'categorizing' || cat.appState === 'loading' || demoLoading
  const sorting = useSorting({
    cat, tax, rows: filteredTransactions, lens: activeLens, apiKey, setApiKey, runTax: actions.handleTaxRun,
  })
  // A drop on the page closes How it works, so what came of it shows
  const { dragging } = usePageDrop(
    (files) => { setShowHowItWorks(false); actions.handleDroppedFiles(files) },
    !busy,
    () => { setShowHowItWorks(false); actions.handleDropWhileBusy() },
  )

  const { data: sankeyData, empty: sankeyIsEmpty, spendingCategories, expanded, toggle, totals, taxResults } = useChart({
    loaded: cat.allTransactions.length > 0, rows: filteredTransactions, overrides: cat.overrides, lens: activeLens,
    hidden: hiddenCategories, tax, subcategories: cat.subcategories,
  })

  // The table's own filters, and the chart node or flow clicked to list its rows
  const tableFilters = useTableFilters(filteredTransactions, cat.overrides, sankeyData, cat.subcategories)
  const { listRef, select: listFromChart, open: openInChart } = useChartClicks(expanded, toggle, tableFilters.pick, setTab)
  const chartClicks = { onSelect: listFromChart, onToggle: openInChart, onSort: sorting.open }

  const { anomalies, recurring: recurringMerchants } = useInsights({
    history: people.shown, rows: filteredTransactions, range: dateRange, overrides: cat.overrides, categorized: cat.hasCategorized,
  })

  // Where the focus goes once the files load and the welcome, with the control used, is gone: the
  // files button, which lists them. And back on the welcome, once the files are gone with the menu
  // used (the last one removed, the example put away, the visit forgotten): its Choose button
  const filesButton = useFocusOnArrival<HTMLButtonElement>(cat.allTransactions.length > 0, showHowItWorks)
  const chooseButton = useFocusOnArrival<HTMLButtonElement>(cat.allTransactions.length === 0, showHowItWorks)

  // What came of the files added, on the welcome screen and once files are loaded. Once they are,
  // the files menu says what there is to check in each
  const notices = (
    <>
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
    </>
  )

  // No files read yet: the welcome, with no key box. A file that couldn't be read shows under its box
  if (cat.allTransactions.length === 0) {
    return (
      <AppFrame howItWorks={showHowItWorks} onCloseHowItWorks={handleCloseHowItWorks} dragging={dragging}>
        <Welcome onFiles={actions.handleDroppedFiles} onExample={actions.handleTryDemo} offerExample={cat.files.length === 0}
          exampleLoading={demoLoading} dragging={dragging} busy={busy} onHowItWorks={() => setShowHowItWorks(true)}
          chooseRef={chooseButton} onDelete={hasKeptData() ? deleteData : undefined}>
          {notices}
          {cat.parseFailedFiles.length > 0 && (
            <div className="warn-banner">
              <strong>Format detection failed</strong> for:{' '}
              {cat.parseFailedFiles.map((f) => (f.parseError ? `${f.name} (${f.parseError})` : f.name)).join('; ')}.
              {' '}Check that it is a transaction export from your bank.
            </div>
          )}
          <RawTable files={cat.files} onRemove={actions.handleRemove} />
        </Welcome>
      </AppFrame>
    )
  }

  const files = summarizeFiles(cat.files)
  const gaps = unloadedCards(cat.files, cat.overrides)
  const status = isDemoMode ? 'example' : keeping.status
  return (
    <AppFrame howItWorks={showHowItWorks} onCloseHowItWorks={handleCloseHowItWorks} dragging={dragging}>
      <TopBar files={files} unloadedCards={gaps.length} status={status} busy={busy} onAdd={actions.handleDroppedFiles}
        filesButton={filesButton} onHowItWorks={() => setShowHowItWorks(true)}
        menu={<NamingContext value={people}>
          <FilesMenu files={files} status={status} busy={busy} gaps={gaps} onRemove={actions.handleRemove}
            onAdd={actions.handleDroppedFiles} onForget={actions.handleForgetVisit} onPutAway={actions.handleDismissDemo}
            kept={sorting.key} onDelete={deleteData} />
        </NamingContext>} />

      {/* Hidden, not gone, while the Sort screen shows: the table and chart stay as they were left */}
      <main className="app-main" hidden={sorting.screen === 'sort'}>
        {sorting.screen === 'results' && notices}

        <ControlsRow
          view={activeLens}
          onView={actions.handleLensChange}
          period={minDate ? { range: typedRange, minDate, maxDate, onChange: setDateRange } : null}
          person={{ people: people.people, unnamed: people.unnamed, person: people.person, onChoose: people.choose }}
          categories={{ categories: spendingCategories, hidden: hiddenCategories, onChange: setHiddenCategories }}
        />

        {/* Where it's at: a run of Claude's, or what's left to sort */}
        {sorting.running ? <Progress {...sorting.running} />
          : sorting.unsorted.count > 0 && <SortLine {...sorting.unsorted} onSort={sorting.open} />}

        <MoneyTotals cameIn={totals.cameIn} wentOut={totals.wentOut} />

        {/* The tax view with no answers yet: what Claude would do for it, in the chart's place */}
        {activeLens === 'tax-us' && !tax.taxResults ? (
          <LazyPart><AiSetupCard {...sorting.taxCard} /></LazyPart>
        ) : sankeyIsEmpty ? (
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
          // On a phone, a list first, with the chart a tap away; a tap on the list does what a click on the chart does
          sankeyData && (
            <ErrorBoundary>
              <ResultsView data={sankeyData} view={activeLens} {...chartClicks}
                chart={<SankeyChart data={sankeyData} {...chartClicks} budgetOverlay={people.person === null ? budget.budgetOverlayMap : undefined} />} />
            </ErrorBoundary>
          )
        )}

        {activeLens === 'tax-us' && taxResults && (
          <LazyPart>
            <TaxPanel rows={filteredTransactions} taxResults={taxResults} taxOverrides={tax.taxOverrides} onOverride={tax.handleTaxOverride}
              deductible={sankeyData?.totalDeductible ?? 0} nonDeductible={sankeyData?.totalNonDeductible ?? 0} />
          </LazyPart>
        )}

        <ResultTabs ref={listRef} active={tab} onChange={setTab} tabs={[
          { id: 'transactions', label: 'Transactions', panel: <TransactionsTab cat={cat} filters={tableFilters} total={filteredTransactions.length} /> },
          // Whichever view the chart shows: bills and the budget are by spending category
          { id: 'bills', label: 'Bills and subscriptions', short: 'Bills', panel: <ErrorBoundary><RecurringPanel merchants={recurringMerchants} onSort={sorting.open} /></ErrorBoundary> },
          {
            id: 'budget',
            label: 'Budget',
            panel: <LazyPart><BudgetTab insights={anomalies} budget={budget} categorized={cat.hasCategorized} onePerson={people.person !== null}
              spendingView={activeLens === 'spending'} example={isDemoMode || demoLoading} /></LazyPart>,
          },
        ]} />
      </main>
      {sorting.screen === 'sort' && (
        <main className="app-main">
          {notices}
          <LazyPart loading={<div className="loading-state"><span className="loading-spinner" />Opening…</div>}>
            <SortScreen rows={filteredTransactions} overrides={cat.overrides} kept={cat.correctionsKept} onPick={sorting.pick}
              onDone={sorting.close} ai={sorting.sortCard && <LazyPart><AiSetupCard {...sorting.sortCard} /></LazyPart>} />
          </LazyPart>
        </main>
      )}
    </AppFrame>
  )
}
