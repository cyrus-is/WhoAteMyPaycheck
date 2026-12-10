import type { Transaction } from './types'
import { decodeEntities } from './htmlEntities'
import { formatMoney } from './money'
import { rangeLabel } from './dateRange'
import { localIso } from './spending'
import { isUnsortedPurchase, storeName, tableCategory } from './unsorted'
import { displaySubcategory } from './classification'
import { normalizeSubcategory, subcategoriesOf } from './taxonomy'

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
  /**
   * The parts its category can be split into, to pick from (subcategoriesOf), and after them the
   * app's own words for its part where they're off that list (a bank's own "Misc"), while it is in
   * the app's category, so they can be picked again; none for a category with no parts, or a row
   * not sorted yet
   */
  parts: string[]
  /**
   * The part it shows under, as the list names it: the user's pick, else the app's
   * (displaySubcategory); '' for none, which the chart draws under the category's own name
   */
  part: string
}

/**
 * The rows as the transaction table lists them: newest first, rows of one day in the order given.
 * A day leaves its year out when every row listed is of that one year. `subcategories` are the ones
 * picked with corrections, by row id.
 */
export function tableRows(rows: Transaction[], overrides: Record<string, string>, subcategories: Record<string, string> = {}): TableRow[] {
  const sorted = [...rows].sort((a, b) => b.date.getTime() - a.date.getTime())
  const years = new Set(sorted.map((tx) => String(tx.date.getFullYear())))
  const knownYear = years.size === 1 ? [...years][0] : undefined
  return sorted.map((tx) => {
    const day = localIso(tx.date)
    const category = tableCategory(tx, overrides)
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
      ...partsOf(tx, category, displaySubcategory(tx, category, subcategories)),
    }
  })
}

/** Words for a category's part that aren't one of its parts, nor none, nor the category's own name */
function offList(category: string, words: string): boolean {
  return words !== '' && words.toLowerCase() !== category.toLowerCase() && normalizeSubcategory(category, words) === category
}

/**
 * A row's parts to pick from in `category`, and the one it shows (`shown`) as the list names it.
 * None, the category's own name or words off the list all fold into the category's name in the
 * chart: none of them is a part, but the app's words off the list stay among the choices while the
 * row is in the app's category, the only one it shows them in (appSubcategory)
 */
function partsOf(tx: Transaction, category: string, shown: string): Pick<TableRow, 'parts' | 'part'> {
  const listed = subcategoriesOf(category)
  if (listed.length === 0) return { parts: listed, part: '' }
  const parts = category === tx.category && offList(category, tx.subcategory) ? [...listed, tx.subcategory] : listed
  if (offList(category, shown)) return { parts: parts.includes(shown) ? parts : [...parts, shown], part: shown }
  const named = normalizeSubcategory(category, shown || category)
  return { parts, part: named === category ? '' : named }
}

/** Whether two names are the same words, whatever their case and spacing: "NETFLIX" and "Netflix" */
function sameWords(a: string, b: string): boolean {
  const words = (text: string) => text.toLowerCase().split(/\s+/).filter(Boolean).join(' ')
  return words(a) === words(b)
}
