import { describe, it, expect, vi, afterEach } from 'vitest'
import { fetchExample, DEMO_ANSWERS_PATH, DEMO_SAMPLE_PATH } from './demoData'

const csv = 'Date,Description,Amount\n01/01/2026,NVIDIA CORPORATION PAYROLL,7100.00\n'
const json = '{"format":1,"categories":{},"tax":{}}'

/** The host: each path answered as given, any other refused */
function serving(answers: Record<string, () => Response>) {
  return vi.fn((url: string) => (answers[url] ? Promise.resolve(answers[url]()) : Promise.reject(new Error(`unexpected ${url}`))))
}

describe('fetchExample', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('fetches the shipped sample and its answers, and returns the sample as a CSV File', async () => {
    const fetchSpy = serving({ [DEMO_SAMPLE_PATH]: () => new Response(csv), [DEMO_ANSWERS_PATH]: () => new Response(json) })
    vi.stubGlobal('fetch', fetchSpy)

    const { file, answers } = await fetchExample()

    expect(fetchSpy).toHaveBeenCalledWith(DEMO_SAMPLE_PATH)
    expect(fetchSpy).toHaveBeenCalledWith(DEMO_ANSWERS_PATH)
    expect(answers).toEqual({ format: 1, categories: {}, tax: {} })
    // Deliberately not "checking.csv", a common real export name
    expect(file.name).not.toBe('checking.csv')
    expect(file.type).toBe('text/csv')

    const text = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(reader.result as string)
      reader.onerror = () => reject(reader.error)
      reader.readAsText(file)
    })
    expect(text).toBe(csv)
  })

  it('throws when either response is not ok', async () => {
    vi.stubGlobal('fetch', serving({ [DEMO_SAMPLE_PATH]: () => new Response('', { status: 404 }), [DEMO_ANSWERS_PATH]: () => new Response(json) }))
    await expect(fetchExample()).rejects.toThrow('404')

    vi.stubGlobal('fetch', serving({ [DEMO_SAMPLE_PATH]: () => new Response(csv), [DEMO_ANSWERS_PATH]: () => new Response('', { status: 503 }) }))
    await expect(fetchExample()).rejects.toThrow('503')
  })

  it('propagates a network rejection', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new Error('offline'))))

    await expect(fetchExample()).rejects.toThrow('offline')
  })

  it('rejects an HTML response (e.g. an SPA-fallback 200) instead of returning it as a CSV', async () => {
    const html = () => new Response('<!DOCTYPE html><html><body>Not Found</body></html>', { headers: { 'content-type': 'text/html' } })
    vi.stubGlobal('fetch', serving({ [DEMO_SAMPLE_PATH]: html, [DEMO_ANSWERS_PATH]: () => new Response(json) }))
    await expect(fetchExample()).rejects.toThrow('unexpected response')

    vi.stubGlobal('fetch', serving({ [DEMO_SAMPLE_PATH]: () => new Response(csv), [DEMO_ANSWERS_PATH]: html }))
    await expect(fetchExample()).rejects.toThrow('unexpected response')
  })

  it('rejects a body that looks like HTML even without a content-type header, and answers that are not JSON', async () => {
    vi.stubGlobal('fetch', serving({ [DEMO_SAMPLE_PATH]: () => new Response('<html><body>fallback</body></html>'), [DEMO_ANSWERS_PATH]: () => new Response(json) }))
    await expect(fetchExample()).rejects.toThrow('unexpected response')

    vi.stubGlobal('fetch', serving({ [DEMO_SAMPLE_PATH]: () => new Response(csv), [DEMO_ANSWERS_PATH]: () => new Response('format: 1') }))
    await expect(fetchExample()).rejects.toThrow('unexpected response')
  })
})
