import { describe, it, expect } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import { BankFilesGuide } from './BankFilesGuide'
import { BANK_FILE_STEPS } from '../lib/bankFileSteps'

describe('BankFilesGuide', () => {
  it('says which file to get, how to get it, and what to do if the bank has none', () => {
    render(<BankFilesGuide />)
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('How to download your bank and card files')
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual([
      'What you need',
      'The steps, at almost any bank',
      'At a few large banks and card issuers',
      "If you can't find it",
      'Your files stay with you',
    ])
    expect(screen.getByText('Not the PDF statement.')).toBeTruthy()
    expect(screen.getByText(/the same dates for every account and card/)).toBeTruthy()
    expect(screen.getByText(/keeps less history/)).toBeTruthy()
    expect(screen.getByText(/Not QFX, QBO, OFX or PDF/)).toBeTruthy()
    expect(screen.getByText(/only offer PDF or QFX files/)).toBeTruthy()
    expect(screen.getByText(/stay on your computer/)).toBeTruthy()
  })

  it("gives each bank listed its own steps, and says what to look for if a label has changed", () => {
    render(<BankFilesGuide />)
    const section = screen.getByRole('heading', { name: 'At a few large banks and card issuers' }).closest('section')
    if (!section) throw new Error('no section for the banks')
    expect(within(section).getAllByRole('listitem').map((li) => li.textContent)).toEqual(
      BANK_FILE_STEPS.map((bank) => `${bank.name}. ${bank.steps}`),
    )
    expect(within(section).getByText(/look for Download or Export/)).toBeTruthy()
  })

  it('links back to the app, and points a reader who came from it back to its tab', () => {
    render(<BankFilesGuide />)
    const links = [
      screen.getByRole('link', { name: 'Back to the app' }),
      screen.getByRole('link', { name: 'open the app' }),
    ]
    for (const link of links) expect(link.getAttribute('href')).toBe('/')
    // The guide opens in a new tab: that tab has no copy of the app tab's session key
    expect(screen.getByText(/go back to the WhoAteMyPaycheck tab you came from/)).toBeTruthy()
  })
})
