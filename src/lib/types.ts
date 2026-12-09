/** A single transaction normalized from any bank CSV */
export interface Transaction {
  id: string
  date: Date
  description: string
  amount: number      // always positive; `type` says which way the money moved
  type: 'debit' | 'credit'
  category: string
  subcategory: string
  sourceFile: string
  /** Bank-provided category label, when the source CSV carries one (e.g. Chase's or
   *  Monzo's "Category" column) — raw bank vocabulary, not yet mapped to our taxonomy.
   *  See lib/bankCategory.ts. */
  bankCategory?: string
  /** The values of the export's columns that tell two otherwise identical rows apart, in column
   *  order, when it has any (a posting date beside the transaction date, a running balance, a
   *  reference number, the card or account); a value is blank where the row has none (a pending
   *  row's balance). See parser.ts IDENTITY_PATTERNS and lib/dedupe.ts. */
  identity?: string[]
  /** The running balance after this row, in cents, when the export has one and the row shows it;
   *  lib/dedupe.ts uses it to tell whether two exports are of one account */
  balanceCents?: number
  /** A brokerage trade (a row with a quantity): money moved between cash and holdings, a transfer */
  trade?: true
  /** Set when this transaction's category/subcategory was assigned by the bank-category
   *  harvester (lib/bankCategory.ts) rather than the merchant dictionary, cache, or
   *  Claude — those layers don't tag a source yet. */
  source?: 'bank'
  /** Set while lib/classifyOffline.ts holds this row as a detected Transfer: the
   *  classification it had before, restored if a later file change breaks its pair. */
  beforeTransfer?: Pick<Transaction, 'category' | 'subcategory' | 'source'>
  /** The account this row's file is an export of (lib/dedupe.ts): the name of the earliest-loaded
   *  file from the same account. Set by lib/classifyOffline.ts; until then, sourceFile stands in. */
  account?: string
  /** Whose card the row is on, when the export says: a card member's name in capitals, or the
   *  card's last four digits ("Card ending 1234"). lib/people.ts takes it as the row's person until
   *  the user names one. Never sent to Claude. */
  holder?: string
  /** Set by lib/classifyOffline.ts when an earlier-loaded export of the same account already holds
   *  this row: the id of that row (its twin), whose classification it mirrors. It is left out of
   *  every total, and counts again if that export is removed. */
  duplicateOf?: string
}

/** A CSV file that has been loaded and parsed into raw rows */
export interface LoadedFile {
  id: string
  name: string
  rawHeaders: string[]
  /** Present only when format detection failed (shown in RawTable). Dropped after successful parse. */
  rawRows?: Record<string, string>[]
  transactions: Transaction[]
  /** Number of rows skipped: their date or amount couldn't be read, or a row with an amount had no description */
  skippedRows?: number
  /** Why the file couldn't be read (no date, description or amount column; no rows), when it couldn't */
  parseError?: string
}

export type Category =
  | 'Income'
  | 'Housing'
  | 'Childcare'
  | 'Education'
  | 'Groceries'
  | 'Dining'
  | 'Transport'
  | 'Travel'
  | 'Shopping'
  | 'Entertainment'
  | 'Health'
  | 'Subscriptions'
  | 'Transfer'
  | 'Other'

export const CATEGORIES: Category[] = [
  'Income',
  'Housing',
  'Childcare',
  'Education',
  'Groceries',
  'Dining',
  'Transport',
  'Travel',
  'Shopping',
  'Entertainment',
  'Health',
  'Subscriptions',
  'Transfer',
  'Other',
]

/**
 * All categories that represent spending (not income or transfers).
 * Used to distinguish refunds from income on the Sankey and to scope budget generation.
 */
// Typed as Set<string> so callers can use .has(tx.category) without casting
export const EXPENSE_CATEGORIES: Set<string> = new Set<Category>([
  'Housing', 'Childcare', 'Education', 'Groceries', 'Dining',
  'Transport', 'Travel', 'Shopping', 'Entertainment', 'Health',
  'Subscriptions', 'Other',
])
