import Anthropic from '@anthropic-ai/sdk'
import { CLAUDE_REQUEST, ClaudeDeclinedError, replyText } from './claudeRequest'
import type { Transaction } from './types'
import { getCached, setCached } from './categorizationCache'
import { isSkippedPlaceholder } from './classification'
import { classifyByMerchant } from './merchantLookup'
import { resolveCategoryAlias } from './categoryAliases'
import { apiDescription } from './apiDescription'

interface CategorizationResult {
  id: string
  category: string
  subcategory: string
}

/** Fixed subcategory taxonomy per category.
 *  Simple mode: Claude picks any short label (free-form).
 *  Detailed mode: Claude must pick from this list; unknown → falls back to the
 *  category name itself (e.g. "Shopping" for Shopping/Other). */
export const SUBCATEGORY_TAXONOMY: Record<string, string[]> = {
  Housing:       ['Rent/Mortgage', 'Utilities', 'Internet/Cable', 'Phone Bill', 'Insurance'],
  Childcare:     ['Daycare', 'Preschool', 'After School', 'Summer Camp', 'Nanny/Babysitter'],
  Education:     ['Tuition', 'Student Loan', 'Tutoring', 'Online Course', 'Test Prep'],
  Groceries:     ['Supermarket', 'Warehouse Club', 'Grocery Delivery', 'Specialty Food'],
  Dining:        ['Restaurant', 'Coffee Shop', 'Food Delivery', 'Fast Food', 'Bar'],
  Transport:     ['Gas Station', 'Rideshare', 'Parking', 'Public Transit', 'Auto Insurance'],
  Travel:        ['Flight', 'Hotel', 'Vacation Rental', 'Car Rental'],
  Shopping:      ['Online Retail', 'Department Store', 'Electronics', 'Clothing'],
  Entertainment: ['Concert/Event', 'Movies/Theater', 'Nightlife', 'Gaming'],
  Health:        ['Pharmacy', 'Doctor/Medical', 'Dentist', 'Vision', 'Gym'],
  Subscriptions: ['Streaming', 'Software/SaaS', 'News/Media', 'Cloud Storage'],
  Income:        ['Payroll', 'Freelance', 'Interest', 'Tax Refund', 'Other Income'],
  Other:         ['Other', 'Peer Payment', 'Card Payment'],
  Transfer:      ['Transfer'],
}

const SYSTEM_PROMPT = `You are a personal finance categorization assistant. Your job is to categorize bank transactions.

For each transaction, assign EXACTLY one of these category strings (use the exact spelling):
- Income
- Housing
- Childcare
- Education
- Groceries
- Dining
- Transport
- Travel
- Shopping
- Entertainment
- Health
- Subscriptions
- Transfer
- Other

Category rules:
- Income: salary, payroll, direct deposits, interest earned, tax refunds, side job payments, freelance deposits
- Housing: rent, mortgage, utilities (electric, gas, water), internet/cable, renters/home insurance, phone bill (AT&T, Comcast)
- Childcare: daycare centers (Bright Horizons, KinderCare, Goddard School, Primrose), preschools, after-school programs, summer camps, nanny/babysitter payments, au pair agencies
- Education: private school tuition, college tuition, student loan payments (Navient, Nelnet), tutoring (Kumon, Sylvan, Wyzant), online courses (Coursera, Udemy), test prep (Kaplan, Princeton Review), 529 plan contributions
- Groceries: supermarkets and warehouse stores for food (Whole Foods, Trader Joe's, Costco, Sainsbury's, Tesco, M&S Food, Instacart delivery)
- Dining: restaurants, coffee shops (Starbucks, Blue Bottle, Costa, Pret A Manger), food delivery apps (DoorDash, GrubHub, Uber Eats, Deliveroo), fast food (Chipotle, McDonald's), Sweetgreen
- Transport: gas stations (Shell, Costco Gas), parking, rideshare trips (Uber trip, Lyft), public transit (Oyster/TfL), auto insurance, car payments
- Travel: flights (Delta, American, United), hotels (Marriott, Hilton, Hyatt), Airbnb, vacation rentals
- Shopping: Amazon, Target, retail stores, clothing, electronics (Apple Store, Best Buy), general online retail
- Entertainment: bars, concerts, movies, events, Total Wine, alcohol
- Health: CVS, Walgreens, pharmacies, doctors, dentists, gym memberships (Equinox, Planet Fitness)
- Subscriptions: Netflix, Spotify, Hulu, Apple.com/bill, Adobe, Zoom, Notion, ANTHROPIC *API, recurring SaaS
- Transfer: Zelle, Venmo, account-to-account transfers, savings transfers. Do NOT use Transfer for credit card autopay.
- Other: truly unrecognizable merchants only. When in doubt, pick the most likely category above.

Each transaction includes an amount in dollars. Use it as context when the merchant name is ambiguous:
- A small Starbucks charge ($5) is Coffee Shop; a large one ($200+) might be catering
- A small airline charge ($25-75) is likely a fee (Transport); a large one ($300+) is a flight (Travel)
- Large one-time charges at a merchant that's usually small may indicate a different purchase type

Also provide a short subcategory (2-3 words). Examples:
{"id":"tx1","category":"Groceries","subcategory":"Supermarket"}
{"id":"tx2","category":"Dining","subcategory":"Food Delivery"}
{"id":"tx3","category":"Transport","subcategory":"Gas Station"}
{"id":"tx4","category":"Travel","subcategory":"Hotel"}
{"id":"tx5","category":"Subscriptions","subcategory":"Streaming"}
{"id":"tx6","category":"Income","subcategory":"Payroll"}
{"id":"tx7","category":"Housing","subcategory":"Rent"}

IMPORTANT: Respond ONLY with a valid JSON array. No markdown, no explanation, no code fences. Each element: {"id": "...", "category": "...", "subcategory": "..."}`

