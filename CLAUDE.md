# CLAUDE.md

This file provides guidance to Claude Code when working with code in this repository.

## Project Overview

**WhoAteMyPaycheck** — drag-drop your bank CSVs, see where your money goes.

A client-side web app. Users drag-and-drop CSV exports from any bank or credit card. The app detects the format from the header row and the values (column mapping, date parsing, amount sign conventions; `lib/parser.ts`, `lib/readCsv.ts`), and sorts most transactions into categories offline. The user picks a category for each store left, or, with their own key, asks Claude to sort the rest. Renders an interactive Sankey diagram: income sources on the left, spending categories on the right, flow width proportional to dollar amount. Users can generate a budget from actual spending, compare it month-to-month, and export for a CPA.

No backend. No account creation. No bank login. Bank data never leaves the browser (except, when the user asks, each store's name, the amount and whether money went in or out, sent to the Claude API to sort them or for the tax lens).

Licensed under BSL 1.1 — the code is public, free for personal use and self-hosting; public hosted services require the licensor's permission. Converts to MIT on 2030-04-17.

## Repository Structure

```
WhoAteMyPaycheck/
├── CLAUDE.md
├── README.md
├── LICENSE                     # BSL 1.1
├── index.html                  # Vite entry point
├── sample-data/                # CSV fixtures used by integration tests
│   ├── chase-checking.csv
│   ├── bofa-credit-card.csv
│   ├── credit-union-checking.csv
│   ├── amex-gold.csv
│   ├── monzo-uk.csv
│   ├── formats/                # Synthetic export layouts read by formats.test.ts
│   └── README.md
├── src/
│   ├── App.tsx                 # Root component — layout and top-level state
│   ├── main.tsx
│   ├── components/             # React components (rendering only)
│   ├── hooks/                  # Custom hooks: the state App holds, and what it does with it
│   ├── lib/                    # Core logic — pure functions, no React
│   └── styles/
│       └── global.css          # Single global stylesheet (~4,000 lines)
├── public/
│   ├── logo.svg                # The logo; favicon.svg is the same art cropped closer for small sizes
│   ├── favicon.ico, *.png      # Icons and og-image.png, rendered from those SVGs; re-render after changing them
│   ├── site.webmanifest
│   ├── images/                 # Screenshots of the example, in the HowItWorksModal carousel and the README
│   └── samples/                # Demo dataset for first-time users
├── .claude/
│   └── commands/               # Claude Code slash commands
├── .github/
│   └── workflows/
│       └── ci.yml              # lint → test → build on every push; main then deploys to staging
├── infra/
│   └── staging.yaml            # CloudFormation for staging.whoatemypaycheck.com
├── package.json
├── tsconfig.json
├── vite.config.ts
└── vitest.config.ts
```

## Tech Stack

| Layer | Choice |
|-------|--------|
| Framework | React 19 + TypeScript (strict mode) |
| Build | Vite |
| Visualization | D3.js (d3-sankey) — named imports only, no wildcard |
| AI | Claude API via @anthropic-ai/sdk — lazy-loaded, BYOK |
| Styling | Plain CSS — single global stylesheet, dark theme |
| Testing | Vitest — 109 test files, 1,800+ tests |
| Hosting | Static (no backend required): S3 + CloudFront. Each push to `main` deploys to staging.whoatemypaycheck.com once CI passes; production is deployed by hand. The link previews in `index.html` name the site from `SITE_URL` (production's by default; CI builds staging's) |

## Commands

```bash
npm install       # Setup
npm run dev       # Dev server
npm run build     # Production build (tsc + vite)
npm test          # Run test suite
npm run lint      # ESLint (--max-warnings 0)
npm run check:bundle-size  # First-load bundle gate, also in CI; raise its baseline on purpose
```

## Architecture

### Data flow

```
CSV File
  → readCsv.ts (PapaParse)
  → parser.ts (detectFormat, parseTransactions)
  → useCategorization hook (App state: LoadedFile[])
  → exampleAnswers.ts (the example only: its answers.json, in place of Claude; lazy-loaded)
  → unsorted.ts (what's not sorted yet, by store) → SortLine / SortScreen (store picks are corrections)
  → categorize.ts (Claude API, only when asked from the Sort screen; lazy-loaded, cached in sessionStorage)
  → App state: categorized transactions
  → savedVisit.ts (IndexedDB, kept for the next visit; main.tsx reads it before the first render)
  → people.ts (whose rows are shown) + dateRange.ts (the days in view)
  → lenses/lensChart.ts → sankey.ts (buildSankeyData, the view's chart)
      → ResultsView: SankeyChart.tsx (D3), Expand all opening every category at once; on a phone, Where it went is ChartPager's two pages (withoutParts, partsOnly)
  → transactionFilter.ts (search, category, Not sorted yet, the chart's pick) → tableRows.ts → tableSort.ts (the order) → TransactionTable
  → budget.ts (generateBudget) → BudgetTab / BudgetTable
  → lenses/tax-us.ts (taxCategorize, cached) → TaxPanel / TaxFlagPanel
```

### State management

State is lifted into `App.tsx` and the custom hooks in `src/hooks/`. Those that hold the visit's state:
- **`useCategorization`** — file loading, CSV parsing, Claude categorization, progress, corrections (kept in `localStorage` via `lib/corrections.ts`; `overrides` is derived from them), a store's pick on the Sort screen (a merchant correction), and answers that come with the rows (the example's). One prompt, with the fixed subcategory list (`decisions/decision-one-categorization-prompt.md`)
- **`useSorting`** — the Sort screen, and Claude's two optional runs (sorting what's left, and the tax lens) with the key they need, entered on their cards (`components/AiSetupCard.tsx`)
- **`useTaxLens`** — tax lens API calls, tax overrides, progress
- **`useBudget`** — budget generate/import/export, comparison, localStorage persistence
- **`usePeople`** — the names given to accounts and cards, and whose rows are shown (`lib/people.ts`); every view but the budget takes the chosen person's rows
- **`useTableFilters`** — what narrows the transaction table: a search, a category, only what's not sorted yet, and the chart node or flow last clicked (`lib/transactionFilter.ts`; `buildSankeyData` gives each node and flow its transaction ids). A clicked one lists what the chart now draws for it, and is dropped once the chart no longer has it. And the order the table lists rows in (`lib/tableSort.ts`), set by the Order menu or a column's header: no filter, so Show all keeps it, and kept for the visit only. A row whose category is picked or undone in the table keeps its place until the order or a filter changes (`hooks/useSortedRows.ts`); a change from anywhere else re-sorts at once
- **`useSaveVisit`** — keeps the visit for the next one after each change (`lib/savedVisit.ts`); the other hooks start from the visit `main.tsx` loaded
- **`useDateRange`** — the days in view (`lib/dateRange.ts`): the full span to start, following the data while it's "All time"
- **`useHiddenCategories`** — the spending categories hidden from the chart, kept in `localStorage`
- **`useChart`** — the view's chart of the rows in view (`lib/lenses/lensChart.ts`), the category opened into its parts, Where it went with every category opened (`split`, and as a phone's two pages), Expand all, whether the results are as narrow as a phone, the chart on screen that the table's pick is found in (`drawn`), and what came in and went out
- **`useInsights`** — the categories whose spending stands out from their history, and the recurring payments
- **`useNaming`** — naming accounts and cards, given to the files menu by context

