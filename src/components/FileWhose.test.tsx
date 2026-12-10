import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'
import { FileWhose } from './FileWhose'
import { NamingContext } from '../hooks/useNaming'
import type { Naming } from '../hooks/useNaming'
import type { Holder } from '../lib/people'

const checking: Holder = { key: 'checking.csv\u0000', account: 'checking.csv', files: ['checking.csv', 'checking-2.csv'], rows: 4 }
const jane: Holder = { key: 'card.csv\u0000JANE DOE', account: 'card.csv', holder: 'JANE DOE', files: ['card.csv'], rows: 3 }
const payments: Holder = { key: 'card.csv\u0000', account: 'card.csv', files: ['card.csv'], rows: 1 }

const naming = (holders: Holder[]): Naming => ({ holders, names: { [jane.key]: 'Jane' }, people: ['Jane'], name: vi.fn() })
const whose = (file: string, holders: Holder[]) => <NamingContext value={naming(holders)}><FileWhose file={file} /></NamingContext>

describe('FileWhose', () => {
  it("gives an export one Whose, or one for each card when it names several, rows with no card among them", () => {
    render(whose('card.csv', [checking, jane, payments]))
    expect(screen.getByRole('combobox', { name: 'Whose: card.csv, JANE DOE' })).toHaveValue('person:Jane')
    expect(screen.getByRole('combobox', { name: 'Whose: card.csv, No card named' })).toHaveValue('not-set')
    expect(screen.getByText('No card named')).toBeInTheDocument()
  })

  it("names a later export of an account by the account's own, which it's named with", () => {
    const { rerender } = render(whose('checking.csv', [checking]))
    expect(screen.getByText('Whose')).toBeInTheDocument()
    expect(screen.getByRole('combobox', { name: 'Whose: checking.csv' })).toHaveValue('not-set')
    rerender(whose('checking-2.csv', [checking]))
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument()
    expect(screen.getByText('Same account as checking.csv')).toBeInTheDocument()
  })

  it('fails loudly outside the files menu, where App gives no names', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(() => render(<FileWhose file="checking.csv" />)).toThrow(/NamingContext/)
    vi.restoreAllMocks()
  })
})
