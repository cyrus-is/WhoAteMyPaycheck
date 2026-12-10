<img src="public/logo.svg" alt="" width="96" height="96" />

# WhoAteMyPaycheck

Drag-drop your bank CSVs, see where your money went.

Export CSVs from your banks and credit cards, drop them in, and get an interactive Sankey diagram of your income and spending — no account linking, no sign-up, no data leaving your browser.

![What came in, went out and is left over, over a Sankey diagram of income flowing into spending categories](public/images/auto-categorize.png)

---

## How it works

1. **Export CSVs** from your bank(s) — Chase, BofA, Amex, Monzo, credit unions, most others work out of the box. [whoatemypaycheck.com/bank-files](https://whoatemypaycheck.com/bank-files) shows where to find the download
2. **Drop them in** — the app auto-detects each bank's column layout, date format, and amount convention
3. **Sort** — most transactions sort themselves into spending categories as they load; pick a category for each store the app doesn't know, or let Claude sort the rest with your own API key
4. **Explore** — interactive Sankey diagram shows income → spending flow; hover any category for a top-5 vendor breakdown; filter by date range

The app handles multi-file uploads (checking + credit card + savings in one go), detects transfers between your own accounts so they don't inflate your totals, and flags month-over-month spending anomalies automatically.

---

## What you can do with it

### Where it went

The main view maps every dollar from income sources through to spending categories, under three numbers: what came in, what went out and what's left over. Click a category, or the flow into it, to see its subcategories, or, in Needs and wants and Tax deductions, a group to see the categories in it; **Expand all** shows every category's subcategories at once. A click on a flow or a node also lists its transactions in the table below the chart. On a phone, Where it went comes in two pages you swipe between: what came in and went out, by category, and what's in each category.

The period button above the chart picks the days shown: all time, the last year, the last 3 months, the last month, or any days from **From** to **To**. **Categories** lets you take large fixed costs (rent, mortgage) off the chart to zoom in on discretionary spending; the three numbers still count them.

![The views, the period and Categories over the chart, with Housing opened into its parts](public/images/auto-categorize.png)

### Transaction table

Under the chart, the **Transactions** tab lists every transaction with its date, the store's name over the bank's line for it, its category and subcategory, and the amount, next to **Bills and subscriptions**, the payments that repeat, and **Budget**. You can override any category from the dropdown — corrections are reflected immediately in the Sankey. A purchase not sorted yet asks you to choose a category, and **Not sorted yet (N)** lists only those.

Corrections are kept in this browser: the same row gets your category again when you load that export (or an overlapping one) on a later visit. After correcting a row, **Apply to N more from *merchant*** gives every transaction from that merchant the same category, now and in later visits, until you forget it. Corrected rows aren't sent to Claude.

![Transaction table: each store's name over its bank line, its category and subcategory, and the amount](public/images/imported-transactions.png)

### Whose spending

In the files menu at the top of the page, each file has a **Whose** choice: a name you've already used, Shared for a joint account, **Someone else…** to type a new name, or Not set. An export that names several cards, such as an authorized user's charges on the primary's card statement, has one for each card, and starts with each card member's name. A second export of an account already listed says **Same account as** that file, since the name is the account's. Once two people are named, **Whose spending**, in the row above the chart, shows one person's rows in every view: the Sankey, the three numbers, the transaction table, insights, bills and subscriptions, and Tax deductions. The budget covers everyone, so it's hidden while one person is shown. Names are kept with your visit.

### What's missing from your files

The files menu also says what to look at, counted on the files button as "N to check": rows it couldn't read, a month an account has no transactions for while the other files cover it, and a credit card your checking account pays whose own file isn't loaded ("chase-checking.csv paid $4,210 in 3 payments to an American Express card that isn't here"). Without that card's file, what was bought with it shows only as the payments.

### Budget vs actual

In the **Budget** tab, under any categories whose spending stands out from your usual, generate a budget from your actual spending history — the app detects fixed recurring items (rent, Netflix), variable predictable bills (utilities), and discretionary categories (dining, shopping). Compare against actuals with per-month averages and ↑↓ sentiment indicators.

![Budget vs actual comparison table with avg/month column](public/images/auto-budget.png)

### Tax deductions (US)

Switch to Tax deductions to see your spending organized by IRS area: Schedule A itemized deductions, Schedule C business expenses, Form 2441 dependent care, HSA-eligible medical, and non-deductible. Under the chart are the deductible total and **Export for CPA**, which saves a CSV sorted by tax area to share with your accountant.

![Tax deductions Sankey by tax area, with the deductible total and Export for CPA](public/images/us-tax-view.png)

### Needs and wants

See your spending bucketed into fixed essentials (housing, healthcare), variable essentials (groceries, transport), easy cuts (subscriptions, dining), and discretionary — a quick read on where the flexibility is.

![Needs and wants showing fixed vs discretionary spending, with Easy Cut opened into its categories](public/images/essentials-view.png)

### Tax transaction review

Tax deductions flags transactions that could fit multiple IRS categories for your review. Pick the right classification for each — the Sankey and export update immediately.

![Tax transaction review panel with what each tax area covers and the flagged items](public/images/transaction-editing.png)

---

## Privacy

**Your bank data never leaves your browser.**

- All CSV parsing and processing runs locally in the page
- The only outbound network call, made only when you ask for it, is to the Claude API: to sort what the app couldn't, or for Tax deductions
- That call sends each store's name, the amount, and whether money went in or out — **account numbers and cardholder names are never sent**
- Your Claude API key is stored only in your browser — in `sessionStorage` by default (cleared when you close the tab), or in `localStorage` if you check "Remember my key" (kept on this device until you clear it). It is never sent anywhere except Anthropic's API. **Forget my key**, in the files menu at the top of the page, forgets it, and nothing else
- Your category corrections are kept in this browser's `localStorage` under hashed keys, so no description, amount or date is stored readable. **Forget all** in the transaction table clears them
- Your visit is kept in this browser's IndexedDB, on this device, so the page opens on it next time: the files you loaded, their transactions as read, their categories, the names you gave accounts and cards, and Claude's answers for Tax deductions. The transactions include any balances, account or card numbers and card member names the export has, which the app uses to recognize the same rows in a later export. None of it is sent anywhere. Raw CSV rows, files that couldn't be read and the sample data aren't kept. **Forget this visit**, in the files menu at the top of the page, clears it, along with the answers Claude gave in that tab, as does clearing this site's data in your browser; your corrections and budget stay. Another tab still open on a visit you forgot, or one another tab has since saved over, doesn't save it again: it says so until you reload it. **Delete my data**, beside it, deletes everything the app keeps in this browser: the visit, your corrections, your budget, the categories you hid, the answers Claude gave and your API key, remembered or not. Any other tab open on the app reloads empty. After you forget a visit, the welcome screen offers it too, while anything else is kept. On a shared computer, delete your data before you leave
- No analytics, no telemetry, no server of any kind

This is the core design constraint, not an afterthought. The reason the app exists is that connecting real bank credentials to a third party is a significant trust ask. CSV export sidesteps that entirely.

### What goes to the Claude API

When you choose **Sort the N with Claude**, the app sends batches of transactions in this shape:

```json
[
  { "id": "tx-42", "description": "WHOLEFDS MKT #10", "amount": 47.82, "type": "debit" },
  { "id": "tx-43", "description": "SHELL OIL 57442",  "amount": 62.10, "type": "debit" }
]
```

No dates. No account numbers. Claude reads the store's name, the amount, and whether money went out (`debit`) or came in (`credit`), and returns a category. Tax deductions sends the same, for every transaction.

---

## Getting started

You don't need an API key. The app sorts most transactions on its own, and you can pick a category for each store it doesn't know. A Claude API key is optional: with one, Claude sorts only what's left, and finds the deductions in **Tax deductions**. You add it on the Sort screen, or in Tax deductions. Make one in Anthropic's console at [platform.claude.com](https://platform.claude.com); [whoatemypaycheck.com/api-key](https://whoatemypaycheck.com/api-key) walks through making one, setting a spend limit, and checking that your data isn't used for training. Claude Sonnet 5.5 sorts them, at about 45¢ per 1,000 transactions it sees. That figure is the same rough estimate the app shows before anything is sent (about 70 tokens in and 30 out per transaction), not a measured bill. Merchants the app recognizes offline, and rows Claude has already sorted this session, never reach Claude. Tax deductions sends every transaction once, at about the same rate.

1. Open the app and drop your bank and card CSV files onto the page, or choose them. You can add several at once. The app sorts most transactions on its own, with no key
2. What the app couldn't sort shows as **Not sorted yet**. Choose **Sort them**, and pick a category for each store: it applies to every purchase there, now and next time. Or let Claude sort them with your own API key: choose **I have a key**, paste it, then **Sort the N with Claude**. The key is kept for that tab until you close it, or in your browser if you tick **Remember my key**
3. Use the date range buttons to filter by period; hover expense nodes for vendor breakdowns
4. Come back later: the page opens on what you loaded, kept in this browser. **Forget this visit**, in the files menu, clears it and keeps your corrections and budget; **Delete my data** deletes everything the app keeps, your key included

### Supported CSV formats

The app auto-detects format — you don't need to configure anything. Tested against:

| Bank | Date format | Amount style |
|------|-------------|--------------|
| Chase Checking | MM/DD/YYYY | Single `Amount` column, negative = credit |
| Bank of America Credit Card | MM/DD/YYYY | Positive = charge, negative = payment |
| American Express | MM/DD/YYYY | `(NNN.NN)` parenthetical = charge |
| Generic Credit Union | YYYY-MM-DD | Separate `Debit` / `Credit` columns |
| Monzo (UK) | DD/MM/YYYY | `Paid out` / `Paid in` columns, GBP |

It also reads, from synthetic files modeled on published layouts (`sample-data/formats/`):
- **summary blocks or account details above the header row**; **files with no header row** when one date column and one amount column can be told apart (otherwise the file is reported, not guessed at);
- **columns anywhere in the row**, picked by name rank (a leading `Details` column isn't taken for the description), with header names trimmed; a row with a blank description takes another description column's text;
- **dates:** `Trans. Date`, `Activity Date`, `Started Date`, year-first, dotted, compact and `15-Jan-2024`; impossible days such as month 13 are skipped and reported, not rolled over;
- **amounts:** `$(12.34)`, `12.34-`, `23.40 DR` / `23.40CR`, currency codes (`82.15 CHF`), decimal commas, `Amount (USD)`, `Value`, `Net Amount`, and an unsigned amount beside a `Debit`/`Credit` type or `Credit Debit Indicator` column;
- **sign conventions** taken from a file that marks only its credits `CR` (or only its debits `DR`), row kinds (`Sale`, `ACH_DEBIT`, `Return`), card-payment rows (`PAYMENT - THANK YOU`), or a running balance, so a lightly used card isn't flipped when its payments are worded that way;
- **declined and reverted rows** left out, and a brokerage's trades (rows with a quantity) held as transfers;
- **encodings:** Windows-1252, and UTF-16 with a byte-order mark, as well as UTF-8.

A file that can't be read says why (no date, description or amount column; no readable rows). A separate fee column (some app exports) is not added to spending.

Most other banks follow one of these patterns and will work without any configuration.

---

## Spending categories

Transactions are sorted into 13 categories:

| Category | What goes here |
|----------|---------------|
| **Groceries** | Supermarkets, warehouse stores, grocery delivery (Instacart) |
| **Dining** | Restaurants, coffee shops, food delivery apps, fast food |
| **Housing** | Rent, mortgage, utilities, internet, phone bill, renters insurance |
| **Transport** | Gas stations, rideshare trips, public transit, parking |
| **Travel** | Flights, hotels, Airbnb, vacation rentals |
| **Shopping** | Amazon, retail stores, electronics, clothing |
| **Health** | Pharmacies, doctors, dentists, gym memberships |
| **Subscriptions** | Streaming, SaaS, recurring software (Netflix, Spotify, Adobe…) |
| **Entertainment** | Bars, concerts, events, alcohol |
| **Childcare** | Daycare, babysitters, after-school programs |
| **Education** | Tuition, school fees, tutoring, books |
| **Income** | Salary, side income, interest, tax refunds |
| **Transfer** | Transfers between your own accounts (auto-detected, excluded from totals) |
| **Other** | Anything unrecognized |

You can override any category from the transaction table, for one row or for every row from a merchant.

---

## Running locally

```bash
npm install
npm run dev
```

Requires Node 20+ (CI runs 22). There's no backend — `npm run dev` is the whole stack.

```bash
npm test      # unit tests (Vitest)
npm run build # production build
npm run lint  # ESLint
```

### Sample data

`public/samples/` contains synthetic CSVs covering a full year of realistic transactions. Drop them in to test parsing and categorization without using real bank data.

---

## Self-hosting

The code is public, and free to use for yourself and to self-host (see [License](#license)). Clone the repo, run `npm install && npm run build`, and serve the `dist/` directory from any static host (S3, Vercel, Netlify, nginx — whatever you have). No backend required. Set `SITE_URL` to your site's address when building (`SITE_URL=https://example.com npm run build`), so link previews of your copy name it rather than whoatemypaycheck.com.

## License

[Business Source License 1.1](LICENSE) — free for personal use and self-hosting. Public hosted services require permission from the licensor. Converts to MIT on 2030-04-17.
