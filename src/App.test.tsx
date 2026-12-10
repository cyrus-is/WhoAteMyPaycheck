/**
 * Component test for offline-first categorization + partial Sankey rendering
 * (docs/classification-improvement-fable.md §2.C, docs/product-review-fable.md §5 PR-2).
 */
import { describe, it, expect, vi, beforeAll, beforeEach, afterAll, afterEach, onTestFinished } from 'vitest'
import { act, render, screen, fireEvent, waitFor, configure, within } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'
import { readFileSync } from 'fs'
import { resolve } from 'path'
import { decodeCsv, parseCsvText } from './lib/readCsv'
import { App } from './App'
import { detectFormat, parseTransactions } from './lib/parser'
import { detectTransfers } from './lib/transfers'
import { classifyByMerchant } from './lib/merchantLookup'
import { classifyByDictionary, loadMerchantDict } from './lib/merchantDict'
import { getStoredApiKey, storeApiKey } from './lib/apiKey'
import { loadBudget, saveBudget } from './lib/budgetStorage'
import { getCached, setCached } from './lib/categorizationCache'
import { DEMO_ANSWERS_PATH, DEMO_SAMPLE_PATH } from './lib/demoData'
import { unsortedSummary } from './lib/unsorted'
import { classifyOffline } from './lib/classifyOffline'
import { formatMoney } from './lib/money'
import { flowTotals } from './lib/spending'
import { StrictMode } from 'react'
import type { VisitOnLoad } from './lib/savedVisit'
import 'fake-indexeddb/auto'
import { savedVisits } from './lib/savedVisit'
import { TAX_AREAS } from './lib/lenses/types'
import { reloadPage } from './lib/deleteData'

// Delete my data reloads the page, which jsdom can't: what's deleted is what's checked
vi.mock('./lib/deleteData', async (importOriginal) => ({ ...(await importOriginal<typeof import('./lib/deleteData')>()), reloadPage: vi.fn() }))

// These tests render the whole app (the demo dataset, the Sankey), which can take seconds on a
// busy machine: the 1 s default wait made them fail on timing alone.
configure({ asyncUtilTimeout: 10_000 })
vi.setConfig({ testTimeout: 30_000 })

/** The example's answers, fetched with its file */
const demoAnswers = readFileSync(resolve(__dirname, '../public/samples/sfbay-mid-career-tech-couple/answers.json'), 'utf8')

