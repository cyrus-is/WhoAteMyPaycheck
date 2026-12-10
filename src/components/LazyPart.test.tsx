import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { lazy } from 'react'
import { render, screen, fireEvent, configure } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'
import { readFileSync } from 'fs'
import { resolve } from 'path'
import { LazyPart } from './LazyPart'
import { App } from '../App'

configure({ asyncUtilTimeout: 10_000 })
vi.setConfig({ testTimeout: 30_000 })

// The Sort screen's code, as a tab opened before a redeploy finds it: gone from the host
vi.mock('./SortScreen', () => {
  throw new Error('Failed to fetch dynamically imported module: /assets/SortScreen-old.js')
})

/** jsdom's localStorage is a stub under Node's webstorage: a working one, as App.test.tsx has */
function memoryStorage(): Storage {
  let store: Record<string, string> = {}
  return {
    get length() { return Object.keys(store).length },
    clear: () => { store = {} },
    getItem: (key: string) => store[key] ?? null,
    key: (index: number) => Object.keys(store)[index] ?? null,
    removeItem: (key: string) => { delete store[key] },
    setItem: (key: string, value: string) => { store[key] = value },
  }
}

describe('LazyPart', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', memoryStorage())
    vi.stubGlobal('sessionStorage', memoryStorage())
    vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new Error('unexpected network request in test'))))
    // React reports the error the boundary catches
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('shows its part once its code loads, and something else meanwhile', async () => {
    const Part = lazy(() => Promise.resolve({ default: () => <p>The part</p> }))
    render(<LazyPart loading={<p>Opening…</p>}><Part /></LazyPart>)
    expect(screen.getByText('Opening…')).toBeInTheDocument()
    expect(await screen.findByText('The part')).toBeInTheDocument()
  })

  it("says to reload when its code doesn't load, leaving the rest of the page", async () => {
    const Part = lazy(() => Promise.reject(new Error('Failed to fetch dynamically imported module')))
    render(<main><h1>The page</h1><LazyPart><Part /></LazyPart></main>)
    expect(await screen.findByRole('alert')).toHaveTextContent("This part of the page couldn't load. Reload the page and try again.")
    expect(screen.getByRole('heading', { name: 'The page' })).toBeInTheDocument()
  })

  it("keeps the app on the page when the Sort screen's code doesn't load", async () => {
    const csv = readFileSync(resolve(__dirname, '../../sample-data/bofa-credit-card.csv'), 'utf8')
    const { container } = render(<App />)
    const input = container.querySelector('input[type="file"]') as HTMLInputElement
    Object.defineProperty(input, 'files', { value: [new File([csv], 'bofa-credit-card.csv', { type: 'text/csv' })], configurable: true })
    fireEvent.change(input)

    fireEvent.click(await screen.findByRole('button', { name: 'Sort them' }))
    expect(await screen.findByRole('alert')).toHaveTextContent("This part of the page couldn't load. Reload the page and try again.")
    // The top bar is still there, and Done isn't: the results are a reload away
    expect(screen.getByRole('button', { name: /^1 file, \d+ transactions/ })).toBeInTheDocument()
  })
})