const DETAILED_SYSTEM_PROMPT = `You are a personal finance categorization assistant. Your job is to categorize bank transactions with a precise subcategory.

For each transaction, assign EXACTLY one category AND one subcategory from the lists below (use exact spelling):

Housing:       Rent/Mortgage | Utilities | Internet/Cable | Phone Bill | Insurance
Childcare:     Daycare | Preschool | After School | Summer Camp | Nanny/Babysitter
Education:     Tuition | Student Loan | Tutoring | Online Course | Test Prep
Groceries:     Supermarket | Warehouse Club | Grocery Delivery | Specialty Food
Dining:        Restaurant | Coffee Shop | Food Delivery | Fast Food | Bar
Transport:     Gas Station | Rideshare | Parking | Public Transit | Auto Insurance
Travel:        Flight | Hotel | Vacation Rental | Car Rental
Shopping:      Online Retail | Department Store | Electronics | Clothing
Entertainment: Concert/Event | Movies/Theater | Nightlife | Gaming
Health:        Pharmacy | Doctor/Medical | Dentist | Vision | Gym
Subscriptions: Streaming | Software/SaaS | News/Media | Cloud Storage
Income:        Payroll | Freelance | Interest | Tax Refund | Other Income
Transfer:      Transfer
Other:         Other | Peer Payment | Card Payment

Category rules:
- Income: salary, payroll, direct deposits, interest earned, tax refunds, side job payments, freelance deposits
- Housing: rent, mortgage, utilities (electric, gas, water), internet/cable, renters/home insurance, phone bill (AT&T, Comcast)
- Childcare: daycare centers (Bright Horizons, KinderCare, Goddard School, Primrose), preschools, after-school programs, summer camps, nanny/babysitter payments, au pair agencies
- Education: private school tuition, college tuition, student loan payments (Navient, Nelnet), tutoring (Kumon, Sylvan, Wyzant), online courses (Coursera, Udemy), test prep (Kaplan, Princeton Review), 529 plan contributions
- Groceries: supermarkets and warehouse stores for food (Whole Foods, Trader Joe's, Costco, Sainsbury's, Tesco, M&S Food, Instacart delivery)
- Dining: restaurants, coffee shops (Starbucks, Blue Bottle, Costa, Pret A Manger), food delivery apps (DoorDash, GrubHub, Uber Eats, Deliveroo), fast food (Chipotle, McDonald's), Sweetgreen
- Transport: gas stations (Shell, Costco Gas), parking, rideshare trips (Uber trip, Lyft), public transit (Oyster/TfL), auto insurance, car payments
- Travel: flights (Delta, American, United), hotels (Marriott, Hilton, Hyatt), Airbnb, vacation rentals
- Shopping: Amazon, Target, retail stores, clothing, electronics (Apple Store, Best Buy), general online retail
- Entertainment: bars, concerts, movies, events, Total Wine, alcohol
- Health: CVS, Walgreens, pharmacies, doctors, dentists, gym memberships (Equinox, Planet Fitness)
- Subscriptions: Netflix, Spotify, Hulu, Apple.com/bill, Adobe, Zoom, Notion, ANTHROPIC *API, recurring SaaS
- Transfer: Zelle, Venmo, account-to-account transfers, savings transfers. Do NOT use Transfer for credit card autopay.
- Other: truly unrecognizable merchants only. When in doubt, pick the most likely category above.

Each transaction includes an amount in dollars. Use it as context when the merchant name is ambiguous:
- A small Starbucks charge ($5) is Coffee Shop; a large one ($200+) might be catering
- A small airline charge ($25-75) is likely a fee (Transport); a large one ($300+) is a flight (Travel)
- Large one-time charges at a merchant that's usually small may indicate a different purchase type

Pick the closest subcategory from the list for that category. If nothing fits, use the category name itself (e.g. "Other" for Other).

Examples:
{"id":"tx1","category":"Groceries","subcategory":"Supermarket"}
{"id":"tx2","category":"Dining","subcategory":"Food Delivery"}
{"id":"tx3","category":"Transport","subcategory":"Gas Station"}
{"id":"tx4","category":"Travel","subcategory":"Hotel"}
{"id":"tx5","category":"Subscriptions","subcategory":"Software/SaaS"}
{"id":"tx6","category":"Income","subcategory":"Payroll"}
{"id":"tx7","category":"Housing","subcategory":"Rent/Mortgage"}
{"id":"tx8","category":"Dining","subcategory":"Coffee Shop"}

IMPORTANT: Respond ONLY with a valid JSON array. No markdown, no explanation, no code fences. Each element: {"id": "...", "category": "...", "subcategory": "..."}`

