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

/**
 * What one row costs to ask Claude about, for the estimate shown before anything is sent: no key
 * exists yet then, so it can't be counted. Rough figures, not yet measured from a real run's
 * `usage`: about 70 input tokens a row (its share of a batch's prompt, and the row itself) and 30
 * output, at Sonnet 5.5's $2 per million input tokens and $10 per million output tokens. Kept
 * beside CLAUDE_REQUEST.model: a change of model changes them.
 */
const INPUT_TOKENS_PER_ROW = 70
const OUTPUT_TOKENS_PER_ROW = 30
const DOLLARS_PER_MILLION_INPUT = 2
const DOLLARS_PER_MILLION_OUTPUT = 10

/**
 * About what asking Claude about `rows` rows costs, in cents, unrounded. An upper bound: a row the
 * offline layers or this tab's cache answer is never sent.
 */
export function estimateClaudeCents(rows: number): number {
  const dollars = (rows * (INPUT_TOKENS_PER_ROW * DOLLARS_PER_MILLION_INPUT + OUTPUT_TOKENS_PER_ROW * DOLLARS_PER_MILLION_OUTPUT)) / 1_000_000
  return dollars * 100
}

/** An estimate in cents as the page says it, rounded up: "under 1¢", "about 3¢", "about $1.20" */
export function costText(cents: number): string {
  if (cents < 1) return 'under 1¢'
  if (cents < 100) return `about ${Math.ceil(cents)}¢`
  return `about $${(Math.ceil(cents) / 100).toFixed(2)}`
}
