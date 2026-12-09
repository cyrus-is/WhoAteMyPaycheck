import { describe, it, expect } from 'vitest'
import { detectAnomalies, monthsInRange } from './anomaly'
import type { Transaction } from './types'

let seq = 0
function tx(fields: Partial<Transaction> & { date: Date }): Transaction {
  return {
    id: `a-${++seq}`,
    description: `STORE ${seq}`,
    amount: 100,
    type: 'debit',
    category: 'Shopping',
    subcategory: 'General',
    sourceFile: 'a.csv',
    ...fields,
  }
}

const day = (y: number, m: number, d: number) => new Date(y, m - 1, d)
const month = (m: number, d = 15) => day(2024, m, d)
/** Rows that set a file's span without spending: income on its first and last day. */
const span = (sourceFile: string, from: Date, to: Date) =>
  [from, to].map((date) => tx({ date, sourceFile, type: 'credit', category: 'Income', subcategory: 'Salary', amount: 1 }))

describe('monthsInRange', () => {
  it('counts both ends of the range, and no extra day', () => {
    expect(monthsInRange('2024-01-01', '2024-01-31')).toBeCloseTo(31 / 30.44, 10)
    expect(monthsInRange('2024-01-15', '2024-01-15')).toBeCloseTo(1 / 30.44, 10)
  })
})

