import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { ApiKeyPrivacy } from './ApiKeyPrivacy'

describe('ApiKeyPrivacy', () => {
  it("quotes Anthropic's policy, and links the settings to check and the pages it rests on", () => {
    render(<ApiKeyPrivacy />)
    expect(screen.getByText(/By default, we will not use your inputs/)).toBeTruthy()
    // The console's training opt-in, and the Claude app's setting
    expect(screen.getAllByRole('link', { name: 'Privacy' }).map((a) => a.getAttribute('href'))).toEqual([
      'https://platform.claude.com/settings/privacy',
      'https://claude.ai/settings/data-privacy-controls',
    ])
    expect(screen.getByText('Help Improve our AI models')).toBeTruthy()
    expect(screen.getByRole('link', { name: 'model training' }).getAttribute('href')).toBe(
      'https://privacy.claude.com/en/articles/7996868-is-my-data-used-for-model-training',
    )
  })
})
