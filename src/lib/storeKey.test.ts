import { describe, it, expect } from 'vitest'
import { groupStores, storeKey } from './storeKey'
import type { StoreRow } from './storeKey'

/** A row for each name, in `category` */
const rows = (names: string[], category = 'Shopping'): StoreRow[] => names.map((name) => ({ name, category }))

/** Each store found, by its name, with its spellings' keys: of names whose rows are all in one category */
function stores(names: string[]): Record<string, string[]> {
  return Object.fromEntries([...new Set(groupStores(rows(names)).values())].map((group) => [group.name, group.keys]))
}

describe('storeKey', () => {
  it('reads "&", "and" and nothing between two words as the same', () => {
    expect(storeKey('ZK MUFFLER & BRAKE')).toBe('ZK MUFFLER BRAKE')
    expect(storeKey('ZK MUFFLER AND BRAKE')).toBe('ZK MUFFLER BRAKE')
    expect(storeKey('Zk Muffler and Brake')).toBe('ZK MUFFLER BRAKE')
    expect(storeKey('ZK MUFFLER &AMP; BRAKE')).toBe('ZK MUFFLER BRAKE')
  })

  it('keeps a word with "&" inside it one word, and drops apostrophes', () => {
    expect(storeKey('QT&V')).toBe('QTV')
    expect(storeKey("MARLO'S DELI")).toBe('MARLOS DELI')
    expect(storeKey('MARLO’S DELI')).toBe('MARLOS DELI')
  })

  it('takes off the "…" of a name shortened for display, and reads other punctuation as a space', () => {
    expect(storeKey('GLENWICK HOME FURNISHINGS OUTL…')).toBe('GLENWICK HOME FURNISHINGS OUTL')
    expect(storeKey('FERNO-BAY.COM')).toBe('FERNO BAY COM')
  })
})

describe('groupStores', () => {
  it('makes a name with a city after it the store without one', () => {
    expect(stores(['QUILLBY PILATES SPOKANE', 'QUILLBY PILATES'])).toEqual({
      'QUILLBY PILATES': ['QUILLBY PILATES', 'QUILLBY PILATES SPOKANE'],
    })
  })

  it('makes a name the bank cut short, and one with "&", the store written out', () => {
    expect(stores(['ZK MUFFLER & BRAKE CE', 'ZK MUFFLER AND BRAKE CENTER'])).toEqual({
      'ZK MUFFLER & BRAKE CE': ['ZK MUFFLER BRAKE CE', 'ZK MUFFLER BRAKE CENTER'],
    })
  })

  it('makes names that differ only by "&" against "and" one store', () => {
    expect(stores(['HOLT & VANE', 'HOLT AND VANE'])).toEqual({ 'HOLT & VANE': ['HOLT VANE'] })
  })

  it('takes in every name starting with a store\'s, two cities included', () => {
    const found = groupStores(rows(['QUILLBY PILATES SPOKANE', 'QUILLBY PILATES', 'QUILLBY PILATES BOISE']))
    expect(new Set(found.values()).size).toBe(1)
    expect(found.get('QUILLBY PILATES BOISE')!.keys).toEqual(['QUILLBY PILATES', 'QUILLBY PILATES SPOKANE', 'QUILLBY PILATES BOISE'])
  })

  it("keeps two cities' stores apart with no name for the store itself among them", () => {
    expect(Object.keys(stores(['QUILLBY PILATES SPOKANE', 'QUILLBY PILATES BOISE']))).toHaveLength(2)
  })

  it('takes nothing in to a name of one word: it starts too many stores\' names', () => {
    expect(Object.keys(stores(['THE', 'THE ROOST TAVERN', 'BLUE', 'BLUE HERON BOOKS', 'BLUE MESA GRILL']))).toHaveLength(5)
  })

  it('takes in a name going on part way into a word only from a name long enough to be a bank\'s cut', () => {
    // Short: as likely another store
    expect(Object.keys(stores(['THE GREEN', 'THE GREENHOUSE']))).toHaveLength(2)
    expect(Object.keys(stores(['ORCHID NAIL STUDI', 'ORCHID NAIL STUDIO']))).toHaveLength(1)
  })

  it('names a store by its spelling with the most rows, then the shortest', () => {
    expect(Object.keys(stores(['QUILLBY PILATES SPOKANE', 'QUILLBY PILATES SPOKANE', 'QUILLBY PILATES']))).toEqual(['QUILLBY PILATES SPOKANE'])
    expect(Object.keys(stores(['QUILLBY PILATES SPOKANE', 'QUILLBY PILATES']))).toEqual(['QUILLBY PILATES'])
  })

  it('gives every name its store', () => {
    const found = groupStores(rows(['QUILLBY PILATES', 'QUILLBY PILATES SPOKANE', 'MARLOS DELI']))
    expect(found.get('QUILLBY PILATES SPOKANE')).toBe(found.get('QUILLBY PILATES'))
    expect(found.get('MARLOS DELI')).toEqual({ name: 'MARLOS DELI', keys: ['MARLOS DELI'] })
  })

  it("keeps apart names that start alike when most of each one's rows are in different categories", () => {
    // A city's parking and its utilities
    const city = groupStores([...rows(['CITY OF BRAMBLETON', 'CITY OF BRAMBLETON'], 'Transport'), ...rows(['CITY OF BRAMBLETON UTILITIES'], 'Housing')])
    expect(city.get('CITY OF BRAMBLETON')).not.toBe(city.get('CITY OF BRAMBLETON UTILITIES'))
    // A name long enough to be a bank's cut, going on into a longer word: a garden shop and a bistro
    const garden = groupStores([...rows(['GREENLEAF GARDEN']), ...rows(['GREENLEAF GARDENIA BISTRO'], 'Dining')])
    expect(garden.get('GREENLEAF GARDEN')).not.toBe(garden.get('GREENLEAF GARDENIA BISTRO'))
    // The same in one category: one store
    const one = groupStores([...rows(['GREENLEAF GARDEN']), ...rows(['GREENLEAF GARDENIA BISTRO'])])
    expect(one.get('GREENLEAF GARDEN')).toBe(one.get('GREENLEAF GARDENIA BISTRO'))
  })

  it("goes by the category most of a name's rows are in", () => {
    const found = groupStores([
      ...rows(['QUILLBY PILATES', 'QUILLBY PILATES'], 'Health'), ...rows(['QUILLBY PILATES'], 'Shopping'),
      ...rows(['QUILLBY PILATES SPOKANE'], 'Health'),
    ])
    expect(found.get('QUILLBY PILATES')).toBe(found.get('QUILLBY PILATES SPOKANE'))
  })

  it('makes "&" and "and" one spelling whatever the categories', () => {
    const found = groupStores([...rows(['HOLT & VANE'], 'Shopping'), ...rows(['HOLT AND VANE'], 'Dining')])
    expect(found.get('HOLT & VANE')).toBe(found.get('HOLT AND VANE'))
  })
})
