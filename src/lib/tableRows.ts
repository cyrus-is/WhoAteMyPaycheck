import type { Transaction } from './types'
import { decodeEntities } from './htmlEntities'
import { formatMoney } from './money'
import { rangeLabel } from './dateRange'
import { localIso } from './spending'
import { isUnsortedPurchase, storeName, tableCategory } from './unsorted'

/** A transaction as the transaction table lists it */
export interface TableRow {
  tx: Transaction
  /** The store's name, as the Sort screen shows it: "Whole Foods" */
  store: string
  /** The bank's own line, HTML entities decoded; '' when it says no more than the store's name */
  bank: string
  /** "Mar 31", with the year when the rows listed aren't all of one: "Mar 31, 2025" */
  date: string
  /** Money out with a minus sign and money in with a plus: −$26.75, +$3,225.00 */
  amount: string
  /** The category it shows under (tableCategory): the user's correction, or the app's */
  category: string
  /** A purchase no one has sorted yet, so its category is still to choose. Money in that isn't sorted is Income */
  unsorted: boolean
  /** The app's subcategory; '' once the row is corrected, as it belonged to the app's category */
  subcategory: string
}

/**
 * The rows as the transaction table lists them: newest first, rows of one day in the order given.
 * A day leaves its year out when every row listed is of that one year.
 */
export function tableRows(rows: Transaction[], overrides: Record<string, string>): TableRow[] {
  const sorted = [...rows].sort((a, b) => b.date.getTime() - a.date.getTime())
  const years = new Set(sorted.map((tx) => String(tx.date.getFullYear())))
  const knownYear = years.size === 1 ? [...years][0] : undefined
  return sorted.map((tx) => {
    const day = localIso(tx.date)
    const category = tableCategory(tx, overrides)
    const override = overrides[tx.id]
    const store = storeName(tx)
    const bank = decodeEntities(tx.description).trim()
    return {
      tx,
      store,
      bank: sameWords(bank, store) ? '' : bank,
      date: rangeLabel(day, day, knownYear),
      amount: formatMoney(tx.type === 'credit' ? tx.amount : -tx.amount, { cents: true, signed: true }),
      category,
      unsorted: isUnsortedPurchase(tx, overrides),
      subcategory: override === undefined || override === tx.category ? tx.subcategory : '',
    }
  })
}

/** Whether two names are the same words, whatever their case and spacing: "NETFLIX" and "Netflix" */
function sameWords(a: string, b: string): boolean {
  const words = (text: string) => text.toLowerCase().split(/\s+/).filter(Boolean).join(' ')
  return words(a) === words(b)
}