const BATCH_SIZE = 50
const CONCURRENCY = 5

function normalizeCategory(raw: string): string {
  return resolveCategoryAlias(raw) ?? 'Other'
}

/** Clamp a Claude-returned subcategory to the taxonomy list for detailed mode.
 *  Returns the subcategory unchanged if it's already valid, falls back to
 *  the category name if it's unrecognized.
 *  @internal exported for testing */
export function normalizeSubcategory(category: string, subcategory: string): string {
  const allowed = SUBCATEGORY_TAXONOMY[category]
  if (!allowed) return subcategory          // unknown category — pass through
  if (allowed.includes(subcategory)) return subcategory
  // Case-insensitive match
  const lower = subcategory.toLowerCase()
  const match = allowed.find((s) => s.toLowerCase() === lower)
  if (match) return match
  // No match — fall back to category name as the "Other" stand-in
  return category
}

/** Parse and validate a batch response from Claude. Throws with a descriptive message on any issue. */
function parseBatchResponse(text: string, requestedIds: string[], mode = 'simple'): CategorizationResult[] {
  if (!text.trim()) {
    throw new Error('Claude returned an empty response for a categorization batch.')
  }

  if (import.meta.env.DEV && requestedIds[0]) {
    console.debug('[categorize] raw response (first 500 chars):', text.substring(0, 500))
  }

  let parsed: unknown
  try {
    // Strip markdown code fences if Claude wrapped the JSON (e.g. ```json ... ```)
    const stripped = text.replace(/^```(?:json)?\s*/i, '').replace(/\s*```\s*$/, '').trim()
    parsed = JSON.parse(stripped)
  } catch {
    throw new Error(
      `Claude returned non-JSON for a categorization batch. Raw response: ${text.substring(0, 200)}`,
    )
  }

  if (!Array.isArray(parsed)) {
    throw new Error(
      `Expected an array from Claude, got: ${typeof parsed}. Response: ${text.substring(0, 200)}`,
    )
  }

  const results: CategorizationResult[] = []
  const returnedIds = new Set<string>()

  for (const item of parsed) {
    if (typeof item !== 'object' || item === null) {
      // Skip malformed items rather than losing the whole batch
      continue
    }
    const obj = item as Record<string, unknown>

    if (typeof obj['id'] !== 'string' || !obj['id']) {
      continue
    }
    if (typeof obj['category'] === 'string') {
      obj['category'] = normalizeCategory(obj['category'])
    } else {
      obj['category'] = 'Other'
    }
    if (typeof obj['subcategory'] !== 'string') {
      obj['subcategory'] = ''
    }
    // In detailed mode, clamp subcategory to the fixed taxonomy
    if (mode === 'detailed') {
      obj['subcategory'] = normalizeSubcategory(
        obj['category'] as string,
        obj['subcategory'] as string,
      )
    }

    returnedIds.add(obj['id'] as string)
    results.push({
      id: obj['id'] as string,
      category: obj['category'] as string,
      subcategory: obj['subcategory'] as string,
    })
  }

  if (import.meta.env.DEV) {
    const dist: Record<string, number> = {}
    for (const r of results) dist[r.category] = (dist[r.category] ?? 0) + 1
    console.debug('[categorize] batch category distribution:', dist)
  }

  // Warn about missing IDs — fill them in as 'Other' so no transaction is silently dropped
  for (const id of requestedIds) {
    if (!returnedIds.has(id)) {
      results.push({ id, category: 'Other', subcategory: '' })
    }
  }

  return results
}