// Node's experimental webstorage shadows jsdom's localStorage with a non-functional stub
// (no --localstorage-file), so install a working in-memory Storage for these tests —
// same pattern as ApiKeyEntry.test.tsx.
function createMemoryStorage(): Storage {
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

function loadSampleFile(filename: string): File {
  const content = readFileSync(resolve(__dirname, '../sample-data', filename), 'utf8')
  return new File([content], filename, { type: 'text/csv' })
}

/** Mirrors useCategorization's handleFiles offline pipeline (transfers, then the shipped
 *  dictionary, then the merchant regex table — docs/classification-improvement-fable.md
 *  §4 PR-7) to compute an independent expected on-device coverage percentage for the
 *  fixture, without touching the DOM. bofa-credit-card.csv carries no bank Category
 *  column, so that layer is intentionally omitted here. */
async function expectedOfflineCoveragePercent(filename: string): Promise<number> {
  await loadMerchantDict()
  const { headers, rows } = parseCsvText(decodeCsv(new Uint8Array(readFileSync(resolve(__dirname, '../sample-data', filename)))))
  const mapping = detectFormat(headers, rows)
  const { transactions } = parseTransactions(filename, rows, mapping)

  const transferIds = detectTransfers(transactions)
  const nonTransfer = transactions.filter((tx) => !transferIds.has(tx.id))
  const categorized = nonTransfer.filter(
    (tx) => classifyByDictionary(tx.description) !== null || classifyByMerchant(tx.description, tx.type) !== null,
  )

  return Math.round((categorized.length / nonTransfer.length) * 100)
}

/** What the Not sorted yet line should say of a sample file, reckoned by the lib from the same rows */
async function expectedSortLine(filename: string): Promise<string> {
  await loadMerchantDict()
  const { headers, rows } = parseCsvText(decodeCsv(new Uint8Array(readFileSync(resolve(__dirname, '../sample-data', filename)))))
  const { transactions } = parseTransactions(filename, rows, detectFormat(headers, rows))
  const [file] = classifyOffline([{ id: 'f', name: filename, rawHeaders: headers, transactions }])
  const { amount, count, sortedPercent } = unsortedSummary(file.transactions, {})
  return `Not sorted yet: ${formatMoney(amount, { cents: false })} in ${count} purchases. ${sortedPercent}% of your spending is sorted.`
}

/** The Not sorted yet line's text */
const sortLine = () => screen.getByText(/^Not sorted yet:/).closest('p')

/** Came in, Went out and Left over of a sample file, as the lib counts them from the same rows */
async function expectedTotals(filename: string): Promise<string[]> {
  await loadMerchantDict()
  const { headers, rows } = parseCsvText(decodeCsv(new Uint8Array(readFileSync(resolve(__dirname, '../sample-data', filename)))))
  const { transactions } = parseTransactions(filename, rows, detectFormat(headers, rows))
  const [file] = classifyOffline([{ id: 'f', name: filename, rawHeaders: headers, transactions }])
  const { cameIn, wentOut } = flowTotals(file.transactions, {})
  return [cameIn, wentOut, cameIn - wentOut].map((amount) => formatMoney(amount, { cents: false }))
}

/** Came in, Went out and Left over, as the page shows them */
const moneyTotals = () => [...document.querySelectorAll('.money-totals .money-totals__value')].map((v) => v.textContent)
/** A view, from the row of controls */
const showView = (name: 'Where it went' | 'Needs and wants' | 'Tax deductions') =>
  fireEvent.click(within(screen.getByRole('group', { name: 'View' })).getByRole('button', { name }))
/** The period button, named for the days in view */
const periodButton = () => screen.getByRole('button', { name: /^Period: / })
/** A quick pick of the period picker, which it opens to */
function pickPeriod(name: 'All time' | 'Last year' | 'Last 3 months' | 'Last month') {
  fireEvent.click(periodButton())
  fireEvent.click(screen.getByRole('button', { name }))
}
/** Opens a tab under the chart */
const openTab = (name: 'Transactions' | 'Bills and subscriptions' | 'Budget') => fireEvent.click(screen.getByRole('tab', { name }))
/** The Categories popover in the row of controls, opened */
const openCategories = () => fireEvent.click(screen.getByRole('button', { name: /^Categories/ }))

async function dropFile(container: HTMLElement, file: File) {
  const input = container.querySelector('input[type="file"]') as HTMLInputElement
  Object.defineProperty(input, 'files', { value: [file], configurable: true })
  fireEvent.change(input)
}

/** The welcome's box, before any file is read */
const welcomeBox = () => document.querySelector('.welcome__box') as HTMLElement
/** The top bar's files button once files are read, "2 files, 300 transactions", which opens the files menu */
const filesName = (files: number) => new RegExp(`^${files} files?, \\d+ transactions?`)
const filesButton = (files: number) => screen.getByRole('button', { name: filesName(files) })
const findFilesButton = (files: number) => screen.findByRole('button', { name: filesName(files) })
const anyFilesButton = () => screen.queryByRole('button', { name: /^\d+ files?, / })
/** The files menu the top bar's files button opens */
const menu = () => document.getElementById(anyFilesButton()!.getAttribute('aria-controls')!)!
const openFilesMenu = () => fireEvent.click(screen.getByRole('button', { name: /^\d+ files?, / }))
/** Names whose a file is in the files menu: Whose, Someone else…, the name typed and Enter. The menu closes after */
function nameInMenu(file: string, name: string) {
  openFilesMenu()
  fireEvent.change(screen.getByRole('combobox', { name: `Whose: ${file}` }), { target: { value: 'someone-else' } })
  const field = screen.getByRole('textbox', { name: `Whose: ${file}` })
  fireEvent.change(field, { target: { value: name } })
  fireEvent.keyDown(field, { key: 'Enter' })
  fireEvent.keyDown(document.body, { key: 'Escape' })
}
/** The transaction table's count of the rows in view */
const rowsInView = () => Number(screen.getByText(/^\d+ transactions$/).textContent!.split(' ')[0])
/** How it works at the top of the page: the welcome has it in its privacy line too */
const howItWorks = () => within(screen.getByRole('banner')).getByRole('button', { name: 'How it works' })

describe('App — offline-first categorization', () => {
  let fetchSpy: ReturnType<typeof vi.fn>

  beforeEach(() => {
    vi.stubGlobal('localStorage', createMemoryStorage())
    vi.stubGlobal('sessionStorage', createMemoryStorage())
    fetchSpy = vi.fn(() => Promise.reject(new Error('unexpected network request in test')))
    vi.stubGlobal('fetch', fetchSpy)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('categorizes ≥80% of transactions on-device with no API key, renders a Sankey, and makes zero network requests', async () => {
    const expectedPercent = await expectedOfflineCoveragePercent('bofa-credit-card.csv')
    expect(expectedPercent).toBeGreaterThanOrEqual(80)

    const { container } = render(<App />)

    await dropFile(container, loadSampleFile('bofa-credit-card.csv'))

    // Sankey rendered from offline-only categorization (no API key was ever set)
    await waitFor(() => {
      expect(container.querySelector('.sankey-wrap svg')).toBeInTheDocument()
    })

    // TransactionTable (not RawTable) is showing, confirming hasCategorized flipped true
    expect(screen.getByText('Transactions')).toBeInTheDocument()

    // The line says what's left to sort, as the lib reckons it from the same rows
    expect(sortLine()).toHaveTextContent(await expectedSortLine('bofa-credit-card.csv'))

    // Nothing on the page asks Claude, or asks for a key
    expect(screen.queryByRole('button', { name: /with Claude/ })).not.toBeInTheDocument()
    expect(screen.queryByLabelText(/API key/)).not.toBeInTheDocument()

    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it("shows one person's spending once two are named, keeping the budget for everyone", async () => {
    const { container } = render(<App />)
    await dropFile(container, loadSampleFile('amex-gold.csv'))
    await dropFile(container, loadSampleFile('chase-checking.csv'))
    await findFilesButton(2)
    // One person named so far, the card member: nothing to choose between
    expect(screen.queryByRole('combobox', { name: 'Whose spending' })).not.toBeInTheDocument()

    // Named in the files menu: the old panel of names is gone
    nameInMenu('chase-checking.csv', 'John Doe')
    expect(screen.queryByText('Whose accounts are these?')).not.toBeInTheDocument()
    const whose = screen.getByRole('combobox', { name: 'Whose spending' })
    openTab('Budget')
    expect(await screen.findByRole('button', { name: /generate budget/i })).toBeInTheDocument()
    const recurring = () => container.querySelector('.recurring-panel')?.textContent ?? ''
    expect(recurring()).toMatch(/notion/i)
    fireEvent.click(screen.getByRole('button', { name: 'Generate Budget' }))
    fireEvent.click(await screen.findByRole('button', { name: 'vs Actual' }))
    const overlay = () => screen.queryByRole('checkbox', { name: 'Show budget limits on chart' })
    expect(overlay()).toBeInTheDocument()

    const everyone = rowsInView()
    fireEvent.change(whose, { target: { value: 'person:John Doe' } })
    const johns = rowsInView()
    expect(johns).toBeGreaterThan(0)
    expect(johns).toBeLessThan(everyone)
    expect(screen.getByText(/The budget covers everyone's spending/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /generate budget/i })).not.toBeInTheDocument()
    expect(overlay()).not.toBeInTheDocument()
    // The card's subscriptions are Jane's; the checking account's rent is John's
    expect(recurring()).not.toMatch(/notion/i)
    expect(recurring()).toMatch(/rent payment/i)

    // Insights measure John's months against John's own average, not the household's
    pickPeriod('Last 3 months')
    const insights = container.querySelector('.anomaly-insights')!.textContent
    expect(insights).toMatch(/Groceries/)
    expect(insights).not.toMatch(/Travel/)
    const johnsLately = rowsInView()
    expect(johnsLately).toBeLessThan(johns)

    fireEvent.change(whose, { target: { value: 'everyone' } })
    expect(rowsInView()).toBeGreaterThan(johnsLately)
    expect(screen.getByRole('button', { name: /generate budget/i })).toBeInTheDocument()
    // The budget is as the user left it
    expect(screen.getByRole('button', { name: 'vs Actual' }).className).toContain('budget-view-tab--active')
  })

  it('keeps an All time date range following the data as a second file is added', async () => {
    const { container } = render(<App />)

    await dropFile(container, loadSampleFile('amex-gold.csv'))
    await waitFor(() => expect(periodButton()).toHaveAccessibleName('Period: Jan 4 to Dec 27, 2024'))

    // The checking file starts earlier and ends later: an All time view grows to show all of it
    await dropFile(container, loadSampleFile('chase-checking.csv'))
    await waitFor(() => expect(periodButton()).toHaveAccessibleName('Period: Jan 1 to Dec 31, 2024'))
    fireEvent.click(periodButton())
    expect(screen.getByLabelText('From')).toHaveValue('2024-01-01')
    expect(screen.getByLabelText('To')).toHaveValue('2024-12-31')
  })

  it('shows each quick pick and days typed in From and To, in the chart, the table and the totals', async () => {
    const { container } = render(<App />)
    await dropFile(container, loadSampleFile('chase-checking.csv'))
    await waitFor(() => expect(periodButton()).toHaveAccessibleName('Period: Jan 1 to Dec 31, 2024'))
    const all = rowsInView()
    const allTotals = moneyTotals()

    pickPeriod('Last month')
    expect(periodButton()).toHaveAccessibleName('Period: Dec 1 to Dec 31, 2024')
    // Closed, the focus back on its button
    expect(screen.queryByRole('button', { name: 'Last month' })).not.toBeInTheDocument()
    expect(periodButton()).toHaveFocus()
    const december = rowsInView()
    expect(december).toBeLessThan(all)
    expect(moneyTotals()).not.toEqual(allTotals)

    pickPeriod('Last 3 months')
    expect(periodButton()).toHaveAccessibleName('Period: Oct 1 to Dec 31, 2024')
    expect(rowsInView()).toBeGreaterThan(december)

    // A year of data: Last year is all of it, which All time names
    pickPeriod('Last year')
    expect(periodButton()).toHaveAccessibleName('Period: Jan 1 to Dec 31, 2024')
    fireEvent.click(periodButton())
    expect(screen.getByRole('button', { name: 'All time' })).toHaveAttribute('aria-pressed', 'true')

    fireEvent.change(screen.getByLabelText('From'), { target: { value: '2024-12-01' } })
    expect(rowsInView()).toBe(december)
    expect(periodButton()).toHaveAccessibleName('Period: Dec 1 to Dec 31, 2024')
    expect(screen.getByRole('button', { name: 'Last month' })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.change(screen.getByLabelText('To'), { target: { value: '2024-12-15' } })
    expect(rowsInView()).toBeLessThan(december)
    expect(screen.queryAllByRole('button', { pressed: true }).filter((b) => b.closest('.period-picker'))).toEqual([])

    // Still open, as it is for typing days
    fireEvent.click(screen.getByRole('button', { name: 'All time' }))
    expect(rowsInView()).toBe(all)
    expect(moneyTotals()).toEqual(allTotals)
  })

  it('names the days the chart shows with an end of the period cleared, and with days typed backwards', async () => {
    const { container } = render(<App />)
    await dropFile(container, loadSampleFile('chase-checking.csv'))
    await waitFor(() => expect(periodButton()).toHaveAccessibleName('Period: Jan 1 to Dec 31, 2024'))
    const all = rowsInView()
    const allTotals = moneyTotals()
    pickPeriod('Last month')
    const december = rowsInView()
    const decemberTotals = moneyTotals()

    // Either end cleared shows every row, so the button names all of the data's days
    for (const [cleared, kept] of [['To', 'From'], ['From', 'To']] as const) {
      pickPeriod('Last month')
      fireEvent.click(periodButton())
      fireEvent.change(screen.getByLabelText(cleared), { target: { value: '' } })
      expect(screen.getByLabelText(kept)).not.toHaveValue('')
      expect(rowsInView()).toBe(all)
      expect(moneyTotals()).toEqual(allTotals)
      expect(periodButton()).toHaveAccessibleName('Period: Jan 1 to Dec 31, 2024')
      expect(screen.getByRole('button', { name: 'All time' })).toHaveAttribute('aria-pressed', 'true')
      fireEvent.click(periodButton())
    }

    // From typed after To: the days between, named first to last
    pickPeriod('Last month')
    fireEvent.click(periodButton())
    fireEvent.change(screen.getByLabelText('From'), { target: { value: '2025-01-01' } })
    fireEvent.change(screen.getByLabelText('To'), { target: { value: '2024-12-01' } })
    fireEvent.change(screen.getByLabelText('From'), { target: { value: '2024-12-31' } })
    expect(rowsInView()).toBe(december)
    expect(moneyTotals()).toEqual(decemberTotals)
    expect(periodButton()).toHaveAccessibleName('Period: Dec 1 to Dec 31, 2024')
    expect(screen.getByRole('button', { name: 'Last month' })).toHaveAttribute('aria-pressed', 'true')
    // And the fields as typed, not traded while one is
    expect(screen.getByLabelText('From')).toHaveValue('2024-12-31')
    expect(screen.getByLabelText('To')).toHaveValue('2024-12-01')
  })

  describe('east of UTC', () => {
    beforeAll(() => {
      vi.stubEnv('TZ', 'Asia/Tokyo')
    })
    afterAll(() => {
      vi.unstubAllEnvs()
    })

    it("shows the file's first and last days, and All time keeps every row", async () => {
      expect(new Date(2024, 0, 1).getTimezoneOffset()).toBe(-540)
      const { container } = render(<App />)

      await dropFile(container, loadSampleFile('amex-gold.csv'))
      await waitFor(() => expect(periodButton()).toHaveAccessibleName('Period: Jan 4 to Dec 27, 2024'))
      fireEvent.click(periodButton())
      expect(screen.getByRole('button', { name: 'All time' })).toHaveAttribute('aria-pressed', 'true')
      // Every row in view: the rows on the last day too
      const loaded = Number(filesButton(1).textContent!.match(/, (\d+) transactions/)![1])
      expect(rowsInView()).toBe(loaded)
    })
  })

  it('still renders a Sankey via the Uncategorized sink when a CSV has zero offline merchant hits', async () => {
    const rows = [
      { date: '01/05/2024', description: 'ZZQX UNKNOWN MERCHANT 991', amount: '42.10' },
      { date: '01/12/2024', description: 'PLRVX MERCHANT ID 4471', amount: '18.75' },
      { date: '01/20/2024', description: 'QWKJH RANDOM VENDOR 205', amount: '63.40' },
    ]
    // Self-validating: confirm the fixture genuinely produces zero offline hits, so this test
    // actually exercises the zero-offline-hit path rather than silently passing on a fluke.
    for (const row of rows) {
      expect(classifyByMerchant(row.description, 'debit')).toBeNull()
    }

    const csv = ['Date,Description,Amount', ...rows.map((r) => `${r.date},${r.description},${r.amount}`)].join('\n')
    const file = new File([csv], 'synthetic-unknown.csv', { type: 'text/csv' })

    const { container } = render(<App />)
    await dropFile(container, file)

    await waitFor(() => {
      expect(container.querySelector('.sankey-wrap svg')).toBeInTheDocument()
    })

    // TransactionTable (not RawTable) renders even though hasCategorized is false
    expect(within(screen.getByRole('tabpanel', { name: 'Transactions' })).getByRole('table')).toBeInTheDocument()

    // 0% offline coverage — every transaction routes through the Uncategorized sink
    expect(sortLine()).toHaveTextContent('Not sorted yet: $124 in 3 purchases. 0% of your spending is sorted.')

    // Bills aren't looked for until a row is sorted: the tab says so, not that none were found
    openTab('Bills and subscriptions')
    const bills = screen.getByRole('tabpanel', { name: 'Bills and subscriptions' })
    expect(bills).toHaveTextContent('Bills and subscriptions show here once your rows are sorted.')
    expect(bills).not.toHaveTextContent(/No bills or subscriptions found/)
    fireEvent.click(within(bills).getByRole('button', { name: 'Sort them' }))
    expect(await screen.findByRole('heading', { name: "Sort what's left" })).toBeInTheDocument()

    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it('leaves rows of $0.00 out of what is not sorted yet: no line, no button, and no such category', async () => {
    for (const description of ['PLRV KJX 22', 'QWZX HOLD 41', 'QWZX FEE 77']) expect(classifyByMerchant(description, 'debit')).toBeNull()
    const csv = [
      'Date,Description,Category,Amount',
      '03/02/2024,PLRV KJX 22,Restaurants,30.00',
      '03/04/2024,QWZX HOLD 41,,0.00',
      '03/05/2024,QWZX FEE 77,,0.00',
    ].join('\n')
    const { container } = render(<App />)
    await dropFile(container, new File([csv], 'synthetic-holds.csv', { type: 'text/csv' }))
    await waitFor(() => expect(container.querySelector('.sankey-wrap svg')).toBeInTheDocument())

    expect(screen.queryByText(/^Not sorted yet:/)).toBeNull()
    const table = screen.getByRole('tabpanel', { name: 'Transactions' })
    expect(within(table).getAllByRole('row')).toHaveLength(4)
    expect(within(table).queryByRole('button', { name: /^Not sorted yet/ })).toBeNull()
    expect(within(table).queryByRole('option', { name: 'Not sorted yet' })).toBeNull()
    // Each still listed, under the app's category, untinted
    for (const store of ['Qwzx Hold 41', 'Qwzx Fee 77']) {
      const row = within(table).getByRole('row', { name: new RegExp(store) })
      expect(row).not.toHaveClass('tx-row--unsorted')
      expect(within(row).getByRole('combobox', { name: /^Category for/ })).toHaveDisplayValue('Other')
    }
  })

  it("lists each category with the chart's total, net of refunds, and still lists one that is hidden", async () => {
    // The bank's own categories classify the rows: no merchant rule knows these names
    for (const description of ['QWZX GADGET HUT 17', 'PLRV KJX 22']) {
      expect(classifyByMerchant(description, 'debit')).toBeNull()
      expect(classifyByMerchant(description, 'credit')).toBeNull()
    }
    const csv = [
      'Date,Description,Category,Debit,Credit',
      '03/02/2024,QWZX GADGET HUT 17,Electronics,120.00,',
      '03/09/2024,QWZX GADGET HUT 17,Electronics,,45.00',
      '03/15/2024,PLRV KJX 22,Restaurants,30.00,',
    ].join('\n')
    const { container } = render(<App />)
    await dropFile(container, new File([csv], 'synthetic-refund.csv', { type: 'text/csv' }))

    await screen.findByRole('button', { name: /^Categories/ })
    openCategories()
    // The $120 purchase less its $45 refund, as the chart draws Shopping
    const shopping = screen.getByRole('checkbox', { name: /^Shopping\s*\$75$/ })
    expect(screen.getByRole('checkbox', { name: /^Dining\s*\$30$/ })).toBeChecked()

    // Hidden from the chart, it is still listed with its total, to be shown again
    fireEvent.click(shopping)
    await waitFor(() => expect(screen.getByRole('checkbox', { name: /^Shopping\s*\$75$/ })).not.toBeChecked())
    expect(screen.getByRole('button', { name: 'Categories 1 hidden' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^List the \d+ transactions? in Shopping$/ })).not.toBeInTheDocument()
    // Taken off the chart only: what went out still counts it
    expect(moneyTotals()).toEqual(['$0', '$105', '−$105'])
    // Kept for the next visit
    expect(JSON.parse(localStorage.getItem('whoatemypaycheck:hidden-categories')!)).toEqual(['Shopping'])

    fireEvent.click(screen.getByRole('checkbox', { name: /^Shopping\s*\$75$/ }))
    expect(await screen.findByRole('button', { name: /^List the \d+ transactions? in Shopping$/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Categories' })).toBeInTheDocument()
  })

  it('gives the same totals in Essentials as in Spending: a refund nets against its group, not as income', async () => {
    const csv = [
      'Date,Description,Category,Debit,Credit',
      '03/02/2024,QWZX GADGET HUT 17,Electronics,120.00,',
      '03/09/2024,QWZX GADGET HUT 17,Electronics,,45.00',
      '03/15/2024,PLRV KJX 22,Restaurants,30.00,',
    ].join('\n')
    const { container } = render(<App />)
    await dropFile(container, new File([csv], 'synthetic-refund.csv', { type: 'text/csv' }))
    await waitFor(() => expect(moneyTotals()).toHaveLength(3))
    // Nothing came in: what's left over is below zero, and says so
    expect(moneyTotals()).toEqual(['$0', '$105', '−$105'])
    expect(screen.getByText('Spent more than came in')).toBeInTheDocument()
    // The middle node is what went out, and the difference is drawn beside it
    expect(container.querySelector('.sankey-wrap svg')?.textContent).toMatch(/Went out \$105.*More than came in \$105/)

    showView('Needs and wants')
    expect(await screen.findByRole('button', { name: 'List the 2 transactions in Discretionary' })).toBeInTheDocument()
    expect(moneyTotals()).toEqual(['$0', '$105', '−$105'])
    // And in Tax deductions, before it has answers
    showView('Tax deductions')
    expect(await screen.findByRole('heading', { name: 'Find tax deductions with AI' })).toBeInTheDocument()
    expect(moneyTotals()).toEqual(['$0', '$105', '−$105'])
  })

  it('still lists a hidden category whose refunds bring it to $0, so it can be shown again', async () => {
    localStorage.setItem('whoatemypaycheck:hidden-categories', JSON.stringify(['Shopping']))
    const csv = [
      'Date,Description,Category,Debit,Credit',
      '03/02/2024,QWZX GADGET HUT 17,Electronics,120.00,',
      '03/09/2024,QWZX GADGET HUT 17,Electronics,,120.00',
      '03/15/2024,PLRV KJX 22,Restaurants,30.00,',
    ].join('\n')
    const { container } = render(<App />)
    await dropFile(container, new File([csv], 'synthetic-refund.csv', { type: 'text/csv' }))

    await screen.findByRole('button', { name: /^Categories/ })
    openCategories()
    expect(screen.getByRole('checkbox', { name: /^Shopping\s*\$0$/ })).not.toBeChecked()
    expect(screen.getByRole('button', { name: 'Categories 1 hidden' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Show all' }))
    // Shown again, its refunds cancel it: not drawn, so not listed
    await waitFor(() => expect(screen.queryByRole('checkbox', { name: /^Shopping/ })).toBeNull())
    expect(screen.getByRole('checkbox', { name: /^Dining\s*\$30$/ })).toBeChecked()
  })

  it("says why a file couldn't be read", async () => {
    const file = new File(['Date,Description,Notes\n01/02/2024,CORNER GROCER,weekly\n'], 'notes.csv', { type: 'text/csv' })
    const { container } = render(<App />)
    await dropFile(container, file)
    expect(await screen.findByText(/notes\.csv \(no amount column/)).toBeInTheDocument()
  })

  it('names a dropped file that is not a CSV file, loads the CSV beside it, and clears the message on the next load', async () => {
    render(<App />)
    const pdf = new File(['%PDF-1.7'], 'statement.pdf', { type: 'application/pdf' })
    const notCsv = /statement\.pdf isn't a CSV file\. On your bank's website, look for Download or Export and choose CSV\./

    // Every file rejected: the message is all that shows, on the welcome
    fireEvent.drop(welcomeBox(), { dataTransfer: { files: [pdf] } })
    expect(screen.getByText(notCsv)).toBeInTheDocument()
    expect(anyFilesButton()).not.toBeInTheDocument()

    fireEvent.drop(welcomeBox(), { dataTransfer: { files: [loadSampleFile('bofa-credit-card.csv'), pdf] } })
    expect(await findFilesButton(1)).toBeInTheDocument()
    expect(screen.getByText(notCsv)).toBeInTheDocument()

    fireEvent.drop(screen.getByRole('main'), { dataTransfer: { files: [loadSampleFile('chase-checking.csv')] } })
    expect(await findFilesButton(2)).toBeInTheDocument()
    expect(screen.queryByText(notCsv)).not.toBeInTheDocument()
  })

  describe('files dropped anywhere on the page', () => {
    /** As a browser gives them: their type while dragged, and the files themselves only on the drop */
    const files = (list: File[]) => ({ dataTransfer: { types: ['Files'], files: list } })

    it('loads a CSV dropped outside the drop box, over the page shown while files are dragged, and names a PDF', async () => {
      render(<App />)
      const box = welcomeBox()
      expect(screen.queryByText('Drop to add these files')).not.toBeInTheDocument()

      fireEvent.dragEnter(document.body, files([]))
      // Over the page for sighted users only: the box's Choose files button stays the way to add files
      expect(screen.getByText('Drop to add these files').closest('[aria-hidden="true"]')).not.toBeNull()
      expect(box).toHaveClass('welcome__box--dragging')
      // false: the default prevented, so the browser doesn't open the file in place of the app
      expect(fireEvent.dragOver(document.body, files([]))).toBe(false)
      expect(fireEvent.drop(document.body, files([loadSampleFile('bofa-credit-card.csv')]))).toBe(false)
      expect(screen.queryByText('Drop to add these files')).not.toBeInTheDocument()
      expect(box).not.toHaveClass('welcome__box--dragging')
      expect(await findFilesButton(1)).toBeInTheDocument()

      // Once files are loaded, with no box to drop them on, the page shows it takes them all the same
      fireEvent.dragEnter(document.body, files([]))
      expect(screen.getByText('Drop to add these files')).toBeInTheDocument()
      fireEvent.dragLeave(document.body, files([]))
      expect(screen.queryByText('Drop to add these files')).not.toBeInTheDocument()

      fireEvent.drop(document.body, files([new File(['%PDF-1.7'], 'statement.pdf', { type: 'application/pdf' })]))
      expect(screen.getByText(/^statement\.pdf isn't a CSV file\./)).toBeInTheDocument()
    })

    it('ignores files dropped while others are read, saying so, and still keeps them from the browser', async () => {
      render(<App />)
      fireEvent.drop(document.body, files([loadSampleFile('bofa-credit-card.csv')]))
      expect(screen.getByText('Reading files…')).toBeInTheDocument()

      fireEvent.dragEnter(document.body, files([]))
      expect(screen.queryByText('Drop to add these files')).not.toBeInTheDocument()
      expect(fireEvent.drop(document.body, files([loadSampleFile('chase-checking.csv')]))).toBe(false)
      expect(screen.getByText("Still working on your files. Drop these again when it's done.")).toBeInTheDocument()

      expect(await findFilesButton(1)).toBeInTheDocument()
      // Long enough for the second file to have loaded, had it been taken
      await act(() => new Promise((done) => setTimeout(done, 200)))
      expect(filesButton(1)).toBeInTheDocument()
    })

    it('closes How it works on a drop, so the files show loaded', async () => {
      render(<App />)
      fireEvent.click(howItWorks())
      expect(screen.getByRole('dialog', { name: 'How WhoAteMyPaycheck works' })).toBeInTheDocument()

      fireEvent.dragEnter(document.body, files([]))
      fireEvent.drop(document.body, files([loadSampleFile('bofa-credit-card.csv')]))
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      expect(await findFilesButton(1)).toBeInTheDocument()
    })

    it("closes How it works on a drop while files are read, so the note that they weren't taken shows", async () => {
      render(<App />)
      fireEvent.drop(document.body, files([loadSampleFile('bofa-credit-card.csv')]))
      fireEvent.click(howItWorks())
      fireEvent.drop(document.body, files([loadSampleFile('chase-checking.csv')]))
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      expect(screen.getByText("Still working on your files. Drop these again when it's done.")).toBeInTheDocument()
      expect(await findFilesButton(1)).toBeInTheDocument()
    })

    it("leaves the logo dragged over the page to the browser, rather than naming favicon.svg", () => {
      render(<App />)
      const logo = document.querySelector('.welcome__logo') as HTMLImageElement
      // Chrome says a drag of an image on the page carries files
      fireEvent.dragStart(logo)
      expect(fireEvent.dragEnter(document.body, files([]))).toBe(true)
      expect(screen.queryByText('Drop to add these files')).not.toBeInTheDocument()
      fireEvent.drop(document.body, files([new File(['<svg/>'], 'favicon.svg', { type: 'image/svg+xml' })]))
      expect(screen.queryByText(/favicon\.svg/)).not.toBeInTheDocument()
    })

    it('leaves text dragged into the transaction search to the browser', async () => {
      const { container } = render(<App />)
      await dropFile(container, loadSampleFile('bofa-credit-card.csv'))
      const search = await screen.findByRole('searchbox')
      const text = { dataTransfer: { types: ['text/plain'], files: [] } }
      expect(fireEvent.dragEnter(search, text)).toBe(true)
      expect(fireEvent.dragOver(search, text)).toBe(true)
      expect(screen.queryByText('Drop to add these files')).not.toBeInTheDocument()
      expect(fireEvent.drop(search, text)).toBe(true)
    })
  })

  it('opens the Sort screen from the line and from the chart, where a pick sorts a store, and Done goes back', async () => {
    const { container } = render(<App />)
    await dropFile(container, loadSampleFile('bofa-credit-card.csv'))
    const sortThem = await screen.findByRole('button', { name: 'Sort them' })
    const before = Number(sortLine()!.textContent!.match(/in (\d+) purchases/)![1])
    // The chart's node has the line's purchases, and opens the same screen
    expect(screen.getByRole('button', { name: `Sort the ${before} transactions not sorted yet` })).toBeInTheDocument()

    sortThem.focus()
    fireEvent.click(sortThem)
    expect(await screen.findByRole('heading', { name: "Sort what's left" })).toHaveFocus()
    // The results are hidden, not gone, while it shows
    expect(container.querySelector('.sankey-wrap svg')).not.toBeVisible()
    // With no key, the card says what Claude would do and what it costs, and has no way to run it
    expect(await screen.findByRole('heading', { name: 'Optional: let AI sort these for you' })).toBeInTheDocument()
    expect(screen.getByText(/Claude, an AI from Anthropic/)).toHaveTextContent(/sorting these costs (under 1¢|about \d+¢)\.$/)
    expect(screen.queryByRole('button', { name: /^Sort the \d+ with Claude$/ })).not.toBeInTheDocument()

    const [first] = screen.getAllByRole('combobox', { name: /^Category for / })
    fireEvent.change(first, { target: { value: 'Shopping' } })
    fireEvent.click(screen.getByRole('button', { name: 'Done for now' }))
    expect(screen.getByRole('button', { name: 'Sort them' })).toHaveFocus()
    const after = Number(sortLine()!.textContent!.match(/in (\d+) purchases?/)![1])
    expect(after).toBeLessThan(before)

    fireEvent.click(screen.getByRole('button', { name: `Sort the ${after} ${after === 1 ? 'transaction' : 'transactions'} not sorted yet` }))
    expect(await screen.findByRole('heading', { name: "Sort what's left" })).toBeInTheDocument()
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it('asks Claude only from the Sort screen, once a key is given there, and only when asked', async () => {
    const { container } = render(<App />)
    await dropFile(container, loadSampleFile('bofa-credit-card.csv'))
    fireEvent.click(await screen.findByRole('button', { name: 'Sort them' }))
    fireEvent.click(await screen.findByRole('button', { name: 'I have a key' }))
    fireEvent.change(screen.getByLabelText(/Anthropic API key/), { target: { value: 'sk-ant-test-key' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save key' }))
    expect(sessionStorage.getItem('claude_api_key')).toBe('sk-ant-test-key')
    expect(screen.getByRole('button', { name: /^Sort the \d+ with Claude$/ })).toBeInTheDocument()
    // Saving the key sent nothing: the run is the user's to start
    expect(fetchSpy).not.toHaveBeenCalled()

    // Forgetting it forgets the key, and nothing else
    fireEvent.click(screen.getByRole('button', { name: 'Forget my key' }))
    expect(sessionStorage.getItem('claude_api_key')).toBeNull()
    expect(screen.getByRole('button', { name: 'I have a key' })).toBeInTheDocument()
    expect(screen.getAllByRole('combobox', { name: /^Category for / }).length).toBeGreaterThan(0)
  })

  it("doesn't draw the chart again when something else on the page changes", async () => {
    const { container } = render(<App />)
    await dropFile(container, loadSampleFile('bofa-credit-card.csv'))
    const node = await screen.findByRole('button', { name: /^Sort the \d+ transactions? not sorted yet$/ })
    const housing = container.querySelector('.sankey-wrap svg text')
    // A search narrows the table, and nothing in the chart
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'DELTA' } })
    expect(screen.getByRole('button', { name: node.getAttribute('aria-label')! })).toBe(node)
    expect(container.querySelector('.sankey-wrap svg text')).toBe(housing)
  })

  it('puts the focus on the view shown after Done for now, once everything is sorted', async () => {
    const { container } = render(<App />)
    await dropFile(container, loadSampleFile('bofa-credit-card.csv'))
    const sortThem = await screen.findByRole('button', { name: 'Sort them' })
    sortThem.focus()
    fireEvent.click(sortThem)
    await screen.findByRole('heading', { name: "Sort what's left" })
    for (const pick of screen.getAllByRole('combobox', { name: /^Category for / })) fireEvent.change(pick, { target: { value: 'Health' } })
    fireEvent.click(screen.getByRole('button', { name: 'Done for now' }))
    expect(screen.queryByRole('button', { name: 'Sort them' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Where it went' })).toHaveFocus()
  })

  it("offers no second run of Claude's while one is going, on either card", async () => {
    storeApiKey('sk-ant-test-key', false)
    // Claude's replies wait until the run is cancelled
    fetchSpy.mockImplementation((_url: unknown, init?: RequestInit) => new Promise((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')))
    }))
    const anthropicCalls = () => fetchSpy.mock.calls.filter(([url]) => String(url).includes('api.anthropic.com')).length
    const { container } = render(<App />)
    await dropFile(container, loadSampleFile('bofa-credit-card.csv'))

    // Sorting runs: the tax view's card says Claude is busy, and starts nothing on showing
    fireEvent.click(await screen.findByRole('button', { name: 'Sort them' }))
    fireEvent.click(await screen.findByRole('button', { name: /^Sort the \d+ with Claude$/ }))
    expect(await screen.findByText(/^Sorting… 0\/\d+$/)).toBeInTheDocument()
    await waitFor(() => expect(anthropicCalls()).toBeGreaterThan(0))
    const sorting = anthropicCalls()
    fireEvent.click(screen.getByRole('button', { name: 'Done for now' }))
    showView('Tax deductions')
    expect(await screen.findByText("Claude is busy sorting your transactions. You can start this once it's done.")).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Look for deductions with Claude' })).not.toBeInTheDocument()
    expect(anthropicCalls()).toBe(sorting)

    // Cancelled, the tax view can run, and while it does, the Sort screen's card says Claude is busy
    fireEvent.click(screen.getByRole('button', { name: 'Cancel categorization' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Look for deductions with Claude' }))
    expect(await screen.findByText(/^Looking for deductions… 0\/\d+$/)).toBeInTheDocument()
    // On the Spending view, its progress stands in for the Sort them line: the chart's node opens the screen
    showView('Where it went')
    expect(await screen.findByText(/^Looking for deductions… 0\/\d+$/)).toBeInTheDocument()
    fireEvent.click(await screen.findByRole('button', { name: /^Sort the \d+ transactions? not sorted yet$/ }))
    expect(await screen.findByText("Claude is busy finding tax deductions. You can start this once it's done.")).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Sort the \d+ with Claude$/ })).not.toBeInTheDocument()

    // Cancel stops the tax run too, and sorting can start again
    fireEvent.click(screen.getByRole('button', { name: 'Done for now' }))
    fireEvent.click(screen.getByRole('button', { name: 'Cancel tax categorization' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Sort them' }))
    expect(await screen.findByRole('button', { name: /^Sort the \d+ with Claude$/ })).toBeInTheDocument()
  })

  it('shows the tax view with no key as what Claude would do for it, and asks Claude once a key is given', async () => {
    const { container } = render(<App />)
    await dropFile(container, loadSampleFile('bofa-credit-card.csv'))
    await findFilesButton(1)
    showView('Tax deductions')
    expect(await screen.findByRole('heading', { name: 'Find tax deductions with AI' })).toBeInTheDocument()
    expect(screen.getByText(/Claude, an AI from Anthropic/)).toHaveTextContent(
      /can look through your \d+ transactions for the ones that may be tax deductions/,
    )
    expect(screen.getByRole('button', { name: 'Tax deductions' })).toHaveAttribute('aria-pressed', 'true')
    expect(container.querySelector('.sankey-wrap svg')).not.toBeInTheDocument()
    expect(fetchSpy).not.toHaveBeenCalled()

    // Claude turns the key down
    fetchSpy.mockImplementation(() => Promise.resolve(new Response(
      JSON.stringify({ type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } }),
      { status: 401, headers: { 'content-type': 'application/json' } },
    )))
    fireEvent.click(screen.getByRole('button', { name: 'I have a key' }))
    fireEvent.change(screen.getByLabelText(/Anthropic API key/), { target: { value: 'sk-ant-test-key' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save and look for deductions' }))
    await waitFor(() => expect(fetchSpy.mock.calls.some(([url]) => String(url).includes('api.anthropic.com'))).toBe(true))

    // It stays on the tax view and says why, ready to try again
    expect(await screen.findByText(/invalid x-api-key/)).toBeInTheDocument()
    expect(await screen.findByRole('button', { name: 'Look for deductions with Claude' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Tax deductions' })).toHaveAttribute('aria-pressed', 'true')
  })
})

describe('App — the results: totals, controls and tabs', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', createMemoryStorage())
    vi.stubGlobal('sessionStorage', createMemoryStorage())
    vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new Error('unexpected network request in test'))))
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it("shows what came in, went out and is left over as the lib counts them, the same in every view and with a category hidden", async () => {
    const expected = await expectedTotals('chase-checking.csv')
    const { container } = render(<App />)
    await dropFile(container, loadSampleFile('chase-checking.csv'))
    await waitFor(() => expect(moneyTotals()).toEqual(expected))
    // Above the chart
    const totals = container.querySelector('.money-totals')!
    expect(totals.compareDocumentPosition(container.querySelector('.sankey-wrap')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(screen.queryByText('Spent more than came in')).not.toBeInTheDocument()

    showView('Needs and wants')
    expect(await screen.findByRole('button', { name: 'Needs and wants', pressed: true })).toBeInTheDocument()
    expect(moneyTotals()).toEqual(expected)
    showView('Tax deductions')
    expect(await screen.findByRole('heading', { name: 'Find tax deductions with AI' })).toBeInTheDocument()
    expect(moneyTotals()).toEqual(expected)

    showView('Where it went')
    openCategories()
    fireEvent.click(screen.getByRole('checkbox', { name: /^Housing/ }))
    expect(screen.queryByRole('button', { name: /Housing$/ })).not.toBeInTheDocument()
    expect(moneyTotals()).toEqual(expected)
  })

  it('lists the rows of a flow clicked in the Transactions tab, opening it, and never scrolls the page', async () => {
    // jsdom has no scrolling: any scroll asked for is noted
    const scrolled: string[] = []
    for (const method of ['scrollIntoView', 'scrollTo', 'scrollBy']) {
      Object.defineProperty(Element.prototype, method, { configurable: true, value: () => scrolled.push(method) })
    }
    const pageScroll = vi.spyOn(window, 'scrollTo').mockImplementation(() => scrolled.push('window'))
    onTestFinished(() => {
      for (const method of ['scrollIntoView', 'scrollTo', 'scrollBy']) Reflect.deleteProperty(Element.prototype, method)
      pageScroll.mockRestore()
    })
    const { container } = render(<App />)
    await dropFile(container, loadSampleFile('chase-checking.csv'))
    await findFilesButton(1)
    expect(screen.getByRole('tab', { name: 'Transactions' })).toHaveAttribute('aria-selected', 'true')
    openTab('Bills and subscriptions')
    expect(screen.getByRole('tabpanel', { name: 'Bills and subscriptions' })).toHaveTextContent(/Together they come to/)
    expect(screen.queryByRole('searchbox')).not.toBeInTheDocument()

    // A flow, which only the mouse clicks: the one from a source of income into the middle node
    const flow = [...container.querySelectorAll<SVGPathElement>('.sankey-wrap svg path')].find((path) => / → Income\n/.test(path.textContent ?? '') && path.style.cursor === 'pointer')!
    const source = flow.textContent!.match(/^(.+) → Income\n/)![1]
    fireEvent.click(flow)
    expect(screen.getByRole('tab', { name: 'Transactions' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('searchbox')).toBeVisible()
    expect(screen.getByRole('button', { name: `Stop showing only ${source}` })).toBeInTheDocument()

    // The stream into a category opens it, as a click on its node does, and lists its rows
    openTab('Budget')
    const opening = screen.getAllByRole('button', { name: /^Show what's in / })[0]
    const category = opening.getAttribute('aria-label')!.replace("Show what's in ", '')
    fireEvent.click([...container.querySelectorAll<SVGPathElement>('.sankey-wrap svg path')].find((path) => path.textContent?.startsWith(`Income → ${category}\n`))!)
    expect(screen.getByRole('button', { name: `Hide what's in ${category}` })).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByRole('tab', { name: 'Transactions' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('button', { name: `Stop showing only ${category}` })).toBeInTheDocument()

    // A node that lists its rows does the same
    openTab('Budget')
    fireEvent.click(screen.getByRole('button', { name: /^List the \d+ transactions in Income$/ }))
    expect(screen.getByRole('tab', { name: 'Transactions' })).toHaveAttribute('aria-selected', 'true')
    expect(scrolled).toEqual([])
  })

  it("stops listing a part's rows once Expand all is off and the part isn't drawn, and keeps listing a category's", async () => {
    const { container } = render(<App />)
    await dropFile(container, loadSampleFile('chase-checking.csv'))
    await findFilesButton(1)
    const expandAll = screen.getByRole('button', { name: 'Expand all' })
    const stop = () => screen.queryByRole('button', { name: /^Stop showing only / })
    fireEvent.click(expandAll)
    const part = screen.getAllByRole('button', { name: /^List the \d+ transactions? in [^:]+: / })[0]
    const category = part.getAttribute('aria-label')!.match(/ in ([^:]+): /)![1]
    fireEvent.click(part)
    expect(stop()).toBeInTheDocument()
    fireEvent.click(expandAll)
    expect(stop()).toBeNull()

    fireEvent.click(expandAll)
    fireEvent.click(screen.getByRole('button', { name: new RegExp(`^List the \\d+ transactions? in ${category}$`) }))
    fireEvent.click(expandAll)
    expect(screen.getByRole('button', { name: `Stop showing only ${category}` })).toBeInTheDocument()
  })

  it('moves between the tabs from the keyboard, keeping each as it was left', async () => {
    const { container } = render(<App />)
    await dropFile(container, loadSampleFile('chase-checking.csv'))
    await findFilesButton(1)
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'zelle' } })
    const transactions = screen.getByRole('tab', { name: 'Transactions' })
    transactions.focus()
    fireEvent.keyDown(transactions, { key: 'ArrowRight' })
    expect(screen.getByRole('tab', { name: 'Bills and subscriptions' })).toHaveFocus()
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowRight' })
    expect(screen.getByRole('tab', { name: 'Budget' })).toHaveFocus()
    expect(screen.getByRole('button', { name: 'Generate Budget' })).toBeVisible()
    fireEvent.keyDown(document.activeElement!, { key: 'Home' })
    expect(transactions).toHaveFocus()
    expect(screen.getByRole('searchbox')).toHaveValue('zelle')
  })

  it('switches the budget limits on the chart from the Budget tab, and keeps them on with another tab open', async () => {
    const { container } = render(<App />)
    await dropFile(container, loadSampleFile('chase-checking.csv'))
    await findFilesButton(1)
    const limits = () => container.querySelectorAll('.sankey-wrap .budget-overlay rect').length
    openTab('Budget')
    fireEvent.click(screen.getByRole('button', { name: 'Generate Budget' }))
    const overlay = screen.getByRole('checkbox', { name: 'Show budget limits on chart' })
    expect(limits()).toBe(0)

    fireEvent.click(overlay)
    await waitFor(() => expect(limits()).toBeGreaterThan(0))
    openTab('Transactions')
    expect(limits()).toBeGreaterThan(0)

    // Drawn only in Where it went: the tab says so in another view
    showView('Needs and wants')
    expect(limits()).toBe(0)
    openTab('Budget')
    expect(screen.getByText("They're drawn in Where it went.")).toBeVisible()
    showView('Where it went')
    await waitFor(() => expect(limits()).toBeGreaterThan(0))

    fireEvent.click(screen.getByRole('checkbox', { name: 'Show budget limits on chart' }))
    await waitFor(() => expect(limits()).toBe(0))
  })

  it('puts the spending insights at the top of the Budget tab, in every view', async () => {
    const { container } = render(<App />)
    await dropFile(container, loadSampleFile('chase-checking.csv'))
    await findFilesButton(1)
    // A month that stands out from the rest of the year
    pickPeriod('Last month')
    openTab('Budget')
    const panel = screen.getByRole('tabpanel', { name: 'Budget' })
    const insights = container.querySelector('.anomaly-insights')!
    expect(panel).toContainElement(insights as HTMLElement)
    expect(panel.querySelector('.budget-tab')!.firstElementChild).toBe(insights)
    showView('Needs and wants')
    expect(container.querySelector('.anomaly-insights')).toBeVisible()
  })
})

describe('App — the welcome screen', () => {
  const demoCsv = readFileSync(resolve(__dirname, '../public/samples/sfbay-mid-career-tech-couple/checking.csv'), 'utf8')
  const keyField = () => screen.queryByLabelText(/API key/)

  beforeEach(() => {
    vi.stubGlobal('localStorage', createMemoryStorage())
    vi.stubGlobal('sessionStorage', createMemoryStorage())
    vi.stubGlobal('fetch', vi.fn((url: string) => {
      if (url === DEMO_SAMPLE_PATH) return Promise.resolve(new Response(demoCsv))
      if (url === DEMO_ANSWERS_PATH) return Promise.resolve(new Response(demoAnswers))
      return Promise.reject(new Error('unexpected network request in test'))
    }))
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('asks for no API key before files load, nor once they have', async () => {
    const { container } = render(<App />)
    expect(screen.getByRole('heading', { level: 1, name: 'See where your paycheck went' })).toBeInTheDocument()
    expect(keyField()).not.toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

    await dropFile(container, loadSampleFile('bofa-credit-card.csv'))
    expect(await findFilesButton(1)).toBeInTheDocument()
    expect(keyField()).not.toBeInTheDocument()
    expect(screen.queryByText('See where your paycheck went')).not.toBeInTheDocument()
  })

  it('shows the example from "Show me an example first"', async () => {
    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: 'Show me an example first' }))
    expect(await screen.findByText('Example, not saved')).toBeInTheDocument()
    expect(filesButton(1)).toBeInTheDocument()
    expect(fetch).toHaveBeenCalledWith(DEMO_SAMPLE_PATH)
  })

  it('opens the guide to downloading bank files in a new tab', () => {
    render(<App />)
    const link = screen.getByRole('link', { name: 'How to download these files from your bank' })
    expect(link).toHaveAttribute('href', '/bank-files')
    expect(link).toHaveAttribute('target', '_blank')
  })

  it("keeps a file that couldn't be read on the welcome, with what was read of it, until it is removed", async () => {
    const { container } = render(<App />)
    await dropFile(container, new File(['Date,Description,Notes\n01/02/2024,CORNER GROCER,weekly\n'], 'notes.csv', { type: 'text/csv' }))
    expect(await screen.findByText(/notes\.csv \(no amount column/)).toBeInTheDocument()
    expect(screen.getByText('1 rows — format not detected')).toBeInTheDocument()
    expect(screen.getByText('See where your paycheck went')).toBeInTheDocument()
    expect(keyField()).not.toBeInTheDocument()
    // The example isn't offered over it: putting the example away would remove the user's file
    expect(screen.queryByRole('button', { name: 'Show me an example first' })).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Remove notes.csv' }))
    expect(screen.queryByText('1 rows — format not detected')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Show me an example first' })).toBeInTheDocument()
  })

  it('moves the focus to the files button once files chosen from the keyboard load, and only then', async () => {
    const { container } = render(<App />)
    // The keyboard's way in: the focus on Choose files, which goes with the welcome
    screen.getByRole('button', { name: 'Choose files' }).focus()
    await dropFile(container, loadSampleFile('bofa-credit-card.csv'))
    expect(await findFilesButton(1)).toBeInTheDocument()
    expect(filesButton(1)).toHaveFocus()

    // Not on later changes: a second file leaves the focus where the user put it
    const search = screen.getByRole('searchbox')
    search.focus()
    await dropFile(container, loadSampleFile('chase-checking.csv'))
    expect(await findFilesButton(2)).toBeInTheDocument()
    expect(search).toHaveFocus()
  })

  it('keeps How it works open on its slide when the files finish loading under it', async () => {
    render(<App />)
    fireEvent.drop(document.body, { dataTransfer: { types: ['Files'], files: [loadSampleFile('bofa-credit-card.csv')] } })
    expect(screen.getByText('Reading files…')).toBeInTheDocument()
    fireEvent.click(howItWorks())
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    expect(screen.getByText('Auto-categorize in seconds')).toBeInTheDocument()

    expect(await findFilesButton(1)).toBeInTheDocument()
    expect(screen.getByRole('dialog', { name: 'How WhoAteMyPaycheck works' })).toBeInTheDocument()
    expect(screen.getByText('Auto-categorize in seconds')).toBeInTheDocument()
    // Not moved behind the dialog to the files
    expect(filesButton(1)).not.toHaveFocus()
  })
})

describe('App — the top bar and the files menu', () => {
  const demoCsv = readFileSync(resolve(__dirname, '../public/samples/sfbay-mid-career-tech-couple/checking.csv'), 'utf8')

  beforeEach(async () => {
    vi.stubGlobal('localStorage', createMemoryStorage())
    vi.stubGlobal('sessionStorage', createMemoryStorage())
    vi.stubGlobal('fetch', vi.fn((url: string) => {
      if (url === DEMO_SAMPLE_PATH) return Promise.resolve(new Response(demoCsv))
      if (url === DEMO_ANSWERS_PATH) return Promise.resolve(new Response(demoAnswers))
      return Promise.reject(new Error('unexpected network request in test'))
    }))
    await savedVisits.forget()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('lists each file with its rows and days, and removes one that was read, keeping the visit without it', async () => {
    const { container } = render(<App saved={await savedVisits.load()} />)
    await dropFile(container, loadSampleFile('amex-gold.csv'))
    await dropFile(container, loadSampleFile('chase-checking.csv'))
    fireEvent.click(await findFilesButton(2))
    expect(within(menu()).getByRole('heading', { name: 'Your files' })).toBeInTheDocument()
    expect(within(menu()).getByText('Jan 1 to Dec 31, 2024')).toBeInTheDocument()
    expect(within(menu()).getByText(/^\d+ transactions, Jan 4 to Dec 27$/)).toBeInTheDocument()
    expect(within(menu()).getByText(/^\d+ transactions, Jan 1 to Dec 31$/)).toBeInTheDocument()
    const kept = async () => (await savedVisits.load()).visit?.files.map((f) => f.name)
    await waitFor(async () => expect(await kept()).toEqual(['amex-gold.csv', 'chase-checking.csv']))

    fireEvent.click(within(menu()).getByRole('button', { name: 'Remove amex-gold.csv' }))
    expect(filesButton(1)).toBeInTheDocument()
    // The menu stays open on what's left
    expect(within(menu()).queryByText('amex-gold.csv')).not.toBeInTheDocument()
    expect(within(menu()).getByRole('heading', { name: 'Your files' })).toHaveFocus()
    await waitFor(async () => expect(await kept()).toEqual(['chase-checking.csv']))

    // The last file read taken away, the welcome is back, with the focus on its Choose button
    fireEvent.click(within(menu()).getByRole('button', { name: 'Remove chase-checking.csv' }))
    expect(screen.getByRole('heading', { level: 1, name: 'See where your paycheck went' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Choose files' })).toHaveFocus()
  })

  it('counts the files with something to check on the files button, and says what in the menu, not in banners', async () => {
    const { container } = render(<App />)
    await dropFile(container, loadSampleFile('bofa-credit-card.csv'))
    expect(await findFilesButton(1)).not.toHaveTextContent(/to check/)

    // An earlier download of the same card: its rows are counted once, which is nothing to check
    const [header, ...lines] = readFileSync(resolve(__dirname, '../sample-data/bofa-credit-card.csv'), 'utf8').trim().split('\n')
    await dropFile(container, new File([[header, ...lines.slice(0, 40)].join('\n')], 'bofa-earlier.csv', { type: 'text/csv' }))
    expect(await findFilesButton(2)).not.toHaveTextContent(/to check/)
    openFilesMenu()
    expect(within(menu()).getByText("All 40 were already in another file of this account, so they're counted once.")).toBeInTheDocument()
    fireEvent.click(within(menu()).getByRole('button', { name: 'Remove bofa-earlier.csv' }))
    expect(filesButton(1)).toBeInTheDocument()
    fireEvent.keyDown(document.body, { key: 'Escape' })

    const odd = new File(['Date,Description,Amount\n01/05/2024,CORNER GROCER,-12.00\nsoon,CORNER GROCER,-3.00\n'], 'odd.csv', { type: 'text/csv' })
    const notes = new File(['Date,Description,Notes\n01/02/2024,CORNER GROCER,weekly\n'], 'notes.csv', { type: 'text/csv' })
    await dropFile(container, odd)
    expect(await findFilesButton(2)).toHaveTextContent('1 to check')
    await dropFile(container, notes)
    // The file that couldn't be read is listed too
    expect(await findFilesButton(3)).toHaveTextContent('2 to check')
    expect(screen.queryByText(/skipped|Format detection failed/)).not.toBeInTheDocument()

    openFilesMenu()
    expect(within(menu()).getByText("1 row skipped: its date or amount couldn't be read.")).toBeInTheDocument()
    expect(within(menu()).getByText(/^Couldn't be read: no amount column/)).toBeInTheDocument()
    fireEvent.click(within(menu()).getByRole('button', { name: 'Remove notes.csv' }))
    expect(filesButton(2)).toHaveTextContent('1 to check')
  })

  it('adds files from the top bar and from the menu', async () => {
    const { container } = render(<App />)
    await dropFile(container, loadSampleFile('amex-gold.csv'))
    await findFilesButton(1)
    const click = vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(() => {})
    const choose = (file: File) => {
      const input = click.mock.contexts[click.mock.contexts.length - 1] as HTMLInputElement
      Object.defineProperty(input, 'files', { value: [file], configurable: true })
      fireEvent.change(input)
    }

    fireEvent.click(within(screen.getByRole('banner')).getByRole('button', { name: 'Add files' }))
    expect(click).toHaveBeenCalledTimes(1)
    choose(loadSampleFile('chase-checking.csv'))
    expect(await findFilesButton(2)).toBeInTheDocument()

    openFilesMenu()
    fireEvent.click(within(menu()).getByRole('button', { name: 'Add more files' }))
    expect(click).toHaveBeenCalledTimes(2)
    choose(loadSampleFile('bofa-credit-card.csv'))
    expect(await findFilesButton(3)).toBeInTheDocument()
    expect(within(menu()).getByText('bofa-credit-card.csv')).toBeInTheDocument()
  })

  it('counts a missing month and a card paid that is not loaded as things to check, and says them in the menu', async () => {
    const [header, ...lines] = readFileSync(resolve(__dirname, '../sample-data/chase-checking.csv'), 'utf8').trim().split('\n')
    const noMarch = [header, ...lines.filter((line) => !line.startsWith('03/')), '04/20/2024,04/21/2024,AMEX EPAYMENT ACH PMT,,Sale,1210.00,']
    const { container } = render(<App />)
    await dropFile(container, new File([noMarch.join('\n')], 'chase-checking.csv', { type: 'text/csv' }))
    expect(await findFilesButton(1)).toHaveTextContent('2 to check')
    openFilesMenu()
    expect(within(menu()).getByText('March is missing from this file.')).toBeInTheDocument()
    const gap = "chase-checking.csv paid $1,210 to an American Express card that isn't here. Add its file to see what was bought with it."
    expect(within(menu()).getByText(gap)).toBeInTheDocument()
    fireEvent.keyDown(document.body, { key: 'Escape' })

    // A card statement with payment lines over that day: it may be that card's, so it isn't counted
    await dropFile(container, loadSampleFile('amex-gold.csv'))
    expect(await findFilesButton(2)).toHaveTextContent('1 to check')
    openFilesMenu()
    expect(within(menu()).queryByText(gap)).not.toBeInTheDocument()
  })

  it("says the example isn't saved, and puts it away from the menu, which has no Remove or Forget for it", async () => {
    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: 'Show me an example first' }))
    expect(await screen.findByText('Example, not saved')).toBeInTheDocument()
    expect(screen.queryByText('Saved in this browser only')).not.toBeInTheDocument()

    openFilesMenu()
    expect(within(menu()).getByRole('heading', { name: 'The example' })).toBeInTheDocument()
    expect(within(menu()).queryByRole('button', { name: /^Remove / })).not.toBeInTheDocument()
    expect(within(menu()).queryByRole('button', { name: 'Forget this visit' })).not.toBeInTheDocument()
    fireEvent.click(within(menu()).getByRole('button', { name: 'Put the example away' }))
    expect(screen.getByRole('button', { name: 'Show me an example first' })).toBeInTheDocument()
    expect(anyFilesButton()).not.toBeInTheDocument()
    // The menu used went with the example: the focus goes to the welcome's Choose button
    expect(screen.getByRole('button', { name: 'Choose files' })).toHaveFocus()
  })
})

/**
 * Component test for demo mode (docs/product-review-fable.md §5 PR-3) — the welcome's "Show
 * me an example first" button must fetch the shipped sample through the same handleFiles pipeline
 * a real drop uses, not a parallel one.
 */
describe('App — demo mode', () => {
  let fetchSpy: ReturnType<typeof vi.fn>
  const demoCsv = readFileSync(
    resolve(__dirname, '../public/samples/sfbay-mid-career-tech-couple/checking.csv'),
    'utf8',
  )

  beforeEach(() => {
    vi.stubGlobal('localStorage', createMemoryStorage())
    vi.stubGlobal('sessionStorage', createMemoryStorage())
    fetchSpy = vi.fn((url: string) => {
      if (url === DEMO_SAMPLE_PATH) return Promise.resolve(new Response(demoCsv))
      if (url === DEMO_ANSWERS_PATH) return Promise.resolve(new Response(demoAnswers))
      return Promise.reject(new Error('unexpected network request in test'))
    })
    vi.stubGlobal('fetch', fetchSpy)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('fresh browser, zero files, zero key: one click populates the Sankey + table, labeled and dismissible', async () => {
    render(<App />)

    expect(screen.queryByText('Transactions')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Show me an example first' }))

    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith(DEMO_SAMPLE_PATH)
    })

    await waitFor(() => {
      expect(document.querySelector('.sankey-wrap svg')).toBeInTheDocument()
    })
    expect(screen.getByText('Transactions')).toBeInTheDocument()

    // Demo state is clearly labeled
    expect(screen.getByText('Example, not saved')).toBeInTheDocument()

    // It comes sorted, with its answers fetched along with it: nothing is left to sort
    expect(fetchSpy).toHaveBeenCalledWith(DEMO_ANSWERS_PATH)
    expect(screen.queryByText(/^Not sorted yet:/)).not.toBeInTheDocument()
    expect(document.querySelector('.sankey-wrap svg')?.textContent).not.toMatch(/Not sorted yet/)

    // Its tax view needs no key: it has its own answers
    showView('Tax deductions')
    expect(await screen.findByRole('button', { name: 'Export for CPA' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Find tax deductions with AI' })).not.toBeInTheDocument()
    expect(fetchSpy.mock.calls.every(([url]) => url === DEMO_SAMPLE_PATH || url === DEMO_ANSWERS_PATH)).toBe(true)

    // Putting it away, from the files menu, returns to a clean empty state
    openFilesMenu()
    fireEvent.click(screen.getByRole('button', { name: 'Put the example away' }))

    expect(screen.queryByText('Example, not saved')).not.toBeInTheDocument()
    expect(screen.queryByText('Transactions')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Show me an example first' })).toBeInTheDocument()
  })

  it('opens a first visit on the page, not on How it works, and shows How it works when asked', () => {
    render(<App />)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Show me an example first' })).toBeInTheDocument()

    fireEvent.click(howItWorks())
    expect(screen.getByRole('dialog', { name: 'How WhoAteMyPaycheck works' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('clears the demo transactions (not just the label) once the user drops their own file', async () => {
    const { container } = render(<App />)

    fireEvent.click(screen.getByRole('button', { name: 'Show me an example first' }))
    await waitFor(() => {
      expect(screen.getByText('Example, not saved')).toBeInTheDocument()
    })
    expect(screen.getAllByText(/NVIDIA CORPORATION PAYROLL/).length).toBeGreaterThan(0)

    // bofa-credit-card.csv is dated Jan 2024 — fully outside the demo's Jan-Mar 2026 span. If
    // the demo's stale date range or its transactions survived the drop, the real data would
    // either be filtered out (empty state) or shown mixed in with the fictional NVIDIA/mortgage
    // rows instead of replacing them.
    await dropFile(container, loadSampleFile('bofa-credit-card.csv'))

    await waitFor(() => {
      expect(screen.queryByText('Example, not saved')).not.toBeInTheDocument()
    })

    // The fictional demo transactions are gone entirely, not merged in unlabeled
    expect(screen.queryAllByText(/NVIDIA CORPORATION PAYROLL/)).toHaveLength(0)

    // The dropped file's own data renders — proves the stale date range didn't blank it out
    await waitFor(() => {
      expect(container.querySelector('.sankey-wrap svg')).toBeInTheDocument()
    })
    expect(screen.queryByText(/No income or expenses to display/)).not.toBeInTheDocument()
  })

  it('resets the stale demo date range when it is put away, so a subsequently dropped file renders', async () => {
    const { container } = render(<App />)

    fireEvent.click(screen.getByRole('button', { name: 'Show me an example first' }))
    await waitFor(() => {
      expect(screen.getByText('Example, not saved')).toBeInTheDocument()
    })

    openFilesMenu()
    fireEvent.click(screen.getByRole('button', { name: 'Put the example away' }))
    expect(screen.queryByText('Example, not saved')).not.toBeInTheDocument()

    // Same disjoint-date fixture as above — this is the exact "try demo, dismiss, drop own
    // CSV" conversion flow the feature exists to drive.
    await dropFile(container, loadSampleFile('bofa-credit-card.csv'))

    await waitFor(() => {
      expect(container.querySelector('.sankey-wrap svg')).toBeInTheDocument()
    })
    expect(screen.queryByText(/No income or expenses to display/)).not.toBeInTheDocument()
  })

  it("doesn't keep a correction made to the sample data", async () => {
    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: 'Show me an example first' }))
    await waitFor(() => {
      expect(screen.getByText('Example, not saved')).toBeInTheDocument()
    })
    const select = document.querySelector<HTMLSelectElement>('.tx-category-select')!
    fireEvent.change(select, { target: { value: select.value === 'Travel' ? 'Health' : 'Travel' } })
    expect(screen.getByText(/1 correction for this visit only/)).toBeInTheDocument()
    expect(localStorage.getItem('whoatemypaycheck:corrections')).toBeNull()
  })

  it('hides "Generate Budget" while demo data is active, so a fictional budget can never be saved', async () => {
    render(<App />)

    fireEvent.click(screen.getByRole('button', { name: 'Show me an example first' }))
    await waitFor(() => {
      expect(screen.getByText('Example, not saved')).toBeInTheDocument()
    })

    openTab('Budget')
    expect(screen.getByRole('heading', { name: 'Budget' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Generate Budget/ })).not.toBeInTheDocument()
  })

  it('shows an error and leaves the empty state intact when the fetch fails', async () => {
    fetchSpy.mockImplementation(() => Promise.reject(new Error('network down')))
    render(<App />)

    fireEvent.click(screen.getByRole('button', { name: 'Show me an example first' }))

    await waitFor(() => {
      expect(screen.getByText('network down')).toBeInTheDocument()
    })
    expect(screen.queryByText('Example, not saved')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Show me an example first' })).toBeInTheDocument()
  })

  it('rejects an HTML response (e.g. an SPA-fallback 200) instead of entering demo mode', async () => {
    fetchSpy.mockImplementation(() =>
      Promise.resolve(new Response('<!DOCTYPE html><html><body>Not Found</body></html>', {
        headers: { 'content-type': 'text/html' },
      })),
    )
    render(<App />)

    fireEvent.click(screen.getByRole('button', { name: 'Show me an example first' }))

    await waitFor(() => {
      expect(screen.getByText(/Failed to load sample data/)).toBeInTheDocument()
    })
    expect(screen.queryByText('Example, not saved')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Show me an example first' })).toBeInTheDocument()
  })
})

describe('App — saving between visits', () => {
  let fetchSpy: ReturnType<typeof vi.fn>
  const demoCsv = readFileSync(resolve(__dirname, '../public/samples/sfbay-mid-career-tech-couple/checking.csv'), 'utf8')
  /** The top bar's files button's words, "2 files, 300 transactions", or null with none loaded */
  const summary = () => anyFilesButton()?.textContent ?? null
  const kept = async () => (await savedVisits.load()).visit

  /** A visit kept by a page that loaded these files, as the next page loads it */
  async function keptVisitOf(files: string[]): Promise<VisitOnLoad> {
    const page = render(<App saved={await savedVisits.load()} />)
    for (const file of files) await dropFile(page.container, loadSampleFile(file))
    await waitFor(async () => expect((await kept())?.files.map((f) => f.name)).toEqual(files))
    page.unmount()
    return savedVisits.load()
  }

  beforeEach(async () => {
    vi.stubGlobal('localStorage', createMemoryStorage())
    vi.stubGlobal('sessionStorage', createMemoryStorage())
    fetchSpy = vi.fn((url: string) => {
      if (url === DEMO_SAMPLE_PATH) return Promise.resolve(new Response(demoCsv))
      if (url === DEMO_ANSWERS_PATH) return Promise.resolve(new Response(demoAnswers))
      return Promise.reject(new Error('unexpected network request in test'))
    })
    vi.stubGlobal('fetch', fetchSpy)
    await savedVisits.forget()
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('opens the next visit on the files, names and tax answers kept, until the visit is forgotten', async () => {
    const first = render(<App saved={await savedVisits.load()} />)
    await dropFile(first.container, loadSampleFile('amex-gold.csv'))
    await dropFile(first.container, loadSampleFile('chase-checking.csv'))
    await findFilesButton(2)
    nameInMenu('chase-checking.csv', 'John Doe')
    expect(screen.getByText('Saved in this browser only')).toBeInTheDocument()
    await waitFor(async () => expect(Object.values((await kept())?.names ?? {})).toContain('John Doe'))
    const before = summary()
    first.unmount()
    // As a visit that used the tax lens keeps them
    const visit = (await kept())!
    const id = visit.files[0].transactions[0].id
    await savedVisits.save({ ...visit, taxResults: [{ id, taxArea: 'schedule-a', ambiguous: false }], taxOverrides: { [id]: 'schedule-c' } })

    const next = render(<App saved={await savedVisits.load()} />)
    expect(summary()).toBe(before)
    // Two people named, the card member and John Doe: there is a choice between them again
    expect(screen.getByRole('combobox', { name: 'Whose spending' })).toBeInTheDocument()
    // The tax answers kept need no API key (none is kept from the last visit) to be seen
    showView('Tax deductions')
    expect(await screen.findByRole('button', { name: 'Export for CPA' })).toBeInTheDocument()
    expect(fetchSpy).not.toHaveBeenCalled()

    // Claude's answers for this tab, kept under the rows' descriptions and amounts
    sessionStorage.setItem('whoatemypaycheck:cat-cache', '{}')
    sessionStorage.setItem('whoatemypaycheck:tax-cache', '{}')
    const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true)
    // From the files menu
    openFilesMenu()
    fireEvent.click(screen.getByRole('button', { name: 'Forget this visit' }))
    expect(summary()).toBe(before)
    fireEvent.click(screen.getByRole('button', { name: 'Forget this visit' }))
    expect(confirm).toHaveBeenLastCalledWith(expect.stringContaining('Forget this visit?'))
    expect(confirm).toHaveBeenLastCalledWith(expect.stringContaining('Your corrections and budget stay.'))
    expect(summary()).toBeNull()
    expect(screen.getByRole('button', { name: 'Choose files' })).toHaveFocus()
    expect(screen.queryByRole('combobox', { name: 'Whose spending' })).not.toBeInTheDocument()
    expect(sessionStorage.getItem('whoatemypaycheck:cat-cache')).toBeNull()
    expect(sessionStorage.getItem('whoatemypaycheck:tax-cache')).toBeNull()
    expect(await kept()).toBeNull()

    // Nothing of the forgotten visit is kept with the next file dropped
    await dropFile(next.container, loadSampleFile('bofa-credit-card.csv'))
    await waitFor(async () => expect((await kept())?.files.map((f) => f.name)).toEqual(['bofa-credit-card.csv']))
    expect(await kept()).toMatchObject({ names: {}, taxResults: null, taxOverrides: {} })
    next.unmount()
  })

  it('names the tax areas in the chart, in their colors, and opens a clicked one into its categories, listing its rows', async () => {
    const saved = await keptVisitOf(['amex-gold.csv'])
    const rows = saved.visit!.files[0].transactions
    // Two purchases of two categories with no refunds, so the area opens into both, at their amounts
    const refunded = new Set(rows.filter((tx) => tx.type === 'credit').map((tx) => tx.category))
    const bought = rows.filter((tx) => tx.type === 'debit' && !['Transfer', 'Other'].includes(tx.category) && !refunded.has(tx.category))
    const business = [bought[0], bought.find((tx) => tx.category !== bought[0].category)!]
    const taxResults = rows.map((tx) => ({
      id: tx.id,
      taxArea: business.includes(tx) ? ('schedule-c' as const) : ('non-deductible' as const),
      ambiguous: false,
    }))
    const { container } = render(<App saved={{ ...saved, visit: { ...saved.visit!, taxResults } }} />)
    showView('Tax deductions')

    const node = await screen.findByRole('button', { name: "Show what's in Business Expenses" })
    expect(node.getAttribute('fill')).toBe(TAX_AREAS.find((a) => a.id === 'schedule-c')!.color)
    // Spending with no tax benefit is still drawn muted
    expect(screen.getByRole('button', { name: "Show what's in Personal" }).getAttribute('opacity')).toBe('0.5')
    expect(container.querySelector('.sankey-wrap svg')?.textContent).not.toMatch(/schedule-c|non-deductible/)
    const money = (n: number) => `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
    // The deductible total is in the tax panel, between the chart and the tabs
    const panel = await screen.findByRole('region', { name: 'Tax deductions' })
    expect(within(panel).getByText('Total deductible').nextElementSibling?.textContent).toBe(money(business[0].amount + business[1].amount))
    // The rest is totalled under the name its node shows
    expect(screen.queryByText('Non-Deductible')).not.toBeInTheDocument()
    expect(within(panel).getByText('Personal', { selector: 'dt' }).nextElementSibling?.textContent).toMatch(/^\$[1-9][\d,]*\.\d\d$/)
    expect(within(panel).getByRole('button', { name: 'Export for CPA' })).toBeInTheDocument()
    expect(container.querySelector('.sankey-wrap')!.compareDocumentPosition(panel) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(panel.compareDocumentPosition(screen.getByRole('tablist')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(container.textContent).toContain("Click a flow or a category to list its transactions. A category also opens to show what's in it.")

    // Opening it lists its rows
    fireEvent.click(node)
    expect(screen.getByRole('button', { name: "Hide what's in Business Expenses" })).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByRole('button', { name: 'Stop showing only Business Expenses' })).toBeInTheDocument()
    // A part narrows the list to its own
    const part = screen.getByRole('button', { name: `List the 1 transaction in Business Expenses: ${business[0].category}` })
    expect(screen.getByRole('button', { name: `List the 1 transaction in Business Expenses: ${business[1].category}` })).toBeInTheDocument()
    fireEvent.click(part)
    expect(screen.getByRole('button', { name: `Stop showing only ${business[0].category}` })).toBeInTheDocument()
    // Closing it drops the list of its part
    fireEvent.click(screen.getByRole('button', { name: "Hide what's in Business Expenses" }))
    expect(screen.queryByRole('button', { name: /^Stop showing only/ })).not.toBeInTheDocument()
  })

  it("doesn't write back the visit it opened on, under StrictMode too", async () => {
    const saved = await keptVisitOf(['amex-gold.csv'])
    const save = vi.spyOn(savedVisits, 'save')
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    render(
      <StrictMode>
        <App saved={saved} />
      </StrictMode>,
    )
    await act(() => vi.advanceTimersByTimeAsync(1000))
    expect(save).not.toHaveBeenCalled()
  })

  it("says when this browser can't keep the visit, and keeps nothing", async () => {
    const saved = await keptVisitOf(['amex-gold.csv', 'chase-checking.csv'])
    const save = vi.spyOn(savedVisits, 'save')
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    render(<App saved={{ ...saved, canSave: false }} />)
    expect(screen.getByText("Not saved: this browser can't keep it")).toBeInTheDocument()
    nameInMenu('chase-checking.csv', 'John Doe')
    await act(() => vi.advanceTimersByTimeAsync(1000))
    expect(save).not.toHaveBeenCalled()
  })

  it('shows in the files menu the names kept by the old "Whose accounts are these?" fields', async () => {
    const saved = await keptVisitOf(['amex-gold.csv', 'chase-checking.csv'])
    // As those fields kept them, by file and card
    await savedVisits.save({ ...saved.visit!, names: { 'amex-gold.csv\u0000JANE DOE': 'Jane', 'chase-checking.csv\u0000': 'Shared' } })
    render(<App saved={await savedVisits.load()} />)
    expect(screen.getByRole('combobox', { name: 'Whose spending' })).toBeInTheDocument()
    openFilesMenu()
    expect(screen.getByRole('combobox', { name: 'Whose: amex-gold.csv' })).toHaveDisplayValue('Jane')
    expect(screen.getByRole('combobox', { name: 'Whose: chase-checking.csv' })).toHaveDisplayValue('Shared')
  })

  it.each([true, false])('forgets the Claude key from the files menu, and nothing else (remembered: %s)', async (remember) => {
    const saved = await keptVisitOf(['amex-gold.csv', 'chase-checking.csv'])
    storeApiKey('sk-ant-test-key', remember)
    saveBudget({
      id: 'budget-1', name: '2024 Budget', generatedAt: '2025-01-01T00:00:00.000Z', sourceRange: { start: '2024-01-01', end: '2024-12-31' },
      income: [], expenses: [], totalIncome: 0, totalExpenses: 0,
    })
    render(<App saved={saved} />)
    openFilesMenu()
    expect(within(menu()).getByText(remember ? 'Your Claude key is kept in this browser.' : 'Your Claude key is kept in this browser for this tab.'))
      .toBeInTheDocument()
    fireEvent.click(within(menu()).getByRole('button', { name: 'Forget my key' }))
    expect(getStoredApiKey()).toBe('')
    expect(within(menu()).getByText('Your Claude key is forgotten.')).toBeInTheDocument()
    expect(loadBudget()).not.toBeNull()
    expect(await kept()).not.toBeNull()
    // Without a key, the menu offers none to forget
    fireEvent.keyDown(document.body, { key: 'Escape' })
    openFilesMenu()
    expect(within(menu()).queryByRole('button', { name: 'Forget my key' })).not.toBeInTheDocument()
  })

  it('keeps a name typed in Someone else… when a click outside closes the files menu', async () => {
    render(<App saved={await keptVisitOf(['amex-gold.csv', 'chase-checking.csv'])} />)
    openFilesMenu()
    fireEvent.change(screen.getByRole('combobox', { name: 'Whose: chase-checking.csv' }), { target: { value: 'someone-else' } })
    fireEvent.change(screen.getByRole('textbox', { name: 'Whose: chase-checking.csv' }), { target: { value: 'John Doe' } })
    // The menu goes before the field hears it's left
    fireEvent.pointerDown(document.body)
    expect(screen.queryByRole('heading', { name: 'Your files' })).not.toBeInTheDocument()
    expect(screen.getByRole('combobox', { name: 'Whose spending' })).toHaveTextContent('John Doe')
    openFilesMenu()
    expect(screen.getByRole('combobox', { name: 'Whose: chase-checking.csv' })).toHaveDisplayValue('John Doe')
  })

  it('offers Delete my data on the welcome screen while something of an earlier visit is kept, and not otherwise', async () => {
    vi.mocked(reloadPage).mockClear()
    const nothing = render(<App />)
    expect(screen.getByRole('heading', { name: 'See where your paycheck went' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Delete my data' })).not.toBeInTheDocument()
    nothing.unmount()

    // The visit forgotten: its key and budget stay
    const saved = await keptVisitOf(['amex-gold.csv', 'chase-checking.csv'])
    storeApiKey('sk-ant-test-key', false)
    saveBudget({
      id: 'budget-1', name: '2024 Budget', generatedAt: '2025-01-01T00:00:00.000Z', sourceRange: { start: '2024-01-01', end: '2024-12-31' },
      income: [], expenses: [], totalIncome: 0, totalExpenses: 0,
    })
    render(<App saved={saved} />)
    openFilesMenu()
    vi.spyOn(window, 'confirm').mockReturnValueOnce(true)
    fireEvent.click(screen.getByRole('button', { name: 'Forget this visit' }))
    await screen.findByRole('heading', { name: 'See where your paycheck went' })

    fireEvent.click(screen.getByRole('button', { name: 'Delete my data' }))
    expect(screen.getByRole('group', { name: 'Delete my data?' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Delete everything' }))
    await waitFor(() => expect(reloadPage).toHaveBeenCalledTimes(1))
    expect(getStoredApiKey()).toBe('')
    expect(loadBudget()).toBeNull()
    expect(localStorage.length).toBe(0)
    expect(sessionStorage.length).toBe(0)
  })

  it('deletes everything this browser keeps from the files menu, and reloads, saving nothing more first', async () => {
    vi.mocked(reloadPage).mockClear()
    const saved = await keptVisitOf(['amex-gold.csv', 'chase-checking.csv'])
    storeApiKey('sk-ant-test-key', true)
    saveBudget({
      id: 'budget-1', name: '2024 Budget', generatedAt: '2025-01-01T00:00:00.000Z', sourceRange: { start: '2024-01-01', end: '2024-12-31' },
      income: [], expenses: [], totalIncome: 0, totalExpenses: 0,
    })
    setCached('CORNER GROCER', 'debit', { category: 'Groceries', subcategory: 'Supermarket' })
    render(<App saved={saved} />)

    openFilesMenu()
    fireEvent.click(screen.getByRole('button', { name: 'Delete my data' }))
    fireEvent.click(screen.getByRole('button', { name: 'Delete everything' }))
    await waitFor(() => expect(reloadPage).toHaveBeenCalledTimes(1))
    expect(await kept()).toBeNull()
    expect(localStorage.length).toBe(0)
    expect(sessionStorage.length).toBe(0)
    expect(getStoredApiKey()).toBe('')
    expect(loadBudget()).toBeNull()
    expect(getCached('CORNER GROCER', 'debit')).toBeNull()

    // A change made before the page reloads isn't saved
    fireEvent.keyDown(document.body, { key: 'Escape' })
    nameInMenu('chase-checking.csv', 'John Doe')
    await act(() => new Promise((done) => setTimeout(done, 400)))
    expect(await kept()).toBeNull()
  })

  it('never keeps the sample data, while it loads or once it shows', async () => {
    let respond: (response: Response) => void = () => {}
    fetchSpy.mockImplementation((url: string) =>
      url === DEMO_SAMPLE_PATH
        ? new Promise<Response>((resolve) => (respond = resolve))
        : url === DEMO_ANSWERS_PATH
          ? Promise.resolve(new Response(demoAnswers))
          : Promise.reject(new Error('unexpected network request in test')),
    )
    const save = vi.spyOn(savedVisits, 'save')
    // Leaving the page makes a save waiting out its delay at once: there must be none
    const leave = () => act(() => window.dispatchEvent(new Event('pagehide')))
    const { container } = render(<App saved={await savedVisits.load()} />)

    fireEvent.click(screen.getByRole('button', { name: 'Show me an example first' }))
    await waitFor(() => expect(fetchSpy).toHaveBeenCalledWith(DEMO_SAMPLE_PATH))
    leave()
    expect(save).not.toHaveBeenCalled()

    respond(new Response(demoCsv))
    await waitFor(() => expect(screen.getByText('Example, not saved')).toBeInTheDocument())
    expect(screen.queryByText('Saved in this browser only')).not.toBeInTheDocument()
    leave()
    expect(save).not.toHaveBeenCalled()

    // A file of the user's own dropped over it is kept, without any of the sample data
    await dropFile(container, loadSampleFile('bofa-credit-card.csv'))
    await waitFor(async () => expect((await kept())?.files.map((f) => f.name)).toEqual(['bofa-credit-card.csv']))
    expect(save.mock.calls.flatMap(([visit]) => visit.files.map((f) => f.name)).every((name) => name === 'bofa-credit-card.csv')).toBe(true)
  })
})

describe('App — the budget with the sample data', () => {
  const demoCsv = readFileSync(
    resolve(__dirname, '../public/samples/sfbay-mid-career-tech-couple/checking.csv'),
    'utf8',
  )
  const sampleMessage = 'Budgets are made from your own files, not the sample data.'
  let sendSample = () => {}

  beforeEach(() => {
    vi.stubGlobal('localStorage', createMemoryStorage())
    vi.stubGlobal('sessionStorage', createMemoryStorage())
    // The sample arrives when the test sends it, so the panel can be read while it loads
    vi.stubGlobal('fetch', vi.fn((url: string) => {
      if (url === DEMO_ANSWERS_PATH) return Promise.resolve(new Response(demoAnswers))
      if (url !== DEMO_SAMPLE_PATH) return Promise.reject(new Error('unexpected network request in test'))
      return new Promise<Response>((resolve) => {
        sendSample = () => resolve(new Response(demoCsv))
      })
    }))
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('says budgets are made from your own files, with no Generate Budget, once the sample shows', async () => {
    render(<App />)
    expect(screen.queryByText(sampleMessage)).not.toBeInTheDocument()

    // While it loads, the welcome is still up: no budget there to make
    fireEvent.click(screen.getByRole('button', { name: 'Show me an example first' }))
    expect(await screen.findByRole('button', { name: 'Loading the example…' })).toBeDisabled()
    expect(screen.queryByRole('heading', { name: 'Budget' })).not.toBeInTheDocument()

    sendSample()
    expect(await screen.findByText('Example, not saved')).toBeInTheDocument()
    openTab('Budget')
    expect(screen.getByText(sampleMessage)).toBeVisible()
    expect(screen.queryByRole('button', { name: /Generate Budget/ })).not.toBeInTheDocument()
  })
})
