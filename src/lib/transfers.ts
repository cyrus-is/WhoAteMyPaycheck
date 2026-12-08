import type { Transaction } from './types'

/**
 * Phase 1 — descriptions that are transfers on their own: transfer services, account-to-account
 * moves, and the card-side line a card issuer writes when it receives a payment.
 *
 * Intentionally NOT matching bare "payment" or "autopay" — too broad and would flag real
 * expenses (e.g. "PAYMENT TO DENTIST", "INSURANCE AUTOPAY"). Only exact bank phrases below.
 */
const TRANSFER_PATTERNS = [
  /\bzelle\b/i,
  /\bvenmo\b/i,
  /cashapp|cash\s+app/i,
  /\bpaypal\s+transfer/i,              // "PayPal Transfer" — not "PayPal *MERCHANT"
  /online\s+transfer/i,
  /account\s+transfer/i,
  /internal\s+transfer/i,
  /ach\s+transfer/i,
  /wire\s+transfer/i,
  /funds\s+transfer/i,
  /transfer\s+(from|to)\b/i,           // "Transfer from Checking", "Transfer to Savings"
  /\bxfer\b/i,
  // Credit card payments — the card-side credit issuers write when a payment arrives.
  // Issuers vary the punctuation: "PAYMENT THANK YOU", "ONLINE PAYMENT - THANK YOU",
  // "AUTOMATIC PAYMENT - THANK YOU", "PAYMENT, THANK YOU", "THANK YOU FOR YOUR PAYMENT".
  /autopay\s+payment/i,                // "AUTOPAY PAYMENT - THANK YOU" (Amex)
  /payment\W+thank\s*you/i,
  /thank\s*you\s+for\s+(?:your\s+)?payment/i,
  /credit\s+card\s+payment/i,          // generic CC payment line on checking side
  /\bautopay\b.*\bcredit\b/i,          // "AUTOPAY CREDIT" variations
]

/**
 * Phase 2 pairs rows only when both sides read like money moving between accounts: the debit
 * like a transfer or payment going out, the credit like a transfer, deposit or payment
 * arriving. Requiring both matters. A card-side "PAYMENT THANK YOU" credit must not claim a
 * same-amount purchase on another card, and a bill payment must not claim an unrelated
 * reimbursement.
 */
const OUTGOING_HINT =
  /\b(?:transfer|xfer|trnsfr|trf|payment|pymt|pmt|autopay|auto\s*pay|e-?pay|e-?payment|crcardpmt|withdrawal|ach)\b/i
const INCOMING_HINT =
  /\b(?:transfer|xfer|trnsfr|trf|deposit|dep|payment|pymt|pmt|autopay|ach)\b/i

/** Paychecks are never one side of an internal transfer, even when the amount matches. */
const PAYROLL = /\bpayroll\b|\bdir(?:ect)?\s*dep\b|\bsalary\b/i

/** ACH between institutions can take three business days; a holiday weekend adds two more. */
const PAIR_WINDOW_DAYS = 7
const DAY_MS = 86_400_000

/** Whole calendar days between two parser dates (local midnight), immune to a DST hour. */
const daysApart = (a: Date, b: Date): number => Math.round(Math.abs(a.getTime() - b.getTime()) / DAY_MS)

const toCents = (amount: number): number => Math.round(amount * 100)

/**
 * Match transactions that are transfers between the user's own accounts.
 *
 * Phase 1 flags descriptions that are transfers on their own (see TRANSFER_PATTERNS).
 *
 * Phase 2 pairs a debit in one file with a credit in another: the two sides of one transfer
 * or card payment. A pair needs the exact same amount to the cent, dates at most
 * PAIR_WINDOW_DAYS apart, and a hint on each side (OUTGOING_HINT, INCOMING_HINT). Pairing is
 * one-to-one, closest dates first, so one card payment cannot cancel several similar-sized
 * rows. Phase 1 rows stay eligible as partners: that is what catches a checking-side card
 * payment ("... CRD AUTOPAY") that no Phase 1 pattern knows, by its card-side counterpart.
 *
 * Rows within one file are never paired: without account identity a same-file debit and
 * credit are as likely to be a charge and its refund as a transfer.
 */
export function detectTransfers(transactions: Transaction[]): Set<string> {
  const transferIds = new Set<string>()

  for (const tx of transactions) {
    if (TRANSFER_PATTERNS.some((p) => p.test(tx.description))) {
      transferIds.add(tx.id)
    }
  }

  for (const [debitId, creditId] of pairAcrossFiles(transactions)) {
    transferIds.add(debitId)
    transferIds.add(creditId)
  }

  return transferIds
}

interface PairCandidate {
  debit: Transaction
  credit: Transaction
  days: number
}

function pairAcrossFiles(transactions: Transaction[]): Array<[string, string]> {
  const creditsByCents = new Map<number, Transaction[]>()
  for (const tx of transactions) {
    if (tx.type !== 'credit' || PAYROLL.test(tx.description) || !INCOMING_HINT.test(tx.description)) continue
    const key = toCents(tx.amount)
    const bucket = creditsByCents.get(key)
    if (bucket) bucket.push(tx)
    else creditsByCents.set(key, [tx])
  }

  const candidates: PairCandidate[] = []
  for (const debit of transactions) {
    if (debit.type !== 'debit' || !OUTGOING_HINT.test(debit.description)) continue
    const bucket = creditsByCents.get(toCents(debit.amount))
    if (!bucket) continue
    for (const credit of bucket) {
      if (credit.sourceFile === debit.sourceFile) continue
      const days = daysApart(debit.date, credit.date)
      if (days > PAIR_WINDOW_DAYS) continue
      candidates.push({ debit, credit, days })
    }
  }

  // Closest dates first; Array.prototype.sort is stable, so ties keep input order.
  candidates.sort((a, b) => a.days - b.days)

  const used = new Set<string>()
  const pairs: Array<[string, string]> = []
  for (const { debit, credit } of candidates) {
    if (used.has(debit.id) || used.has(credit.id)) continue
    used.add(debit.id)
    used.add(credit.id)
    pairs.push([debit.id, credit.id])
  }
  return pairs
}