Those that act on it, or on the page:
- **`useVisitActions`** — what the user does to the visit as a whole: add files, try or dismiss the example, forget it, change the view
- **`useDeleteData`** — **Delete my data** (below), from this tab or another of the app's tabs
- **`useChartClicks`** — what a click on the chart does: list the rows in the Transactions tab, or open a category as it lists them (its node or the flow into it). It never scrolls the page
- **`usePageDrop`** — files dragged anywhere on the page
- **`usePopover`** — a panel a button opens over the page, kept inside the window
- **`useElementWidth`** — an element's width as it resizes; `useCompact` says whether it's below `COMPACT_BELOW` (600px), going by the window until it's measured: the chart, the results (Where it went in two pages) and the table each lay themselves out compact there
- **`useFocusOnArrival`** — focuses the files once they replace the welcome

What lives where:
- Budget → `localStorage` (survives page refresh)
- Categorization cache → `sessionStorage` (keyed by the prompt, type and description)
- Tax cache → `sessionStorage` (keyed by description+amount+type)
- API key → `sessionStorage` by default; `localStorage` when "Remember my key" is checked. Forgotten on Claude's cards or with the files menu's **Forget my key** (`components/ForgetKey.tsx`, given the key by `useSorting`)
- Hidden categories → `localStorage` (`whoatemypaycheck:hidden-categories`, `hooks/useHiddenCategories.ts`)
- Category corrections → `localStorage` (`lib/corrections.ts`): by row and by merchant, under hashed keys so no bank data is stored readable; transactions themselves are kept only with the visit (below)
- Budget line types the user picked → `localStorage` (`whoatemypaycheck:store-types`, `lib/storeTypes.ts`): by store, under hashed keys of each of its spellings (`lib/storeKey.ts`), so no store name is stored readable, and by category for a category's line. The latest pick wins; picking the type the rows give a line drops its pick. Regenerate Budget applies them; Clear and Delete my data clear them
- Names of accounts and cards (whose spending, set in the files menu's Whose) → kept with the visit
- The visit → IndexedDB database `whoatemypaycheck`, one record (`lib/savedVisit.ts`): the files read, with their parsed rows and classifications; the names; the tax lens's answers and picks. Dates kept as calendar days. Each record names the write that made it, and a tab saves only over the write it last read or made, so it never overwrites another tab's save or brings back a forgotten visit. Never raw CSV rows, files that couldn't be read, or the sample data. Each record still writes the Simple/Detailed mode fields older versions read, as Detailed, and a record with or without them opens. **Forget this visit** clears it, and this tab's categorization and tax caches
- **Delete my data** (files menu, and the welcome screen while anything is kept; `hooks/useDeleteData.ts`, `lib/deleteData.ts`) → deletes all of the above, in order. First the visit, through `useSaveVisit`'s `end`: this page saves nothing more, and the delete is waited on even when the page couldn't read the store. Then all of `localStorage` and this tab's `sessionStorage`, cleared whole, and the page reloads, so nothing held in memory is written back. If the browser refuses to delete the visit, nothing is cleared, the page says so, and it keeps saving. Clearing `localStorage` fires a `storage` event with no key in the app's other tabs: each ends its own saves, deletes the visit again (a save it made just before it heard), clears its `sessionStorage` and reloads

### Lenses

The app supports multiple views ("lenses") over the same transaction data:
- **spending** — default Sankey, income → expense categories
- **essentials** — groups categories into Fixed Essential / Variable Essential / Easy Cut / Discretionary
- **tax-us** — maps transactions to IRS schedules (A, C, SE, 2441, HSA)

Lenses live in `src/lib/lenses/`. Each lens remaps category strings for the Sankey (`lensChart.ts`); the budget overlay is orthogonal to lenses and only active on the spending lens. The page names them as `VIEW_LABELS` in `lenses/types.ts` says: Where it went, Needs and wants, Tax deductions.

## Key Decisions

1. **Client-side only.** No backend, no database. The only network call is the Claude API for categorization. The Anthropic SDK is lazy-loaded — it doesn't ship in the initial bundle.
2. **Privacy-first.** Bank data never touches a server we control. The Claude API call, made only when the user asks, sends each store's name (the description, stripped of identifiers), the amount, and whether money went in or out (debit/credit) only — no account numbers, balances, or PII. API key is in sessionStorage by default; localStorage only when the user opts in via "Remember my key".
3. **CSV-first, not bank-API.** Users export CSVs manually. Avoids Plaid/credentials complexity. Every bank supports CSV export.
4. **Budget from reality.** The budget generator uses actual spending patterns (median monthly for discretionary, average amount for recurring bills, CV thresholds to classify). No prescriptive targets.
5. **BSL over fully permissive.** Open for personal use and self-hosting; public competing services require permission. Converts to MIT in 2030.

## Coding Standards

### General
- Clarity over cleverness
- Explicit over implicit
- Fail fast, fail loudly
- Don't add features, error handling, or abstractions beyond what the task requires

### TypeScript
- `strict: true` — no exceptions
- No `any` — use proper types or `unknown` with type guards
- `interface` for object shapes, `type` for unions/intersections
- Named exports only, no default exports
- Barrel files (`index.ts`) only at feature boundaries

### React
- Functional components only
- Props interfaces named `{Component}Props`
- No prop drilling beyond 2 levels — use context or composition
- `useCallback`/`useMemo` only when profiling shows a need
- Keep components under ~150 lines — extract when they have distinct responsibilities

### File organization
- One component per file, filename matches component name
- Co-locate tests: `Foo.tsx` + `Foo.test.tsx`
- Core logic lives in `lib/` — pure functions, no React imports
- Hooks in `hooks/` — stateful React wrappers around lib functions
- Components in `components/` — rendering only, no business logic

### Data flow rules
- CSV parsing: `lib/parser.ts`
- Categorization: `lib/categorize.ts` (Claude API) + `lib/merchantLookup.ts` (offline pre-classification) + `lib/corrections.ts` (the user's corrections, by row and merchant, each a category and optionally a subcategory)
- Payment words before a store's name (`SQ *`, `APLPAY`, `POS DEBIT`…): `stripPaymentPrefix` in `lib/paymentPrefix.ts`, shared by the lookup, a store's correction and `normalizeVendorName` (the store's name in the table, the budget's lines and the bills)
- What's left to sort: `lib/unsorted.ts`, grouped by the merchant a store's correction is kept for. Its total is the chart's Not sorted yet node's
- The example's answers: `public/samples/sfbay-mid-career-tech-couple/answers.json`, read by `lib/exampleAnswers.ts`. `exampleAnswers.test.ts` fails if the example's CSV changes without them
- Subcategory list: `lib/taxonomy.ts`, shared by `categorize.ts` and the chart, which opens a category into it. Keep it out of `categorize.ts`, whose SDK import must stay out of the first-load bundle
- Claude model and request settings: `lib/claudeRequest.ts`, shared by categorization and the tax lens
- Budget: `lib/budget.ts` (generation) + `lib/retypeLine.ts` (changing a line's type, as Regenerate Budget would have it) + `lib/budgetStores.ts` (the store each row's line is for; one store's spellings joined by `lib/storeKey.ts`) + `lib/budget-csv.ts` (export/import) + `lib/budgetStorage.ts` (persistence) + `lib/storeTypes.ts` (the types picked for lines)
- Sankey: `lib/sankey.ts`; a view's chart: `lib/lenses/lensChart.ts`; columns moved to make room for labels: `lib/sankeyColumns.ts`; what a click on a node or flow does: `lib/sankeyClicks.ts`; the budget outlined on it: `lib/budgetOutlines.ts`
- The transaction table: `lib/transactionFilter.ts` (what's shown) + `lib/tableRows.ts` (each row as shown: store name, signed amount, date) + `lib/tableSort.ts` (the order: newest or oldest, by size whichever way the money moved, store or category A–Z or Z–A; ties newest first). A row's category there is `tableCategory` (`lib/unsorted.ts`): money in that isn't sorted is Income, as the chart counts it, and a row of $0.00 keeps the app's category, so Not sorted yet is only purchases that moved money (`isUnsortedPurchase`)
- Normalization: `lib/normalize.ts` (shared between sankey, budget, recurring detection)
- The files menu: `lib/fileSummary.ts` (each file's rows, days and notes) + `lib/fileCoverage.ts` (months an account misses, cards paid whose files aren't loaded) + `lib/people.ts` (whose)

### Testing
- Unit tests required for all `lib/` modules
- `sample-data.test.ts` runs the app's reader and parser against the five top-level CSVs in `sample-data/`, and `formats.test.ts` against the layouts in `sample-data/formats/` — keep them passing
- Test files live alongside source: `foo.ts` → `foo.test.ts`
- No mocking the parser or categorization cache in unit tests — they're fast enough to run real

### Security
- Never log raw bank data. Never persist raw CSV rows
- Parsed transactions, with the balances, account and card numbers and card member names dedupe needs, are kept only in this browser's IndexedDB on the user's device, for their next visit (`lib/savedVisit.ts`): never sent anywhere, and cleared by **Forget this visit**
- `console.debug` calls in `categorize.ts` are DEV-only (`import.meta.env.DEV` guard)
- Claude API key: sessionStorage by default; localStorage only via the explicit "Remember my key" opt-in (`src/lib/apiKey.ts`)
- CSP is set in `index.html` — don't weaken it
- CSV exports sanitize formula injection prefixes (`=`, `+`, `-`, `@`)
- No telemetry, no analytics, no tracking

### CSS
- Single global stylesheet: `src/styles/global.css`
- Dark theme only (light mode is a tracked issue)
- Colors are the custom properties in the `:root` block at the top of global.css: use `var(--name)`. A new color gets a name there, never a raw hex value further down
- No CSS Modules, no Tailwind

## Credentials

GitHub PATs, AWS tokens, Cloudflare keys, and similar credentials referenced by this project live at `~/.claude/pats/` on the Mac Mini (gitignored). Some entries are symlinks to the canonical tool locations.

## Branch protection & merge rules

`main` is protected — uniform across all cyrus-is / FiniteHQ repos:

- **Force-push and deletion are blocked, enforced even for admins.** Rewriting `main` requires manually deleting the protection first — intentionally painful; reconsider before doing it.
- **Linear history required** — no merge commits into `main`. Land PRs via **squash** or **rebase** only.
- **No required reviews while solo** — commit directly to `main`. When a real second contributor joins *this* repo, turn required reviews on for it.

Engineering standards: see [ENGINEERING.md](ENGINEERING.md) — binding for agents.
