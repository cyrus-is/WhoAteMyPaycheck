import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { ApiKeyGuide } from './ApiKeyGuide'

describe('ApiKeyGuide', () => {
  it('walks through the key, the spend limit and the training check, with links to the console', () => {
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
    // The answer on training, near the top, jumps to the section that explains it
    expect(href("Here's how to make sure.")).toBe('#training')
    expect(document.getElementById('training')?.querySelector('h2')?.textContent).toBe(
      "Make sure your data isn't used for training",
    )
  })
})
