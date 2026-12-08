import type { Transaction } from './types'

/**
 * Phase 1 — descriptions that are transfers on their own, whichever way the money moves.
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
]

/**
 * Phase 1, credits only — the line a card issuer writes on the card statement when a payment
 * arrives. It is never income. Issuers vary the punctuation: "PAYMENT THANK YOU", "ONLINE
 * PAYMENT - THANK YOU", "AUTOMATIC PAYMENT - THANK YOU", "THANK YOU FOR YOUR PAYMENT".
 * Card-side wording these miss ("MOBILE PYMT") can still pair with a bank-account debit
 * worded like a card payment (see isPairable).
 *
 * The bank-account side of the same payment (a debit) is a transfer only when Phase 2 pairs it
 * with this line. Unpaired, it is the only record of that card's spending in the loaded files,
 * so it stays spending.
 */
const CARD_PAYMENT_RECEIVED = [
  /autopay\s+payment/i,                // "AUTOPAY PAYMENT - THANK YOU" (Amex)
  /\bpayment\b.*\bthank\s*you\b/i,     // "PAYMENT THANK YOU", "PAYMENT RECEIVED - THANK YOU"
  /thank\s*you\s+for\s+(?:your\s+)?payment/i,
  /credit\s+card\s+payment/i,
  /\bautopay\b.*\bcredit\b/i,          // "AUTOPAY CREDIT" variations
]

// Phase 2 vocabulary. A pair needs a specific reason to be one transfer, not just two rows
// that happen to share an amount (see isPairable).
const TRANSFER_WORD = /\b(?:transfer|xfer|trnsfr|trf|tfr)\b/i
const P2P_WORD = /\bzelle\b|\bvenmo\b|cash\s*app/i
const ACH_WORD = /\bach\b/i
/** The other side of a transfer: not generic "payment" or "debit", which every bill has. */
const MONEY_MOVEMENT_WORD = /\b(?:transfer|xfer|trnsfr|trf|tfr|deposit|dep|ach)\b/i
const PAYMENT_WORD = /\b(?:payment|pymt|pmt)\b/i
/**
 * How a bank account words a payment to a card issuer: card-specific tokens, or an issuer's
 * name with payment wording. Not a bare "EPAY", which utilities and billers use too, nor
 * "CARD PAYMENT", which UK banks write on every debit-card purchase.
 */
const CARD_PAYMENT_SENT =
  /\bcrd\s*(?:auto\s*pay|epay|pmt|pymt)\b|\bcrcardpmt\b|\bcardmember\s*serv|\bapplecard\b|\bcredit\s*card\s*(?:auto\s*pay|pmt|pymt|payment|epay)\b|\bcreditcard\b|\bcard\s*(?:pmt|pymt|autopay|auto\s*pay)\b|\b(?:amex|american\s+express|discover|citi|capital\s+one|barclaycard|synchrony)\b.*\b(?:autopay|auto\s*pay|pmt|pymt|payment|e-?payment|epay)\b/i
const LOAN_WORD = /\bmortgage\b|\bmtg\b|\bloan\b/i
/** Paychecks are never one side of an internal transfer, even when the amount matches. */
const PAYROLL = /\bpayroll\b|\bpayrl\b|\bpaycheck\b|\bdir(?:ect)?\s*dep(?:osit)?\b|\bsalary\b|\badp\b|\bgusto\b|\bpaychex\b/i

/** ACH between institutions can take three business days; a holiday weekend adds two more. */
const PAIR_WINDOW_DAYS = 7
const DAY_MS = 86_400_000

/** Calendar-day number of a date's local year/month/day: ignores time of day and DST. */
const dayNumber = (d: Date): number => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY_MS

const toCents = (amount: number): number => Math.round(amount * 100)

const isCardPaymentReceived = (tx: Transaction): boolean =>
  tx.type === 'credit' && CARD_PAYMENT_RECEIVED.some((p) => p.test(tx.description))

/**
 * Whether a debit and a credit of the same amount read like two sides of one transfer:
 * - a card-side payment line pairs only with a debit worded like a card payment or transfer,
 *   so it can't claim a same-amount bill ("PAYMENT TO DENTIST") or purchase; and a debit
 *   worded like a card payment pairs with any payment-worded credit ("MOBILE PYMT");
 * - a peer payment pairs only with a peer payment or transfer, so a friend's Zelle can't claim
 *   a same-amount bill ("VERIZON AUTOPAY");
 * - anything else needs a transfer word on one side and money-movement wording on the other,
 *   or ACH on both, so an ATM withdrawal and a check deposit don't cancel each other out.
 */
function isPairable(debit: Transaction, credit: Transaction): boolean {
  const out = debit.description
  const into = credit.description
  const cardPaymentSent = CARD_PAYMENT_SENT.test(out) && !LOAN_WORD.test(out)
  if (isCardPaymentReceived(credit)) return cardPaymentSent || TRANSFER_WORD.test(out)
  if (cardPaymentSent && PAYMENT_WORD.test(into)) return true
  if (P2P_WORD.test(out) || P2P_WORD.test(into)) {
    return (P2P_WORD.test(out) || TRANSFER_WORD.test(out)) && (P2P_WORD.test(into) || TRANSFER_WORD.test(into))
  }
  return (
    (TRANSFER_WORD.test(out) && MONEY_MOVEMENT_WORD.test(into)) ||
    (TRANSFER_WORD.test(into) && MONEY_MOVEMENT_WORD.test(out)) ||
    (ACH_WORD.test(out) && ACH_WORD.test(into))
  )
}

/**
 * Match transactions that are transfers between the user's own accounts.
 *
 * Phase 1 flags descriptions that are transfers on their own (TRANSFER_PATTERNS), and
 * card-side payment credits (CARD_PAYMENT_RECEIVED).
 *
 * Phase 2 pairs a debit in one file with a credit in another: the two sides of one transfer
 * or card payment. A pair needs the exact same amount to the cent, dates at most
 * PAIR_WINDOW_DAYS calendar days apart, and wording that fits (isPairable). Pairing is
 * one-to-one, closest dates first, so one card payment cannot cancel several similar-sized
 * rows. Phase 1 rows stay eligible as partners: that is how a checking-side card payment
 * ("... CRD AUTOPAY") becomes a transfer, by its card-side counterpart.
 *
 * Rows within one file are never paired: without account identity a same-file debit and
 * credit are as likely to be a charge and its refund as a transfer.
 */
export function detectTransfers(transactions: Transaction[]): Set<string> {
  const transferIds = new Set<string>()

  for (const tx of transactions) {
    if (isCardPaymentReceived(tx) || TRANSFER_PATTERNS.some((p) => p.test(tx.description))) {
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
    if (tx.type !== 'credit' || PAYROLL.test(tx.description)) continue
    const key = toCents(tx.amount)
    const bucket = creditsByCents.get(key)
    if (bucket) bucket.push(tx)
    else creditsByCents.set(key, [tx])
  }

  const candidates: PairCandidate[] = []
  for (const debit of transactions) {
    if (debit.type !== 'debit') continue
    const bucket = creditsByCents.get(toCents(debit.amount))
    if (!bucket) continue
    for (const credit of bucket) {
      if (credit.sourceFile === debit.sourceFile) continue
      const days = Math.abs(dayNumber(debit.date) - dayNumber(credit.date))
      if (days > PAIR_WINDOW_DAYS) continue
      if (!isPairable(debit, credit)) continue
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