describe('detectAnomalies', () => {
  it('takes a refund away from spending, not adds it', () => {
    const history = [tx({ date: month(1) }), tx({ date: month(2) })]
    const current = [tx({ date: month(3) }), tx({ date: month(3, 20), type: 'credit', amount: 100 })]
    const all = [...history, ...current]
    const result = detectAnomalies(all, current, { start: '2024-03-01', end: '2024-03-31' }, {})
    const shopping = result.find((r) => r.category === 'Shopping')
    // Net spending in March is 0: a drop, not a rise to 200
    expect(shopping?.direction).toBe('below')
    expect(shopping?.currentPerMonth).toBe(0)
  })

  it('counts refunds larger than the period’s spending as nothing spent, not a negative amount', () => {
    const all = [
      ...span('a.csv', month(1, 1), month(3, 31)),
      tx({ date: month(1) }), tx({ date: month(2) }),
      tx({ date: month(3, 5), amount: 50 }), tx({ date: month(3, 9), type: 'credit', amount: 400 }),
    ]
    const march = all.filter((t) => t.date.getMonth() === 2)
    const shopping = detectAnomalies(all, march, { start: '2024-03-01', end: '2024-03-31' }, {}).find((r) => r.category === 'Shopping')
    expect(shopping?.currentPerMonth).toBe(0)
    expect(shopping?.direction).toBe('below')
  })

  it('keeps a category whose history a refund would net below zero', () => {
    // A return in the first month, for something bought before the export starts
    const all = [
      ...span('a.csv', month(1, 1), month(4, 30)),
      tx({ date: month(1), type: 'credit', amount: 1000 }),
      tx({ date: month(2) }), tx({ date: month(3) }), tx({ date: month(4), amount: 400 }),
    ]
    const april = all.filter((t) => t.date.getMonth() === 3)
    const shopping = detectAnomalies(all, april, { start: '2024-04-01', end: '2024-04-30' }, {}).find((r) => r.category === 'Shopping')
    expect(shopping?.direction).toBe('above')
  })

  it('does not dilute the current period with months the data does not reach', () => {
    const all = [
      ...span('a.csv', month(1, 1), month(3, 31)),
      ...[1, 2, 3].map((m) => tx({ date: month(m), category: 'Groceries', amount: 400 })),
    ]
    // A range from last April through February, over data from January: the rate is over
    // January–February, not eleven months
    const janFeb = all.filter((t) => t.date.getMonth() < 2)
    expect(detectAnomalies(all, janFeb, { start: '2023-04-01', end: '2024-02-29' }, {})).toEqual([])
  })

  it('compares nothing when the range covers all of the data', () => {
    // Three months touched in a month of data: dividing the history by months touched against a
    // one-month range would call the whole history three times its own average
    const all = [tx({ date: month(1, 31), amount: 300 }), tx({ date: month(2), amount: 300 }), tx({ date: month(3, 1), amount: 300 })]
    expect(detectAnomalies(all, all, { start: '2024-01-31', end: '2024-03-01' }, {})).toEqual([])
  })

  it('does not flag a monthly bill in a month of an export that starts and ends mid-month', () => {
    // An export from Sep 9 to Dec 8, rent on the 1st
    const all = [
      ...span('a.csv', day(2024, 9, 9), day(2024, 12, 8)),
      ...[10, 11, 12].map((m) => tx({ date: day(2024, m, 1), category: 'Housing', amount: 1500 })),
      ...[9, 10, 11, 12].map((m) => tx({ date: day(2024, m, m === 9 ? 9 : 8), category: 'Groceries', amount: 300 })),
    ]
    const nov = all.filter((t) => t.date.getMonth() === 10)
    expect(detectAnomalies(all, nov, { start: '2024-11-01', end: '2024-11-30' }, {}).map((r) => r.category)).not.toContain('Housing')
    // The whole history compared with itself is no change at all
    expect(detectAnomalies(all, all, { start: '2024-09-09', end: '2024-12-08' }, {})).toEqual([])
  })

  it('does not dilute a category on a shorter file with a longer file’s months', () => {
    const all = [
      ...span('checking.csv', day(2024, 1, 1), day(2024, 12, 31)),
      ...Array.from({ length: 12 }, (_, i) => tx({ date: day(2024, i + 1, 1), sourceFile: 'checking.csv', category: 'Housing', amount: 1500 })),
      ...span('card.csv', day(2024, 10, 1), day(2024, 12, 31)),
      ...[10, 11, 12].map((m) => tx({ date: day(2024, m, 12), sourceFile: 'card.csv', category: 'Dining', amount: 300 })),
    ]
    const nov = all.filter((t) => t.date.getMonth() === 10)
    expect(detectAnomalies(all, nov, { start: '2024-11-01', end: '2024-11-30' }, {})).toEqual([])
  })

  it('does not scale up a month in which one file ends early', () => {
    // Checking exported through Dec 15, the card through Dec 31
    const all = [
      ...span('checking.csv', day(2024, 1, 1), day(2024, 12, 15)),
      ...Array.from({ length: 12 }, (_, i) => tx({ date: day(2024, i + 1, 1), sourceFile: 'checking.csv', category: 'Housing', amount: 1500 })),
      ...span('card.csv', day(2024, 1, 1), day(2024, 12, 31)),
      ...Array.from({ length: 12 }, (_, i) => tx({ date: day(2024, i + 1, 5), sourceFile: 'card.csv', category: 'Subscriptions', amount: 15.49 })),
    ]
    const dec = all.filter((t) => t.date.getMonth() === 11)
    expect(detectAnomalies(all, dec, { start: '2024-12-01', end: '2024-12-31' }, {})).toEqual([])
  })

  it('flags a steady category in no month of a six-month export that starts and ends mid-month', () => {
    const all = [
      ...span('a.csv', day(2024, 6, 3), day(2024, 12, 3)),
      ...[6, 7, 8, 9, 10, 11, 12].flatMap((m) => [3, 10, 17, 24, 31]
        .map((d) => day(2024, m, d))
        .filter((date) => date.getMonth() === m - 1 && date >= day(2024, 6, 3) && date <= day(2024, 12, 3))
        .map((date) => tx({ date, category: 'Groceries', amount: 100 }))),
    ]
    for (const m of [7, 8, 9, 10, 11]) {
      const end = new Date(2024, m, 0).getDate()
      const inMonth = all.filter((t) => t.date.getMonth() === m - 1)
      const range = { start: `2024-${String(m).padStart(2, '0')}-01`, end: `2024-${String(m).padStart(2, '0')}-${end}` }
      expect(detectAnomalies(all, inMonth, range, {}).map((r) => r.category)).not.toContain('Groceries')
    }
  })

  it('leaves the part-covered first and last months out of the average', () => {
    // Weekly groceries in an export from Sep 9 to Dec 8: September and December hold part-months
    const all = [...span('a.csv', day(2024, 9, 9), day(2024, 12, 8))]
    for (let d = day(2024, 9, 14); d <= day(2024, 12, 8); d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 7)) {
      all.push(tx({ date: d, category: 'Groceries', amount: 100 }))
    }
    const nov = all.filter((t) => t.date.getMonth() === 10)
    expect(detectAnomalies(all, nov, { start: '2024-11-01', end: '2024-11-30' }, {})).toEqual([])
  })

  it('compares nothing when the range covers all of the data and runs past it', () => {
    // An All time range left in place after a later-ending file was removed
    const all = [
      ...span('a.csv', day(2024, 1, 1), day(2024, 6, 10)),
      ...[1, 2, 3, 4, 5, 6].map((m) => tx({ date: day(2024, m, 1), category: 'Housing', amount: 1500 })),
    ]
    expect(detectAnomalies(all, all, { start: '2024-01-01', end: '2024-09-30' }, {})).toEqual([])
  })

  it('does not scale up the last few days when the data ends inside the range', () => {
    const all = [
      ...span('a.csv', day(2024, 1, 1), day(2024, 6, 10)),
      ...[1, 2, 3, 4, 5, 6].map((m) => tx({ date: day(2024, m, 1), category: 'Housing', amount: 2000 })),
    ]
    const june = all.filter((t) => t.date.getMonth() === 5)
    expect(detectAnomalies(all, june, { start: '2024-06-01', end: '2024-06-30' }, {})).toEqual([])
  })

  it('leaves out a change under the dollar floor, and flags the same change above it', () => {
    const all = [
      ...span('a.csv', month(1, 1), month(3, 31)),
      ...[1, 2].map((m) => tx({ date: month(m), category: 'Dining', amount: 20 })),
      tx({ date: month(3), category: 'Dining', amount: 32 }),
    ]
    const march = all.filter((t) => t.date.getMonth() === 2)
    const range = { start: '2024-03-01', end: '2024-03-31' }
    // Up about 30%, by about $7 a month: under the $10 floor, over a $5 one
    expect(detectAnomalies(all, march, range, {})).toEqual([])
    expect(detectAnomalies(all, march, range, {}, 0.15, 2, 5).map((r) => r.category)).toEqual(['Dining'])
  })

  it('leaves out a change of a few dollars, however large in percent', () => {
    const all = [
      ...span('a.csv', day(2023, 1, 1), day(2024, 12, 31)),
      tx({ date: day(2023, 3, 3), category: 'Education', amount: 4.99 }),
      tx({ date: day(2024, 11, 3), category: 'Education', amount: 4.99 }),
    ]
    const nov = all.filter((t) => t.date.getFullYear() === 2024 && t.date.getMonth() === 10)
    expect(detectAnomalies(all, nov, { start: '2024-11-01', end: '2024-11-30' }, {})).toEqual([])
  })

  it('puts the largest change in dollars first', () => {
    const all = [
      ...span('a.csv', month(1, 1), month(3, 31)),
      ...[1, 2].map((m) => tx({ date: month(m), category: 'Dining', amount: 20 })),
      tx({ date: month(3), category: 'Dining', amount: 80 }),
      ...[1, 2].map((m) => tx({ date: month(m), category: 'Groceries', amount: 600 })),
      tx({ date: month(3), category: 'Groceries', amount: 900 }),
    ]
    const march = all.filter((t) => t.date.getMonth() === 2)
    const result = detectAnomalies(all, march, { start: '2024-03-01', end: '2024-03-31' }, {})
    expect(result.map((r) => r.category)).toEqual(['Groceries', 'Dining'])
    expect(result[1].percentChange).toBeGreaterThan(result[0].percentChange)
  })

  it('counts a still-unclassified debit apart from Other, and an override where the user put it', () => {
    const other = [1, 2].map((m) => tx({ date: month(m), category: 'Other', subcategory: 'Fees' }))
    const unclassified = tx({ date: month(3), category: 'Other', subcategory: '', amount: 900 })
    const moved = tx({ date: month(3), category: 'Other', subcategory: 'Fees', amount: 500 })
    const all = [...other, unclassified, moved]
    const result = detectAnomalies(all, [unclassified, moved], { start: '2024-03-01', end: '2024-03-31' }, { [moved.id]: 'Travel' })
    // Other's March is 0, not the unclassified 900 or the 500 moved to Travel
    expect(result.find((r) => r.category === 'Other')?.direction).toBe('below')
  })
})
