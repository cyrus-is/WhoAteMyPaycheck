import { describe, it, expect, vi } from 'vitest'
import { useState } from 'react'
import { render, screen, fireEvent, within } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'
import { SortScreen } from './SortScreen'
import type { Store } from '../lib/unsorted'
import type { Transaction } from '../lib/types'

function tx(id: string, description: string, amount: number, fields: Partial<Transaction> = {}): Transaction {
  return { id, date: new Date(2024, 0, 1), description, amount, type: 'debit', category: 'Other', subcategory: '', sourceFile: 'card.csv', ...fields }
}

const rows = [
  tx('a1', 'ZQXV PET SPA', 60),
  tx('a2', 'ZQXV PET SPA', 40),
  tx('b1', 'QWERTY HOBBIES', 50),
  tx('g1', 'CORNER GROCER', 850, { category: 'Groceries', subcategory: 'Supermarket' }),
]

/** The screen over rows whose picks apply as the app's do: to each row of the store */
function Sorting({ initial = rows, onDone = () => {}, kept = true }: { initial?: Transaction[]; onDone?: () => void; kept?: boolean }) {
  const [overrides, setOverrides] = useState<Record<string, string>>({})
  const pick = (store: Store, category: string | null) => setOverrides((now) => {
    const next = { ...now }
    for (const id of store.ids) {
      if (category === null) delete next[id]
      else next[id] = category
    }
    return next
  })
  return <SortScreen rows={initial} overrides={overrides} kept={kept} onPick={pick} onDone={onDone} />
}

describe('SortScreen', () => {
  it('lists the stores not sorted yet, the most spent at first, with how much is sorted', () => {
    render(<Sorting />)
    expect(screen.getByRole('heading', { name: "Sort what's left" })).toHaveFocus()
    const stores = within(screen.getByRole('list')).getAllByRole('listitem')
    expect(stores.map((s) => s.textContent)).toEqual([
      expect.stringContaining('Zqxv Pet Spa2 purchases, $100.00'),
      expect.stringContaining('Qwerty Hobbies1 purchase, $50.00'),
    ])
    expect(screen.getByText('85% of your spending sorted')).toBeInTheDocument()
    expect(screen.getByText(/It applies to every purchase there, now and next time./)).toBeInTheDocument()
  })

  it('keeps a store it sorted listed, with its pick, and can take the pick back', () => {
    render(<Sorting />)
    const spa = screen.getByRole('combobox', { name: 'Category for Zqxv Pet Spa' })
    expect(spa).toHaveValue('')
    expect(within(spa).getByRole('option', { name: 'Choose a category' })).toBeInTheDocument()
    expect(within(spa).queryByRole('option', { name: 'Income' })).toBeNull()
    expect(within(spa).getByRole('option', { name: 'Not spending (money between my accounts)' })).toHaveValue('Transfer')

    fireEvent.change(spa, { target: { value: 'Shopping' } })
    expect(screen.getByRole('combobox', { name: 'Category for Zqxv Pet Spa' })).toHaveValue('Shopping')
    expect(screen.getByText('95% of your spending sorted')).toBeInTheDocument()
    expect(within(screen.getByRole('list')).getAllByRole('listitem')).toHaveLength(2)

    const picked = screen.getByRole('combobox', { name: 'Category for Zqxv Pet Spa' })
    fireEvent.change(picked, { target: { value: '' } })
    expect(screen.getByRole('combobox', { name: 'Category for Zqxv Pet Spa' })).toHaveValue('')
    expect(screen.getByText('85% of your spending sorted')).toBeInTheDocument()
  })

  it('says 100% once everything is sorted, and goes back with Done for now', () => {
    const onDone = vi.fn()
    render(<Sorting onDone={onDone} />)
    fireEvent.change(screen.getByRole('combobox', { name: 'Category for Zqxv Pet Spa' }), { target: { value: 'Shopping' } })
    fireEvent.change(screen.getByRole('combobox', { name: 'Category for Qwerty Hobbies' }), { target: { value: 'Transfer' } })
    expect(screen.getByText('100% of your spending sorted')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Done for now' }))
    expect(onDone).toHaveBeenCalledTimes(1)
  })

  it('shows ten stores at first, and twenty more at a time', () => {
    const many = Array.from({ length: 35 }, (_, i) => tx(`m${i}`, `STORE ${String.fromCharCode(65 + (i % 26))}${String.fromCharCode(65 + Math.floor(i / 26))}Q`, 100 - i))
    render(<Sorting initial={many} />)
    expect(within(screen.getByRole('list')).getAllByRole('listitem')).toHaveLength(10)
    fireEvent.click(screen.getByRole('button', { name: 'Show 20 more stores' }))
    expect(within(screen.getByRole('list')).getAllByRole('listitem')).toHaveLength(30)
    fireEvent.click(screen.getByRole('button', { name: 'Show 5 more stores' }))
    expect(within(screen.getByRole('list')).getAllByRole('listitem')).toHaveLength(35)
    expect(screen.queryByRole('button', { name: /more store/ })).toBeNull()
  })

  it('says a pick lasts only this visit when picks are not kept', () => {
    render(<Sorting kept={false} />)
    expect(screen.getByText(/It applies to every purchase there, for this visit only./)).toBeInTheDocument()
  })
})
