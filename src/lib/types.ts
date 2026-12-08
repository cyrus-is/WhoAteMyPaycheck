/** A single transaction normalized from any bank CSV */
export interface Transaction {
  id: string
  date: Date
  description: string
  amount: number      // positive = expense, negative = income (credit to account)
  type: 'debit' | 'credit'
  category: string
  subcategory: string
  sourceFile: string
  /** Bank-provided category label, when the source CSV carries one (e.g. Chase's or
   *  Monzo's "Category" column) — raw bank vocabulary, not yet mapped to our taxonomy.
   *  See lib/bankCategory.ts. */
  bankCategory?: string
  /** Set when this transaction's category/subcategory was assigned by the bank-category
   *  harvester (lib/bankCategory.ts) rather than the merchant dictionary, cache, or
   *  Claude — those layers don't tag a source yet. */
  source?: 'bank'
  /** Set while lib/classifyOffline.ts holds this row as a detected Transfer: the
   *  classification it had before, restored if a later file change breaks its pair. */
  beforeTransfer?: Pick<Transaction, 'category' | 'subcategory' | 'source'>
}

/** A CSV file that has been loaded and parsed into raw rows */
export interface LoadedFile {
  id: string
  name: string
  rawHeaders: string[]
  /** Present only when format detection failed (shown in RawTable). Dropped after successful parse. */
  rawRows?: Record<string, string>[]
  transactions: Transaction[]
  /** Number of rows skipped due to unparseable dates */
  skippedRows?: number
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