/**
 * One answer per transaction, except the rows of a batch Claude declines: those are left out,
 * so each keeps whatever it had (lib/mergeCategorization.ts), and the caller can count them.
 */
export async function categorizeTransactions(
  transactions: Transaction[],
  apiKey: string,
  onProgress?: (done: number, total: number) => void,
  signal?: AbortSignal,
  /** 'simple' | 'detailed' — used as cache key discriminator */
  mode = 'simple',
): Promise<CategorizationResult[]> {
  const total = transactions.length
  const allResults: CategorizationResult[] = []
  let done = 0

  // Layer 1: Static merchant pre-classification — known merchants skip API entirely
  const afterMerchantLookup: Transaction[] = []
  for (const tx of transactions) {
    const match = classifyByMerchant(tx.description, tx.type)
    if (match) {
      allResults.push({ id: tx.id, category: match.category, subcategory: match.subcategory })
      done++
    } else {
      afterMerchantLookup.push(tx)
    }
  }

  // Layer 2: Resolve cache hits — only send remaining misses to Claude
  const cacheMisses: Transaction[] = []
  for (const tx of afterMerchantLookup) {
    const cached = getCached(tx.description, tx.type, mode)
    if (cached) {
      allResults.push({ id: tx.id, ...cached })
      done++
    } else {
      cacheMisses.push(tx)
    }
  }
  onProgress?.(done, total)

  // Split misses into batches
  const batches: Transaction[][] = []
  for (let i = 0; i < cacheMisses.length; i += BATCH_SIZE) {
    batches.push(cacheMisses.slice(i, i + BATCH_SIZE))
  }

  // Constructed lazily — a keyed run where everything resolves offline/cache should never
  // pay for a client it doesn't use.
  let client: Anthropic | null = null
  const getClient = (): Anthropic => {
    if (!client) client = new Anthropic({ apiKey, dangerouslyAllowBrowser: true })
    return client
  }

  const runBatch = async (batch: Transaction[]): Promise<CategorizationResult[]> => {
    if (signal?.aborted) throw new Error('Categorization cancelled.')
    const items = batch.map((tx) => ({ id: tx.id, description: apiDescription(tx.description), amount: tx.amount }))
    const requestedIds = batch.map((tx) => tx.id)

    const MAX_ATTEMPTS = 3
    let lastError: unknown
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
      if (signal?.aborted) throw new Error('Categorization cancelled.')
      try {
        const response = await getClient().messages.create({
          ...CLAUDE_REQUEST,
          system: mode === 'detailed' ? DETAILED_SYSTEM_PROMPT : SYSTEM_PROMPT,
          messages: [{ role: 'user', content: JSON.stringify(items) }],
        })
        // A reply that lands after a cancel isn't cached: a visit forgotten meanwhile cleared the cache
        if (signal?.aborted) throw new Error('Categorization cancelled.')
        const text = replyText(response)
        const results = parseBatchResponse(text, requestedIds, mode)
        // Write answers to cache; not a skipped row's placeholder, so a retry reaches Claude
        const txMap = new Map(batch.map((tx) => [tx.id, tx]))
        for (const r of results) {
          const tx = txMap.get(r.id)
          if (tx && !isSkippedPlaceholder(r)) setCached(tx.description, tx.type, mode, { category: r.category, subcategory: r.subcategory })
        }
        return results
      } catch (err) {
        // A declined batch isn't retried, and its rows get no answer: they keep what they had,
        // uncached, and the rest of the run still lands
        if (err instanceof ClaudeDeclinedError) return []
        lastError = err
        if (signal?.aborted) throw new Error('Categorization cancelled.', { cause: err })
        if (attempt < MAX_ATTEMPTS) {
          // Exponential backoff: 2s, 4s
          await new Promise((res) => setTimeout(res, 1000 * 2 ** attempt))
        }
      }
    }
    throw lastError
  }

  // Run batches with bounded concurrency
  for (let i = 0; i < batches.length; i += CONCURRENCY) {
    if (signal?.aborted) throw new Error('Categorization cancelled.')
    const group = batches.slice(i, i + CONCURRENCY)
    const groupResults = await Promise.all(group.map(runBatch))
    for (const batchResults of groupResults) {
      allResults.push(...batchResults)
      done += batchResults.length
    }
    onProgress?.(Math.min(done, total), total)
  }

  return allResults
}
