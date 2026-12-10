import { describe, it, expect } from 'vitest'
import { pageOf } from './pages'

describe('pageOf', () => {
  it('knows each guide by its path, with or without a closing slash', () => {
    expect(pageOf('/api-key')).toBe('api-key')
    expect(pageOf('/api-key/')).toBe('api-key')
    expect(pageOf('/bank-files')).toBe('bank-files')
    expect(pageOf('/bank-files/')).toBe('bank-files')
    expect(pageOf('/bank-files//')).toBe('bank-files')
  })

  it('opens the app for any other path', () => {
    expect(pageOf('/')).toBe('app')
    expect(pageOf('')).toBe('app')
    expect(pageOf('/api-keys')).toBe('app')
    expect(pageOf('/api-key/more')).toBe('app')
    expect(pageOf('/bank-file')).toBe('app')
    expect(pageOf('/bank-files/more')).toBe('app')
  })
})
