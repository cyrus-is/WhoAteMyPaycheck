import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { ApiKeyGuide } from './ApiKeyGuide'

describe('ApiKeyGuide', () => {
  it('walks through the key, the spend limit and the training check, with links to the console and the policies', () => {
    render(<ApiKeyGuide />)
    const headings = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)
    expect(headings).toEqual([
      'Make an account and add credits',
      'Set a spend limit',
      'Create the key',
      "Make sure your data isn't used for training",
      'Why it matters',
      "When you're done",
    ])
    const href = (name: string | RegExp) => screen.getAllByRole('link', { name })[0].getAttribute('href')
    expect(href('Spend limits')).toBe('https://platform.claude.com/spending/spend-limits')
    expect(href('API keys')).toBe('https://platform.claude.com/keys/api-keys')
    expect(href('model training')).toBe('https://privacy.claude.com/en/articles/7996868-is-my-data-used-for-model-training')
    // The console's training setting, and the Claude app's
    expect(screen.getAllByRole('link', { name: 'Privacy' }).map((a) => a.getAttribute('href'))).toEqual([
      'https://platform.claude.com/settings/privacy',
      'https://claude.ai/settings/data-privacy-controls',
    ])
    expect(screen.getByText(/By default, we will not use your inputs/)).toBeTruthy()
  })
})
