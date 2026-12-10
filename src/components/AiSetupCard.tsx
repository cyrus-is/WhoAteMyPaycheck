import { useState } from 'react'
import type { Transaction } from '../lib/types'
import { apiDescription } from '../lib/apiDescription'
import { costText } from '../lib/claudeRequest'
import { formatMoney } from '../lib/money'
import { API_KEY_GUIDE_PATH } from '../lib/pages'
import { ApiKeyEntry } from './ApiKeyEntry'
import { Progress } from './Progress'

export interface AiSetupCardProps {
  /** Sorting what's left, or finding the tax view's deductions */
  task: 'sort' | 'tax'
  /** How many transactions Claude would be sent, in every file */
  count: number
  /** The same, as the card says it: "40 purchases and 11 deposits" */
  items: string
  /** About what that costs (estimateClaudeCents) */
  cents: number
  /** One of them, to show what Claude is sent of each */
  sample?: Transaction
  hasKey: boolean
  /** Whether the key is kept in this browser past this tab */
  remembered: boolean
  /** How far a run has got, while one runs */
  progress: { done: number; total: number } | null
  /** What Claude is doing for the other card, while it does: this one can't start until it's done */
  busy: string | null
  onKey: (key: string, remember: boolean) => void
  onForgetKey: () => void
  onRun: () => void
  onCancel: () => void
}

const WORDS = {
  sort: {
    title: 'Optional: let AI sort these for you',
    does: (items: string) => `can sort the ${items} the app couldn't place, in all your files, in a few seconds.`,
    costs: 'sorting these costs',
    run: (count: number) => `Sort the ${count} with Claude`,
    save: 'Save key',
    working: 'Sorting',
  },
  tax: {
    title: 'Find tax deductions with AI',
    does: (items: string) => `can look through your ${items} for the ones that may be tax deductions, and say which form each goes on.`,
    costs: 'looking through them costs',
    run: () => 'Look for deductions with Claude',
    save: 'Save and look for deductions',
    working: 'Looking for deductions',
  },
}

/**
 * What Claude can do here, what it is sent and what it costs, and the key it needs: a link to the
 * guide to setting one up, or the field for one. With a key, the button that runs it, and its progress
 */
export function AiSetupCard({
  task, count, items, cents, sample, hasKey, remembered, progress, busy, onKey, onForgetKey, onRun, onCancel,
}: AiSetupCardProps) {
  const [entering, setEntering] = useState(false)
  const words = WORDS[task]

  return (
    <section className="ai-card" aria-labelledby={`ai-card-${task}`}>
      <h3 className="ai-card__title" id={`ai-card-${task}`}>{words.title}</h3>
      <p className="ai-card__text">
        Claude, an AI from Anthropic, {words.does(items)} It sees only each store&apos;s name,
        the amount, and whether money went in or out. It needs your own Anthropic account,
        and {words.costs} {costText(cents)}.
      </p>
      {sample && (
        <p className="ai-card__sample">
          <span className="ai-card__sample-label">What it sees of one: </span>
          {apiDescription(sample.description)} · {formatMoney(sample.amount, { cents: true })} ·{' '}
          {sample.type === 'debit' ? 'money out' : 'money in'}
        </p>
      )}

      {progress ? (
        <Progress label={words.working} done={progress.done} total={progress.total} onCancel={onCancel}
          cancelName={task === 'tax' ? 'Cancel tax categorization' : 'Cancel categorization'} tone={task === 'tax' ? 'tax' : undefined} />
      ) : busy ? (
        <p className="ai-card__note" role="status">Claude is busy {busy}. You can start this once it&apos;s done.</p>
      ) : hasKey ? (
        <div className="ai-card__actions">
          <button className="ai-card__run" onClick={onRun}>{words.run(count)}</button>
          <button className="ai-card__quiet" onClick={onForgetKey}>Forget my key</button>
          {remembered && <span className="ai-card__note">Your key is remembered in this browser.</span>}
        </div>
      ) : entering ? (
        // Given a key, and later forgetting it, the card starts over
        <ApiKeyEntry onKey={(key, remember) => { setEntering(false); onKey(key, remember) }} submitLabel={words.save} />
      ) : (
        <div className="ai-card__actions">
          <a className="ai-card__run" href={API_KEY_GUIDE_PATH} target="_blank" rel="noopener">Show me how to set it up</a>
          <button className="ai-card__quiet" onClick={() => setEntering(true)}>I have a key</button>
        </div>
      )}
    </section>
  )
}
