import { afterAll, beforeAll, describe, it, expect, vi } from 'vitest'
import { IDBFactory } from 'fake-indexeddb'
import type { LoadedFile, Transaction } from './types'
import { NO_RANGE, PRESETS, activePreset, dataBounds, followAllTime, inOrder, inRange, presetRange, rangeLabel, shownDays } from './dateRange'
import { detectFormat, parseTransactions } from './parser'
import { parseCsvText } from './readCsv'
import { visitStore } from './savedVisit'

function tx(id: string, date: Date): Transaction {
  return { id, date, description: 'CORNER GROCER', amount: 10, type: 'debit', category: 'Groceries', subcategory: 'Supermarket', sourceFile: 'a.csv' }
}

const ids = (rows: Transaction[]) => rows.map((t) => t.id)

describe('dataBounds', () => {
  it("names the first and last days with rows, in any order, and nothing with no rows", () => {
    const rows = [tx('b', new Date(2024, 5, 15)), tx('a', new Date(2024, 0, 2)), tx('c', new Date(2024, 11, 31))]
    expect(dataBounds(rows)).toEqual({ minDate: '2024-01-02', maxDate: '2024-12-31' })
    expect(dataBounds([])).toEqual({ minDate: '', maxDate: '' })
  })
})

describe('rangeLabel', () => {
  it('names the year once for days within it, and at both ends for days across two', () => {
    expect(rangeLabel('2026-01-01', '2026-03-31')).toBe('Jan 1 to Mar 31, 2026')
    expect(rangeLabel('2025-12-01', '2026-03-31')).toBe('Dec 1, 2025 to Mar 31, 2026')
  })

  it('names one day once', () => {
    expect(rangeLabel('2026-03-31', '2026-03-31')).toBe('Mar 31, 2026')
    expect(rangeLabel('2026-03-31', '2026-03-31', '2026')).toBe('Mar 31')
  })

  it('leaves out the year the reader already has, and only that one', () => {
    expect(rangeLabel('2026-02-03', '2026-03-31', '2026')).toBe('Feb 3 to Mar 31')
    expect(rangeLabel('2024-02-03', '2024-03-31', '2026')).toBe('Feb 3 to Mar 31, 2024')
    expect(rangeLabel('2025-12-01', '2026-03-31', '2026')).toBe('Dec 1, 2025 to Mar 31, 2026')
  })
})

describe('presetRange', () => {
  it('gives All time as all of the data', () => {
    expect(presetRange('all', '2024-01-04', '2024-12-27')).toEqual({ start: '2024-01-04', end: '2024-12-27' })
  })

  it("counts whole months back from the data's last day when it ends its month", () => {
    expect(presetRange('1mo', '2024-01-01', '2024-12-31')).toEqual({ start: '2024-12-01', end: '2024-12-31' })
    expect(presetRange('3mo', '2024-01-01', '2024-12-31')).toEqual({ start: '2024-10-01', end: '2024-12-31' })
    // Twelve months, not thirteen
    expect(presetRange('year', '2024-01-01', '2024-12-31')).toEqual({ start: '2024-01-01', end: '2024-12-31' })
  })

  it('counts from the month before when the data ends partway through its month', () => {
    expect(presetRange('1mo', '2024-01-04', '2024-12-27')).toEqual({ start: '2024-11-01', end: '2024-11-30' })
    expect(presetRange('3mo', '2024-01-04', '2024-12-27')).toEqual({ start: '2024-09-01', end: '2024-11-30' })
    expect(presetRange('year', '2024-01-04', '2024-12-27')).toEqual({ start: '2023-12-01', end: '2024-11-30' })
  })

  it('crosses years, short months and leap days', () => {
    expect(presetRange('3mo', '2025-06-01', '2026-02-28')).toEqual({ start: '2025-12-01', end: '2026-02-28' })
    expect(presetRange('1mo', '2024-01-01', '2024-02-29')).toEqual({ start: '2024-02-01', end: '2024-02-29' })
    // Feb 28 doesn't end February in a leap year
    expect(presetRange('1mo', '2024-01-01', '2024-02-28')).toEqual({ start: '2024-01-01', end: '2024-01-31' })
  })
})

describe('activePreset', () => {
  it('names the preset whose days are chosen, and none for days chosen by hand', () => {
    for (const preset of PRESETS) {
      expect(activePreset(presetRange(preset, '2024-01-04', '2024-12-27'), '2024-01-04', '2024-12-27')).toBe(preset)
    }
    expect(activePreset({ start: '2024-02-03', end: '2024-03-31' }, '2024-01-04', '2024-12-27')).toBeNull()
  })

  it('names All time when a preset gives all of the data too', () => {
    // A year of data ending on Dec 31: Last year is All time
    expect(activePreset({ start: '2024-01-01', end: '2024-12-31' }, '2024-01-01', '2024-12-31')).toBe('all')
  })
})

describe('inRange', () => {
  const rows = [
    tx('before', new Date(2024, 0, 31)), tx('first', new Date(2024, 1, 1)), tx('mid', new Date(2024, 1, 14)),
    tx('last', new Date(2024, 1, 29)), tx('after', new Date(2024, 2, 1)),
  ]

  it('keeps the rows on the first and last days and between them', () => {
    expect(ids(inRange(rows, { start: '2024-02-01', end: '2024-02-29' }))).toEqual(['first', 'mid', 'last'])
    expect(ids(inRange(rows, { start: '2024-02-14', end: '2024-02-14' }))).toEqual(['mid'])
  })

  it('keeps every row while the range, or either end of it, is unset', () => {
    expect(inRange(rows, NO_RANGE)).toBe(rows)
    expect(inRange(rows, { start: '2024-02-01', end: '' })).toBe(rows)
    expect(inRange(rows, { start: '', end: '2024-02-01' })).toBe(rows)
  })
})

