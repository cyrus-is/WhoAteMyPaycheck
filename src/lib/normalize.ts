/**
 * Shared merchant and income source normalization utilities.
 * Used by sankey.ts (tooltip vendor grouping) and recurring.ts / budget.ts
 * (recurring detection and budget generation).
 */

import { classifyAsStore, classifyByMerchant } from './merchantLookup'
import type { ClassificationResult } from './merchantLookup'
import { earlierStrips, stripPaymentPrefix } from './paymentPrefix'
import { peerParty } from './transfers'
import { normalizeMerchant } from './merchant'
import { decodeEntities } from './htmlEntities'

/** Strip a disambiguating "(...)" suffix from a merchant rule name, e.g.
 *  "Uber (ride)" -> "Uber", "AT&T (generic)" -> "AT&T". Those suffixes exist to keep
 *  merchantLookup.ts's rules readable for developers; they're not meant for display. */
function cleanDisplayName(name: string): string {
  return name.replace(/\s*\([^)]*\)\s*$/, '')
}

/**
 * The vendor a peer payment is shown under: the app and the payee ("Zelle Jane Sitter"), or the
 * app alone when the line names nobody ("VENMO PAYMENT 1023456789": "Venmo"). Not the raw line,
 * whose IDs and dates would make each payment its own vendor. Undefined for anything else.
 */
function peerVendor(description: string): string | undefined {
  const party = peerParty(description)
  if (!party) return undefined
  const name = party.name.map((w) => w[0] + w.slice(1).toLowerCase()).join(' ')
  return name === '' ? party.app : `${party.app} ${name}`
}

/**
 * Normalize a vendor description to a clean, groupable name.
 * Built on the same merchant identity used for classification (merchantLookup.ts /
 * merchant.ts) so a Sankey tooltip and a categorized transaction never disagree about
 * what merchant a description refers to (docs/classification-improvement-fable.md §1.2/§2.A).
 *
 * Generic keyword-rule matches (match.generic — "Restaurant", "Rent", "Medical Clinic"…)
 * are category signals, not merchant identities: many unrelated real-world merchants match
 * the same generic rule, so using the rule name here would group distinct businesses (two
 * different apartment complexes, two different clinics) into one vendor bucket. Those fall
 * through to the canonical text instead, same as an unmatched description.
 *
 * A name to show and group by: HTML entities some banks write ("&AMP;") are decoded first, before
 * the name is shortened. classifyByMerchant decodes the description itself, so it is given the text
 * as written: nothing is decoded twice. The payment words before a store's name (stripPaymentPrefix)
 * are left out, so a store paid by phone is the same store: "APLPAY SOME STORE" is "SOME STORE".
 * Budget line types are kept by it (storeTypes.ts), and found by earlierVendorNames' too.
 */
export function normalizeVendorName(description: string): string {
  const text = decodeEntities(description)
  return vendorName(text, classifyByMerchant(description), stripPaymentPrefix(text))
}

/**
 * The names earlier versions of normalizeVendorName gave a store, where they aren't its name now
 * (earlierStrips): with every payment word on ("APLPAY SOME STORE", "ACH DEBIT: SOME STORE"), then
 * with the ones before a colon or a hyphen still on ("DEBIT: SOME STORE"), where it is now "SOME
 * STORE". None for a description with no such words. Budget line types picked then are kept by them
 * (storeTypes.ts), so they are still found (budgetStores.ts)
 */
export function earlierVendorNames(description: string): string[] {
  const text = decodeEntities(description)
  const now = normalizeVendorName(description)
  const names = earlierStrips(text).map((store) => vendorName(text, classifyAsStore(description, store), store))
  return [...new Set(names)].filter((name) => name !== now)
}

/** The vendor's name: the merchant matched, else a peer payment's, else the store's name (`store`) as normalizeMerchant has it */
function vendorName(text: string, match: ClassificationResult | null, store: string): string {
  if (match && !match.generic) return cleanDisplayName(match.merchant)
  const peer = peerVendor(text)
  if (peer) return peer

  const { canonical } = normalizeMerchant(store)
  if (!canonical) return store.trim()
  return canonical.length > 28 ? canonical.substring(0, 28) + '…' : canonical
}

/**
 * Return true if the description looks like a merchant/vendor credit rather than income.
 * Used by budget generation to exclude retail refunds, restaurant credits, etc. that
 * banks may label as a non-expense category when the real category is a purchase reversal.
 */

// Patterns beyond classifyByMerchant — generic vendor-type words (or bank-shorthand brand
// abbreviations too ambiguous to classify, e.g. bare "M&S") that can't be income.
const VENDOR_INDICATOR_PATTERNS: RegExp[] = [
  /\brestaurant\b/i,
  /\bcafe\b|\bcoffee\s*shop\b|\bcoffee\s*house\b/i,
  /\bpub\b|\btavern\b|\bbar\b/i,
  /\bsupermarket\b|\bgrocery\b|\bgroceries\b/i,
  /\bpharmacy\b|\bchemist\b/i,
  /\bretail\b|\boutlet\b|\bshop\b(?!\s*\w+\s+payment)/i,
  /\bdeli\b|\bbakery\b|\bbutcher\b/i,
  /\bdaycare\b|\bchildcare\b|\bchild\s*care\b|\bpreschool\b/i,
  /\btuition\b|\bstudent\s*loan\b/i,
  /\bm&s\b/i,
]

export function isMerchantCredit(description: string): boolean {
  // A classified merchant is only a "credit that isn't income" if the merchant itself is
  // a spending category (Amazon, Tesco…) — classifyByMerchant also resolves real income
  // (payroll, freelance, bonuses…), which must NOT be excluded here. Typed as a credit so
  // debit-only rules (a brokerage contribution, a card payment) don't claim money coming in.
  const match = classifyByMerchant(description, 'credit')
  if (match && match.category !== 'Income') return true
  const text = decodeEntities(description)
  return VENDOR_INDICATOR_PATTERNS.some((pattern) => pattern.test(text))
}

/** An `&…;` run, as an HTML entity is written */
const ENTITY_RUN = /&#?[0-9a-z]+;/gi

/** Where to cut text to `length` characters: past the ";" of an `&…;` run the cut would land inside */
function cutAt(text: string, length: number): number {
  for (const run of text.matchAll(ENTITY_RUN)) {
    const end = run.index + run[0].length
    if (run.index < length && end > length) return end
  }
  return length
}

/**
 * Normalize an income source description to a clean label. Left as the bank wrote it, HTML
 * entities included: a saved budget's income lines are matched to this visit's income by it.
 * Decode it where it is shown. A long one is shortened to 28 characters, or to the end of an
 * entity the cut would split, so it still decodes whole ("&AMP;…", not "&AM…").
 */
export function normalizeSource(description: string): string {
  if (/payroll|salary|direct.dep|employer|ach.credit/i.test(description)) return 'Salary'
  if (/interest/i.test(description)) return 'Interest'
  if (/dividend/i.test(description)) return 'Dividends'
  if (/zelle|venmo|cashapp|paypal/i.test(description)) return 'Peer Transfer'
  if (/refund|return/i.test(description)) return 'Refunds'
  if (description.length <= 28) return description
  const end = cutAt(description, 28)
  return end < description.length ? description.substring(0, end) + '…' : description
}
