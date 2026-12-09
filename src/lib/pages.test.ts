import { describe, it, expect } from 'vitest'
import { isApiKeyGuide } from './pages'

describe('isApiKeyGuide', () => {
  it('knows the guide by its path, with or without a closing slash, and anything else as the app', () => {
    expect(isApiKeyGuide('/api-key')).toBe(true)
    expect(isApiKeyGuide('/api-key/')).toBe(true)
    expect(isApiKeyGuide('/')).toBe(false)
    expect(isApiKeyGuide('/api-keys')).toBe(false)
    expect(isApiKeyGuide('/api-key/more')).toBe(false)
  })
})
