import { afterEach, describe, it, expect, vi } from 'vitest'
import { clearSessionStorage, clearStorage, hasKeptData, watchDeletes } from './deleteData'

afterEach(() => {
  localStorage.clear()
  sessionStorage.clear()
  vi.restoreAllMocks()
})

describe('clearStorage', () => {
  it("clears this site's local storage and this tab's session storage whole", () => {
    localStorage.setItem('whoatemypaycheck:budget', '{}')
    localStorage.setItem('claude_api_key_saved', 'sk-ant-test-key')
    sessionStorage.setItem('whoatemypaycheck:cat-cache', '{}')
    clearStorage()
    expect(localStorage.length).toBe(0)
    expect(sessionStorage.length).toBe(0)
  })

  it('still clears session storage when the browser blocks local storage', () => {
    sessionStorage.setItem('claude_api_key', 'sk-ant-test-key')
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('blocked', 'SecurityError')
    })
    // Local storage's clear is the first, and throws; session storage's runs as it is
    vi.spyOn(Storage.prototype, 'clear').mockImplementationOnce(() => {
      throw new DOMException('blocked', 'SecurityError')
    })
    expect(() => clearStorage()).not.toThrow()
    expect(sessionStorage.length).toBe(0)
  })
})

describe('hasKeptData', () => {
  it("says whether anything is kept in this site's local storage or this tab's session storage", () => {
    expect(hasKeptData()).toBe(false)
    localStorage.setItem('whoatemypaycheck:budget', '{}')
    expect(hasKeptData()).toBe(true)
    localStorage.clear()
    sessionStorage.setItem('claude_api_key', 'sk-ant-test-key')
    expect(hasKeptData()).toBe(true)
  })

  it('says nothing is kept when the browser blocks storage', () => {
    vi.spyOn(Storage.prototype, 'length', 'get').mockImplementation(() => {
      throw new DOMException('blocked', 'SecurityError')
    })
    expect(hasKeptData()).toBe(false)
  })
})

describe('clearSessionStorage', () => {
  it("clears only this tab's session storage", () => {
    localStorage.setItem('whoatemypaycheck:budget', '{}')
    sessionStorage.setItem('whoatemypaycheck:tax-cache', '{}')
    clearSessionStorage()
    expect(sessionStorage.length).toBe(0)
    expect(localStorage.getItem('whoatemypaycheck:budget')).toBe('{}')
  })
})

describe('watchDeletes', () => {
  it("hears another tab clearing local storage, not its changes to one key, until it's stopped", () => {
    const onDeleted = vi.fn()
    const stop = watchDeletes(onDeleted)
    window.dispatchEvent(new StorageEvent('storage', { key: 'whoatemypaycheck:budget', newValue: '{}' }))
    expect(onDeleted).not.toHaveBeenCalled()
    window.dispatchEvent(new StorageEvent('storage', { key: null }))
    expect(onDeleted).toHaveBeenCalledTimes(1)
    stop()
    window.dispatchEvent(new StorageEvent('storage', { key: null }))
    expect(onDeleted).toHaveBeenCalledTimes(1)
  })
})
