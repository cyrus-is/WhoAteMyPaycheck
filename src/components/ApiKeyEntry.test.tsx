import { describe, it, expect, vi, beforeEach, afterAll } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'
import { ApiKeyEntry } from './ApiKeyEntry'
import { storeApiKey } from '../lib/apiKey'

// Node's experimental webstorage shadows jsdom's localStorage with a
// non-functional stub (no --localstorage-file), so install a working
// in-memory Storage for these tests.
function createMemoryStorage(): Storage {
  let store: Record<string, string> = {}
  return {
    get length() {
      return Object.keys(store).length
    },
    clear: () => {
      store = {}
    },
    getItem: (key: string) => store[key] ?? null,
    key: (index: number) => Object.keys(store)[index] ?? null,
    removeItem: (key: string) => {
      delete store[key]
    },
    setItem: (key: string, value: string) => {
      store[key] = value
    },
  }
}

describe('ApiKeyEntry', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', createMemoryStorage())
    vi.stubGlobal('sessionStorage', createMemoryStorage())
  })

  afterAll(() => {
    vi.unstubAllGlobals()
  })

  it('gives the key entered, trimmed, and whether to remember it', () => {
    const onKey = vi.fn()
    render(<ApiKeyEntry onKey={onKey} submitLabel="Save key" />)
    fireEvent.change(screen.getByLabelText(/Anthropic API key/), { target: { value: '  sk-ant-test  ' } })
    fireEvent.click(screen.getByRole('checkbox'))
    fireEvent.click(screen.getByRole('button', { name: 'Save key' }))
    expect(onKey).toHaveBeenCalledWith('sk-ant-test', true)
    expect(screen.getByLabelText(/Anthropic API key/)).toHaveValue('')
  })

  it("doesn't remember the key unless asked, and gives nothing for an empty field", () => {
    const onKey = vi.fn()
    render(<ApiKeyEntry onKey={onKey} submitLabel="Save key" />)
    fireEvent.click(screen.getByRole('button', { name: 'Save key' }))
    expect(onKey).not.toHaveBeenCalled()
    fireEvent.change(screen.getByLabelText(/Anthropic API key/), { target: { value: 'sk-ant-test' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save key' }))
    expect(onKey).toHaveBeenCalledWith('sk-ant-test', false)
  })

  it('starts with "Remember my key" ticked when a key is remembered already', () => {
    storeApiKey('sk-ant-test', true)
    render(<ApiKeyEntry onKey={() => {}} submitLabel="Save key" />)
    expect(screen.getByRole('checkbox')).toBeChecked()
  })

  it('discloses localStorage persistence on the "Remember my key" label', () => {
    render(<ApiKeyEntry onKey={() => {}} submitLabel="Save key" />)
    expect(
      screen.getByText(/kept in this browser's localStorage until you clear it/),
    ).toBeInTheDocument()
  })

  it('takes the focus as it shows, and hides the key until asked', () => {
    render(<ApiKeyEntry onKey={() => {}} submitLabel="Save key" />)
    const field = screen.getByLabelText(/Anthropic API key/)
    expect(field).toHaveFocus()
    expect(field).toHaveAttribute('type', 'password')
    fireEvent.click(screen.getByRole('button', { name: 'Show key' }))
    expect(field).toHaveAttribute('type', 'text')
  })
})
