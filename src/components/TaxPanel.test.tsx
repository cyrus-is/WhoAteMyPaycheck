import { describe, it, expect, vi, afterEach } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'
import { TaxPanel } from './TaxPanel'
import type { Transaction } from '../lib/types'
import type { TaxResult } from '../lib/lenses/types'

function tx(id: string, description: string, amount: number): Transaction {
  return { id, date: new Date(2024, 2, 5), description, amount, type: 'debit', category: 'Shopping', subcategory: 'Misc', sourceFile: 'a.csv' }
}

const rows = [tx('desk', 'QWZX OFFICE DESKS', 320), tx('shoes', 'PLRV SHOE BARN', 80)]
const results: TaxResult[] = [
  { id: 'desk', taxArea: 'schedule-c', ambiguous: false },
  { id: 'shoes', taxArea: 'non-deductible', ambiguous: true },
]

describe('TaxPanel', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it("totals what may be deductible and what isn't, under the name the chart gives the rest", () => {
    render(<TaxPanel rows={rows} taxResults={results} taxOverrides={{}} onOverride={vi.fn()} deductible={320} nonDeductible={80} />)
    expect(screen.getByText('Total deductible').nextElementSibling).toHaveTextContent('$320.00')
    expect(screen.getByText('Personal', { selector: 'dt' }).nextElementSibling).toHaveTextContent('$80.00')
  })

  it('lists the transactions to review, and passes a pick on', () => {
    const onOverride = vi.fn()
    render(<TaxPanel rows={rows} taxResults={results} taxOverrides={{}} onOverride={onOverride} deductible={320} nonDeductible={80} />)
    expect(screen.getByText('1 need review')).toBeInTheDocument()
    fireEvent.change(screen.getByRole('combobox', { name: 'Tax category for PLRV SHOE BARN' }), { target: { value: 'hsa-medical' } })
    expect(onOverride).toHaveBeenCalledWith('shoes', 'hsa-medical')
  })

  it('exports the rows in view, by tax area, for an accountant', async () => {
    const createObjectURL = vi.fn((blob: Blob) => (void blob, 'blob:tax'))
    vi.stubGlobal('URL', { ...URL, createObjectURL, revokeObjectURL: vi.fn() })
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    render(<TaxPanel rows={rows} taxResults={results} taxOverrides={{ shoes: 'schedule-a' }} onOverride={vi.fn()} deductible={400} nonDeductible={0} />)
    fireEvent.click(screen.getByRole('button', { name: 'Export for CPA' }))
    expect(click).toHaveBeenCalledTimes(1)
    const csv = await createObjectURL.mock.calls[0][0].text()
    expect(csv).toContain('QWZX OFFICE DESKS')
    // The user's own pick, over Claude's
    expect(csv).toMatch(/"Schedule A",[^\n]*"PLRV SHOE BARN"/)
  })
})
