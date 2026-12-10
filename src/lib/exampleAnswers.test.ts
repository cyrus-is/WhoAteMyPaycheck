import { describe, it, expect, beforeAll } from 'vitest'
import { readFileSync } from 'fs'
import { resolve } from 'path'
import { decodeCsv, parseCsvText } from './readCsv'
import { detectFormat, parseTransactions } from './parser'
import { classifyOffline } from './classifyOffline'
import { loadMerchantDict } from './merchantDict'
import { isUnclassifiedDefault } from './classification'
import { mergeCategorization } from './mergeCategorization'
import { exampleCategorization, exampleTaxResults, readExampleAnswers } from './exampleAnswers'
import type { Transaction } from './types'

const FOLDER = resolve(__dirname, '../../public/samples/sfbay-mid-career-tech-couple')

/** The example's rows as the app reads them: the real reader, parser and offline layers */
function exampleRows(): Transaction[] {
  const { headers, rows } = parseCsvText(decodeCsv(new Uint8Array(readFileSync(resolve(FOLDER, 'checking.csv')))))
  const { transactions } = parseTransactions('checking.csv', rows, detectFormat(headers, rows))
  return classifyOffline([{ id: 'file-1', name: 'checking.csv', rawHeaders: headers, transactions }])[0].transactions
}

const shipped = () => JSON.parse(readFileSync(resolve(FOLDER, 'answers.json'), 'utf8')) as Record<string, Record<string, unknown>>

describe('the example and its answers, as shipped', () => {
  beforeAll(async () => {
    await loadMerchantDict()
  })

  it('answers every row the offline layers leave unsorted, so nothing shows as not sorted yet', () => {
    const rows = exampleRows()
    const answers = readExampleAnswers(shipped())
    const missing = [...new Set(rows.filter((tx) => tx.category !== 'Transfer' && isUnclassifiedDefault(tx) && !answers.categories.has(tx.description)).map((tx) => tx.description))]
    expect(missing).toEqual([])

    const [file] = mergeCategorization([{ id: 'file-1', name: 'checking.csv', rawHeaders: [], transactions: rows }], exampleCategorization(rows, answers))
    expect(file.transactions.filter(isUnclassifiedDefault)).toEqual([])
  })

  it('gives every row that is not a transfer a tax area', () => {
    const rows = exampleRows()
    const answers = readExampleAnswers(shipped())
    const missing = [...new Set(rows.filter((tx) => tx.category !== 'Transfer' && !answers.tax.has(tx.description)).map((tx) => tx.description))]
    expect(missing).toEqual([])
    expect(exampleTaxResults(rows, answers)).toHaveLength(rows.filter((tx) => tx.category !== 'Transfer').length)
  })

  it('answers only descriptions the file has, and a category only for what the offline layers leave unsorted', () => {
    const rows = exampleRows()
    const descriptions = new Set(rows.map((tx) => tx.description))
    const json = shipped()
    expect(Object.keys(json.categories).filter((d) => !descriptions.has(d))).toEqual([])
    expect(Object.keys(json.tax).filter((d) => !descriptions.has(d))).toEqual([])
    // An answer for a store the offline layers know would never be used
    const unsorted = new Set(rows.filter(isUnclassifiedDefault).map((tx) => tx.description))
    expect(Object.keys(json.categories).filter((d) => !unsorted.has(d))).toEqual([])
  })
})

describe('readExampleAnswers', () => {
  const good = { format: 1, categories: { 'ZQXV CAFE': ['Dining', 'Coffee Shop'], 'ZQXV CLUB': ['Entertainment', 'Entertainment'] }, tax: { 'ZQXV CAFE': ['non-deductible', false] } }

  it('reads categories, subcategories from the fixed list or the category itself, and tax areas', () => {
    const answers = readExampleAnswers(good)
    expect(answers.categories.get('ZQXV CAFE')).toEqual({ category: 'Dining', subcategory: 'Coffee Shop' })
    expect(answers.categories.get('ZQXV CLUB')).toEqual({ category: 'Entertainment', subcategory: 'Entertainment' })
    expect(answers.tax.get('ZQXV CAFE')).toEqual({ taxArea: 'non-deductible', ambiguous: false })
  })

  it('refuses another format, and any category, subcategory or tax area the app does not have', () => {
    for (const bad of [
      null,
      { ...good, format: 2 },
      { ...good, categories: [] },
      { ...good, categories: { 'ZQXV CAFE': ['Pets', 'Grooming'] } },
      { ...good, categories: { 'ZQXV CAFE': ['Dining', 'Sushi'] } },
      { ...good, categories: { 'ZQXV CAFE': ['Dining', 'coffee shop'] } },
      { ...good, categories: { 'ZQXV CAFE': 'Dining' } },
      { ...good, tax: { 'ZQXV CAFE': ['schedule-z', false] } },
      { ...good, tax: { 'ZQXV CAFE': ['schedule-a', 'no'] } },
    ]) {
      expect(() => readExampleAnswers(bad)).toThrow()
    }
  })
})

describe('the answers, applied to rows', () => {
  const row = (id: string, description: string, fields: Partial<Transaction> = {}): Transaction => ({
    id, date: new Date(2026, 0, 5), description, amount: 20, type: 'debit', category: 'Other', subcategory: '', sourceFile: 'x.csv', ...fields,
  })
  const answers = readExampleAnswers({
    format: 1,
    categories: { 'ZQXV CAFE': ['Dining', 'Coffee Shop'], 'ZQXV TRANSFER': ['Shopping', 'Online Retail'] },
    tax: { 'ZQXV CAFE': ['non-deductible', true], 'ZQXV CLINIC': ['hsa-medical', false] },
  })

  it('answers only rows left unsorted, not ones a layer sorted or one held as a transfer', () => {
    const rows = [
      row('a', 'ZQXV CAFE'),
      row('b', 'ZQXV CAFE', { category: 'Dining', subcategory: 'Restaurant' }),
      row('c', 'ZQXV TRANSFER', { category: 'Transfer', beforeTransfer: { category: 'Other', subcategory: '', source: undefined } }),
      row('d', 'ZQXV CLINIC'),
    ]
    expect(exampleCategorization(rows, answers)).toEqual([{ id: 'a', category: 'Dining', subcategory: 'Coffee Shop' }])
  })

  it('gives each row the file answers its tax area, flagged as the file says', () => {
    expect(exampleTaxResults([row('a', 'ZQXV CAFE'), row('d', 'ZQXV CLINIC'), row('e', 'ZQXV KIOSK')], answers)).toEqual([
      { id: 'a', taxArea: 'non-deductible', ambiguous: true },
      { id: 'd', taxArea: 'hsa-medical', ambiguous: false },
    ])
  })
})
