import type { Transaction } from './types'
import { CATEGORIES } from './types'
import type { TaxArea, TaxResult } from './lenses/types'
import { TAX_AREAS } from './lenses/types'
import type { CategorizationAnswer } from './mergeCategorization'
import { isUnclassifiedDefault } from './classification'
import { normalizeSubcategory } from './taxonomy'

/**
 * The example's own answers, shipped beside its file (public/samples/…/answers.json), so it shows
 * whole with no key: a category for each store the offline layers don't know, and a tax area for
 * every row. Each is by the description as the parser reads it.
 */
export interface ExampleAnswers {
  categories: Map<string, { category: string; subcategory: string }>
  tax: Map<string, { taxArea: TaxArea; ambiguous: boolean }>
}

/** The file's format: one this version doesn't know is refused */
const FORMAT = 1
const AREAS: ReadonlySet<string> = new Set(TAX_AREAS.map((a) => a.id))
const isCategory = (value: unknown): value is string => typeof value === 'string' && (CATEGORIES as string[]).includes(value)

/**
 * The answers a file holds. Throws, naming the first it can't take, for a file of another format,
 * a category or tax area the app doesn't have, or a subcategory off the category's fixed list
 * (its own name stands for the rest, as normalizeSubcategory gives it).
 */
export function readExampleAnswers(json: unknown): ExampleAnswers {
  if (!isRecord(json) || json.format !== FORMAT || !isRecord(json.categories) || !isRecord(json.tax)) {
    throw new Error("The example's answers aren't in a format this version reads")
  }
  const categories: ExampleAnswers['categories'] = new Map()
  for (const [description, answer] of Object.entries(json.categories)) {
    const [category, subcategory] = Array.isArray(answer) ? answer : []
    if (!isCategory(category) || typeof subcategory !== 'string' || normalizeSubcategory(category, subcategory) !== subcategory) {
      throw new Error(`The example's answer for ${description} isn't a category and subcategory the app has`)
    }
    categories.set(description, { category, subcategory })
  }
  const tax: ExampleAnswers['tax'] = new Map()
  for (const [description, answer] of Object.entries(json.tax)) {
    const [taxArea, ambiguous] = Array.isArray(answer) ? answer : []
    if (typeof taxArea !== 'string' || !AREAS.has(taxArea) || typeof ambiguous !== 'boolean') {
      throw new Error(`The example's tax answer for ${description} isn't a tax area the app has`)
    }
    tax.set(description, { taxArea: taxArea as TaxArea, ambiguous })
  }
  return { categories, tax }
}

/**
 * The category answers for the rows the offline layers left unsorted, as Claude's would be: a row
 * they sorted, or one held as a transfer, keeps what it has
 */
export function exampleCategorization(rows: Transaction[], answers: ExampleAnswers): CategorizationAnswer[] {
  return rows.flatMap((tx) => {
    const answer = tx.category === 'Transfer' || !isUnclassifiedDefault(tx) ? undefined : answers.categories.get(tx.description)
    return answer ? [{ id: tx.id, ...answer }] : []
  })
}

/** The tax lens's answers for the rows, as Claude's would be: one for each row the file answers */
export function exampleTaxResults(rows: Transaction[], answers: ExampleAnswers): TaxResult[] {
  return rows.flatMap((tx) => {
    const answer = answers.tax.get(tx.description)
    return answer ? [{ id: tx.id, ...answer }] : []
  })
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