describe('inOrder', () => {
  it('swaps ends typed the wrong way round, and leaves the rest as it is', () => {
    expect(inOrder({ start: '2024-02-29', end: '2024-02-01' })).toEqual({ start: '2024-02-01', end: '2024-02-29' })
    const range = { start: '2024-02-01', end: '2024-02-29' }
    expect(inOrder(range)).toBe(range)
    expect(inOrder({ start: '2024-02-29', end: '' })).toEqual({ start: '2024-02-29', end: '' })
  })
})

describe('shownDays', () => {
  const rows = [tx('first', new Date(2024, 0, 31)), tx('mid', new Date(2024, 1, 14)), tx('last', new Date(2024, 2, 1))]
  const { minDate, maxDate } = dataBounds(rows)

  it.each([
    ['no range', NO_RANGE],
    ['no end', { start: '2024-02-01', end: '' }],
    ['no start', { start: '', end: '2024-02-01' }],
  ])('is all of the data, as inRange shows it, with %s', (_, range) => {
    expect(shownDays(range, minDate, maxDate)).toEqual({ start: '2024-01-31', end: '2024-03-01' })
    expect(inRange(rows, inOrder(range))).toBe(rows)
  })

  it('is the days typed, first to last, as inRange shows them once in order', () => {
    const typed = { start: '2024-02-29', end: '2024-02-01' }
    expect(shownDays(typed, minDate, maxDate)).toEqual({ start: '2024-02-01', end: '2024-02-29' })
    expect(ids(inRange(rows, inOrder(typed)))).toEqual(['mid'])
  })
})

describe('followAllTime', () => {
  const jan = { minDate: '2024-01-04', maxDate: '2024-01-27' }
  const year = { minDate: '2024-01-01', maxDate: '2024-12-31' }

  it('sets an unset range to the full span once there is data', () => {
    expect(followAllTime(NO_RANGE, { minDate: '', maxDate: '' }, jan)).toEqual({ start: '2024-01-04', end: '2024-01-27' })
  })

  it('keeps All time following the data as files are added and removed', () => {
    const allJan = { start: '2024-01-04', end: '2024-01-27' }
    expect(followAllTime(allJan, jan, year)).toEqual({ start: '2024-01-01', end: '2024-12-31' })
    expect(followAllTime({ start: '2024-01-01', end: '2024-12-31' }, year, jan)).toEqual(allJan)
  })

  it('keeps a range the user chose as they chose it', () => {
    const march = { start: '2024-03-01', end: '2024-03-31' }
    expect(followAllTime(march, year, jan)).toBe(march)
    expect(followAllTime(march, jan, year)).toBe(march)
  })

  it('goes back to the full span when the start is cleared', () => {
    expect(followAllTime({ start: '', end: '2024-03-31' }, year, year)).toEqual({ start: '2024-01-01', end: '2024-12-31' })
  })

  it('returns the range itself when it already is the full span, or there is no data', () => {
    const all = { start: '2024-01-01', end: '2024-12-31' }
    expect(followAllTime(all, year, year)).toBe(all)
    expect(followAllTime(all, year, { minDate: '', maxDate: '' })).toBe(all)
  })
})

// Each row's date is its day's local midnight, which east of UTC is the day before in UTC
describe('east of UTC', () => {
  beforeAll(() => {
    vi.stubEnv('TZ', 'Asia/Tokyo')
  })
  afterAll(() => {
    vi.unstubAllEnvs()
  })

  const csv = [
    'Date,Description,Amount',
    '01/01/2024,CORNER GROCER,-42.10',
    '06/15/2024,FUEL STOP,-30.00',
    '12/31/2024,CORNER GROCER,-18.75',
    '12/31/2024,NOODLE BAR,-12.00',
  ].join('\n')

  function parse(): Transaction[] {
    const { headers, rows } = parseCsvText(csv)
    return parseTransactions('checking.csv', rows, detectFormat(headers, rows)).transactions
  }

  it('runs in a zone east of UTC', () => {
    expect(new Date(2024, 0, 1).getTimezoneOffset()).toBe(-540)
  })

  it("names the file's first and last days, and All time keeps the rows on both", () => {
    const rows = parse()
    expect(dataBounds(rows)).toEqual({ minDate: '2024-01-01', maxDate: '2024-12-31' })
    const allTime = followAllTime(NO_RANGE, { minDate: '', maxDate: '' }, dataBounds(rows))
    expect(inRange(rows, allTime)).toHaveLength(4)
    expect(inRange(rows, { start: '2024-12-31', end: '2024-12-31' })).toHaveLength(2)
    expect(inRange(rows, { start: '2024-01-01', end: '2024-01-01' })).toHaveLength(1)
  })

  it('names the same days for a visit kept and opened again', async () => {
    const file: LoadedFile = { id: 'file-1', name: 'checking.csv', rawHeaders: ['Date', 'Description', 'Amount'], transactions: parse() }
    const factory = new IDBFactory()
    await visitStore(() => factory).save({
      files: [file], names: {}, taxResults: null, taxOverrides: {},
    })
    const rows = (await visitStore(() => factory).load()).visit!.files[0].transactions
    expect(dataBounds(rows)).toEqual({ minDate: '2024-01-01', maxDate: '2024-12-31' })
    expect(inRange(rows, { start: '2024-01-01', end: '2024-12-31' })).toHaveLength(4)
  })
})
