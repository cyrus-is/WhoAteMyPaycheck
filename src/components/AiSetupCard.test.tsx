import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'
import { AiSetupCard } from './AiSetupCard'
import { estimateClaudeCents } from '../lib/claudeRequest'
import { API_KEY_GUIDE_PATH } from '../lib/pages'
import type { Transaction } from '../lib/types'

const sample: Transaction = {
  id: 'tx-1', date: new Date(2024, 0, 5), description: 'ZQXV COFFEE #1234', amount: 7.45, type: 'debit',
  category: 'Other', subcategory: '', sourceFile: 'card.csv',
}

function renderCard(props: Partial<Parameters<typeof AiSetupCard>[0]> = {}) {
  const handlers = { onKey: vi.fn(), onForgetKey: vi.fn(), onRun: vi.fn(), onCancel: vi.fn() }
  render(
    <AiSetupCard task="sort" count={51} items="40 purchases and 11 deposits" cents={estimateClaudeCents(51)} sample={sample}
      hasKey={false} remembered={false} progress={null} busy={null} {...handlers} {...props} />,
  )
  return handlers
}

describe('AiSetupCard', () => {
  it('says what Claude sees and what it costs, with no key', () => {
    renderCard()
    expect(screen.getByRole('heading', { name: 'Optional: let AI sort these for you' })).toBeInTheDocument()
    const text = screen.getByText(/Claude, an AI from Anthropic/)
    expect(text).toHaveTextContent("can sort the 40 purchases and 11 deposits the app couldn't place, in all your files, in a few seconds.")
    expect(text).toHaveTextContent("It sees only each store's name, the amount, and whether money went in or out.")
    expect(text).toHaveTextContent('It needs your own Anthropic account, and sorting these costs about 3¢.')
    expect(screen.getByText(/What it sees of one/).parentElement).toHaveTextContent('What it sees of one: ZQXV COFFEE #1234 · $7.45 · money out')
    expect(screen.getByRole('link', { name: 'Show me how to set it up' })).toHaveAttribute('href', API_KEY_GUIDE_PATH)
    expect(screen.getByRole('link', { name: 'Show me how to set it up' })).toHaveAttribute('target', '_blank')
    expect(screen.queryByRole('button', { name: /with Claude/ })).toBeNull()
    expect(screen.queryByLabelText(/Anthropic API key/)).toBeNull()
  })

  it('shows the key field on "I have a key", and gives the key entered', () => {
    const { onKey, onRun } = renderCard()
    fireEvent.click(screen.getByRole('button', { name: 'I have a key' }))
    fireEvent.change(screen.getByLabelText(/Anthropic API key/), { target: { value: 'sk-ant-test' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save key' }))
    expect(onKey).toHaveBeenCalledWith('sk-ant-test', false)
    expect(onRun).not.toHaveBeenCalled()
  })

  it('runs with a key, and forgets only the key', () => {
    const { onRun, onForgetKey } = renderCard({ hasKey: true, remembered: true })
    fireEvent.click(screen.getByRole('button', { name: 'Sort the 51 with Claude' }))
    expect(onRun).toHaveBeenCalledTimes(1)
    expect(screen.getByText('Your key is remembered in this browser.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Forget my key' }))
    expect(onForgetKey).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('link', { name: 'Show me how to set it up' })).toBeNull()
  })

  it('shows how far a run has got, with Cancel, in place of its buttons', () => {
    const { onCancel } = renderCard({ hasKey: true, progress: { done: 20, total: 51 } })
    expect(screen.getByRole('status')).toHaveTextContent('Sorting… 20/51')
    expect(screen.queryByRole('button', { name: /with Claude/ })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Cancel categorization' }))
    expect(onCancel).toHaveBeenCalledTimes(1)
  })

  it("offers no run, nor a key, while Claude is busy with the other card's", () => {
    renderCard({ hasKey: true, busy: 'finding tax deductions' })
    expect(screen.getByText(/^Claude is busy/)).toHaveTextContent("Claude is busy finding tax deductions. You can start this once it's done.")
    expect(screen.queryByRole('button', { name: /with Claude/ })).toBeNull()
    expect(screen.queryByRole('button', { name: 'I have a key' })).toBeNull()
  })

  it('is worded for the tax view, where saving a key is what starts it', () => {
    const { onKey } = renderCard({ task: 'tax', count: 1, items: '1 transaction', cents: estimateClaudeCents(1) })
    expect(screen.getByRole('heading', { name: 'Find tax deductions with AI' })).toBeInTheDocument()
    expect(screen.getByText(/Claude, an AI from Anthropic/)).toHaveTextContent(
      'can look through your 1 transaction for the ones that may be tax deductions, and say which form each goes on.',
    )
    expect(screen.getByText(/Claude, an AI from Anthropic/)).toHaveTextContent('looking through them costs under 1¢.')
    fireEvent.click(screen.getByRole('button', { name: 'I have a key' }))
    fireEvent.change(screen.getByLabelText(/Anthropic API key/), { target: { value: 'sk-ant-test' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save and look for deductions' }))
    expect(onKey).toHaveBeenCalledWith('sk-ant-test', false)
  })
})
