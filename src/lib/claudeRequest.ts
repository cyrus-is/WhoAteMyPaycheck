import type { Message, MessageCreateParamsNonStreaming } from '@anthropic-ai/sdk/resources/messages'

/**
 * The settings both Claude calls share: categorization (categorize.ts) and the US tax lens
 * (lenses/tax-us.ts). Each sends one batch of transactions and reads back a JSON array.
 *
 * - Thinking off. On Sonnet 5.5, `between_tools` is the lowest setting; `disabled` is rejected
 *   with a 400. These calls ran without thinking on Sonnet 4.6, and they use no tools, so the
 *   reply holds the text alone. No other model accepts `between_tools`: drop it from any
 *   request that is re-sent to another model.
 * - Effort low, the starting point for classification (`between_tools` allows `high` or below).
 * - max_tokens doubled from the 4,096 sized for a batch of 50 on Sonnet 4.6. The Sonnet 5
 *   tokenizer counts the same text as about 30% more tokens.
 */
export const CLAUDE_REQUEST = {
  model: 'claude-sonnet-5-5',
  max_tokens: 8192,
  thinking: { type: 'between_tools' },
  output_config: { effort: 'low' },
} as const satisfies Pick<MessageCreateParamsNonStreaming, 'model' | 'max_tokens' | 'thinking' | 'output_config'>

/**
 * Claude declined a batch (`stop_reason: "refusal"`). `category` is the reason the API gives,
 * when it gives one. Callers don't retry it: the same request would be declined again.
 */
export class ClaudeDeclinedError extends Error {
  readonly category: string | null

  constructor(category: string | null) {
    super(`Claude declined this batch of transactions${category ? ` (${category})` : ''}.`)
    this.name = 'ClaudeDeclinedError'
    this.category = category
  }
}

/**
 * The text of a reply to a batch call. Blocks are read by type, not by position: on this model
 * a reply can begin with a thinking block. A declined request throws ClaudeDeclinedError,
 * and a reply cut off at max_tokens throws an error that says so, rather than handing an empty
 * or half-written array to the parser.
 */
export function replyText(response: Message): string {
  if (response.stop_reason === 'refusal') throw new ClaudeDeclinedError(response.stop_details?.category ?? null)
  if (response.stop_reason === 'max_tokens') {
    throw new Error("Claude's reply for this batch of transactions was cut off before it finished.")
  }
  return response.content.flatMap((block) => (block.type === 'text' ? [block.text] : [])).join('')
}

/** The notice for rows Claude declined: categorization leaves them as they were, the tax lens flags them for review. */
export function declinedNotice(count: number, task: 'categorize' | 'tax'): string {
  const rows = `${count} transaction${count === 1 ? '' : 's'}`
  return task === 'categorize'
    ? `Claude declined to categorize ${rows}, so ${count === 1 ? 'it was' : 'they were'} left unchanged. You can set ${count === 1 ? 'it' : 'them'} by hand.`
    : `Claude declined to classify ${rows} for taxes. ${count === 1 ? "It's" : "They're"} flagged for your review.`
}
