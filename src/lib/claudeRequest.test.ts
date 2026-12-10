import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync } from 'fs'
import { resolve } from 'path'
import type { Message } from '@anthropic-ai/sdk/resources/messages'
import { CLAUDE_REQUEST, ClaudeDeclinedError, costText, estimateClaudeCents, replyText } from './claudeRequest'

function reply(overrides: Partial<Message>): Message {
  return {
    id: 'msg_1',
    type: 'message',
    role: 'assistant',
    model: 'claude-sonnet-5-5',
    content: [],
    stop_reason: 'end_turn',
    stop_sequence: null,
    stop_details: null,
    usage: {
      input_tokens: 1,
      output_tokens: 1,
      cache_creation_input_tokens: null,
      cache_read_input_tokens: null,
      cache_creation: null,
      server_tool_use: null,
      service_tier: null,
    },
    ...overrides,
  } as Message
}

describe('CLAUDE_REQUEST', () => {
  it('asks Sonnet 5.5 with thinking off at low effort', () => {
    expect(CLAUDE_REQUEST).toEqual({
      model: 'claude-sonnet-5-5',
      max_tokens: 8192,
      thinking: { type: 'between_tools' },
      output_config: { effort: 'low' },
    })
  })
})

describe('replyText', () => {
  it('reads the text after a leading thinking block', () => {
    const text = replyText(reply({
      content: [
        { type: 'thinking', thinking: '', signature: 'sig' },
        { type: 'text', text: '[{"id":"tx-1"}]', citations: null },
      ] as Message['content'],
    }))
    expect(text).toBe('[{"id":"tx-1"}]')
  })

  it('joins every text block in order', () => {
    const text = replyText(reply({
      content: [
        { type: 'text', text: '[{"id":', citations: null },
        { type: 'text', text: '"tx-1"}]', citations: null },
      ] as Message['content'],
    }))
    expect(text).toBe('[{"id":"tx-1"}]')
  })

  it('returns nothing for a reply with no text, for the parser to reject', () => {
    expect(replyText(reply({ content: [] }))).toBe('')
  })

  it('throws ClaudeDeclinedError, naming the category, when Claude declines', () => {
    const declined = reply({ stop_reason: 'refusal', stop_details: { category: 'general_harms' } as Message['stop_details'] })
    expect(() => replyText(declined)).toThrow(ClaudeDeclinedError)
    expect(() => replyText(declined)).toThrow('Claude declined this batch of transactions (general_harms).')
  })

  it('throws ClaudeDeclinedError without a category when the decline gives none', () => {
    const declined = reply({ stop_reason: 'refusal' })
    expect(() => replyText(declined)).toThrow(ClaudeDeclinedError)
    expect(() => replyText(declined)).toThrow('Claude declined this batch of transactions.')
  })

  it('throws rather than passing on a reply cut off at max_tokens', () => {
    const cut = reply({ stop_reason: 'max_tokens', content: [{ type: 'text', text: '[{"id":"tx-1"', citations: null }] as Message['content'] })
    expect(() => replyText(cut)).toThrow('cut off')
  })
})

describe('estimateClaudeCents and costText', () => {
  it('prices a row at about 70 tokens in and 30 out on Sonnet 5.5', () => {
    // 70 × $2 + 30 × $10 per million tokens: $0.00044 a row
    expect(estimateClaudeCents(1)).toBeCloseTo(0.044, 6)
    expect(estimateClaudeCents(1000)).toBeCloseTo(44, 6)
    expect(estimateClaudeCents(0)).toBe(0)
  })

  it('says it rounded up, in cents or dollars, and under a cent for a few rows', () => {
    expect(costText(estimateClaudeCents(0))).toBe('under 1¢')
    expect(costText(estimateClaudeCents(22))).toBe('under 1¢')
    expect(costText(estimateClaudeCents(23))).toBe('about 2¢')
    expect(costText(estimateClaudeCents(51))).toBe('about 3¢')
    expect(costText(estimateClaudeCents(2300))).toBe('about $1.02')
  })
})

describe('the Anthropic SDK', () => {
  // The SDK stays out of the first-load bundle only while every module that imports it is
  // itself reached through import(): a static import anywhere pulls it into the entry chunk
  const src = resolve(__dirname, '..')
  const sources = readdirSync(src, { recursive: true, encoding: 'utf8' })
    .map((f) => f.replace(/\\/g, '/'))
    .filter((f) => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f))
    .map((f) => ({ file: f, text: readFileSync(resolve(src, f), 'utf8') }))
  // A static import or re-export of a value (not `import type`), on one line or several, with
  // either quote, or a bare side-effect import
  const staticImportOf = (target: string) =>
    new RegExp(`^\\s*(?:import|export)\\s+(?!type\\b)(?:[^'";]*?\\sfrom\\s+)?['"]${target}['"]`, 'm')
  const sdk = staticImportOf('@anthropic-ai/sdk(?:/[^\'"]*)?')
  const lazyModules = staticImportOf('[^\'"]*/(?:categorize|lenses/tax-us)(?:\\.ts)?')

  it('recognizes every form of static import it guards against', () => {
    expect(sdk.test(`import Anthropic from '@anthropic-ai/sdk'`)).toBe(true)
    expect(sdk.test(`import {\n  APIError,\n} from "@anthropic-ai/sdk/error"`)).toBe(true)
    expect(sdk.test(`import '@anthropic-ai/sdk/shims'`)).toBe(true)
    expect(sdk.test(`import type { Message } from '@anthropic-ai/sdk/resources/messages'`)).toBe(false)
    expect(lazyModules.test(`import { taxCategorize } from "../lib/lenses/tax-us.ts"`)).toBe(true)
    expect(lazyModules.test(`export { categorizeTransactions } from './categorize'`)).toBe(true)
    expect(lazyModules.test(`import { getCached } from './categorizationCache'`)).toBe(false)
    expect(lazyModules.test(`const { categorizeTransactions } = await import('../lib/categorize')`)).toBe(false)
  })

  it('is imported only by categorization and the tax lens', () => {
    expect(sources.filter(({ text }) => sdk.test(text)).map(({ file }) => file).sort()).toEqual(['lib/categorize.ts', 'lib/lenses/tax-us.ts'])
  })

  it('reaches the page only through import(), not a static import of either module', () => {
    expect(sources.filter(({ text }) => lazyModules.test(text)).map(({ file }) => file)).toEqual([])
  })
})
