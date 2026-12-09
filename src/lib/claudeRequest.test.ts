import { describe, it, expect } from 'vitest'
import type { Message } from '@anthropic-ai/sdk/resources/messages'
import { CLAUDE_REQUEST, replyText } from './claudeRequest'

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

  it('throws, naming the category, when Claude declines', () => {
    const declined = reply({ stop_reason: 'refusal', stop_details: { category: 'general_harms' } as Message['stop_details'] })
    expect(() => replyText(declined)).toThrow('Claude declined this batch of transactions (general_harms).')
  })

  it('throws without a category when the decline gives none', () => {
    expect(() => replyText(reply({ stop_reason: 'refusal' }))).toThrow('Claude declined this batch of transactions.')
  })

  it('throws rather than passing on a reply cut off at max_tokens', () => {
    const cut = reply({ stop_reason: 'max_tokens', content: [{ type: 'text', text: '[{"id":"tx-1"', citations: null }] as Message['content'] })
    expect(() => replyText(cut)).toThrow('cut off')
  })
})
