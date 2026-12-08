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
/**
 * Terser card-side wording ("MOBILE PYMT", "ONLINE PAYMENT"). A bank account can show the same
 * words on real income, so these count only when paired with a debit worded like a card
 * payment, never on their own in Phase 1.
 */
const CARD_SIDE_PAYMENT = /\b(?:mobile|online|web|internet|electronic|automatic)\s+(?:pymt|pmt|payment)\b(?!.*\b(?:from|refund|reversal)\b)/i

// Phase 2 vocabulary. A pair needs specific evidence that two rows are one transfer: hiding two
// real rows as a false pair is worse than leaving a true pair unmatched, which stays visible.
const TRANSFER_WORD = /\b(?:transfer|xfer|trnsfr|trf|tfr)\b/i
const P2P_WORD = /\bzelle\b|\bvenmo\b|cash\s*app/i
/** A plain incoming deposit, not a check, cash, a bonus, a refund or other income. */
const PLAIN_DEPOSIT =
  /^(?!.*\b(?:mobile|remote|check|cash|atm|bonus|rewards?|interest|dividend|refund|rebate|reimb\w*|claim|tax|irs|treas)\b).*\b(?:deposit|dep|ach)\b/i
/** A plain outgoing withdrawal, not a purchase, a bill, a premium or a loan payment. */
const PLAIN_WITHDRAWAL =
  /^(?!.*\b(?:atm|cash|check|pos|purchase|card|ins|insurance|premium|loan|mortgage|mtg|tax|irs|bill|payment|pymt|pmt)\b).*\b(?:withdrawal|wd|ach|debit)\b/i

const NOT_A_CARD = String.raw`(?!.*\b(?:mortgage|mtg|loan|heloc|lease|ins|insurance|auto\s+(?:loan|fin|finance|pmt|pymt|payment))\b)`
const CARD_TOKEN = String.raw`\bcrd\s*(?:auto\s*pay|epay|pmt|pymt)\b|\bcrcardpmt\b|\bcc\s*(?:pmt|pymt|payment)\b|\bccpa?ymt\b|\bcardmember\s*serv|\bapplecard\b|\bbarclaycard\b|\bcredit\s*card\s*(?:auto\s*pay|pmt|pymt|payment|epay)\b|\bcreditcard\b|\bcard\s*(?:pmt|pymt|autopay|auto\s*pay)\b`
const ISSUER = String.raw`\b(?:amex|american\s+express|discover|citi|capital\s+one|synchrony|chase|wells\s+fargo|bank\s+of\s+america|bk\s+of\s+amer|us\s+bank|usaa)\b`
const PAY = String.raw`\b(?:autopay|auto\s*pay|pmt|pymt|payment|e-?payment|epay)\b`
/**
 * How a bank account words a payment to a card issuer: card-specific tokens, or an issuer's
 * name with payment wording in either order ("CITI AUTOPAY", "ACH PMT AMEX"). Not a bare
 * "EPAY", which utilities use too, nor "CARD PAYMENT", which UK banks write on every debit-card
 * purchase; and not a bank's loan, lease or insurance payment ("WELLS FARGO AUTO PAYMENT").
 */
const CARD_PAYMENT_SENT = new RegExp(`^${NOT_A_CARD}.*(?:${CARD_TOKEN}|${ISSUER}.*${PAY}|${PAY}.*${ISSUER})`, 'i')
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
 * How strongly a same-amount debit and credit read as two sides of one transfer; 0 if not.
 * Pairing takes stronger readings first, so a weak one never takes a partner from a strong one:
 *  3 — a card-side payment line, and a debit worded like a card payment (CARD_PAYMENT_SENT);
 *  2 — terser card-side wording and a card-payment debit; a card-side payment line and a
 *      transfer-worded debit; a transfer word on both sides; or a peer payment on both sides;
 *  1 — a transfer word on one side and a plain deposit or withdrawal on the other.
 * Never: a peer payment with anything but a peer payment; a card-side payment with a bill;
 * ACH alone, which most electronic bills and income carry; a check, cash or bonus deposit.
 */
function pairStrength(debit: Transaction, credit: Transaction): number {
  const out = debit.description
  const into = credit.description
  if (P2P_WORD.test(out) || P2P_WORD.test(into)) return P2P_WORD.test(out) && P2P_WORD.test(into) ? 2 : 0
  if (isCardPaymentReceived(credit)) {
    if (CARD_PAYMENT_SENT.test(out)) return 3
    return TRANSFER_WORD.test(out) ? 2 : 0
  }
  if (CARD_PAYMENT_SENT.test(out)) return CARD_SIDE_PAYMENT.test(into) ? 2 : 0
  const outTransfer = TRANSFER_WORD.test(out)
  const intoTransfer = TRANSFER_WORD.test(into)
  if (outTransfer && intoTransfer) return 2
  if ((outTransfer && PLAIN_DEPOSIT.test(into)) || (intoTransfer && PLAIN_WITHDRAWAL.test(out))) return 1
  return 0
}

/**
 * Match transactions that are transfers between the user's own accounts.
 *
 * Phase 1 flags descriptions that are transfers on their own (TRANSFER_PATTERNS), and
 * card-side payment credits (CARD_PAYMENT_RECEIVED).
 *
 * Phase 2 pairs a debit in one file with a credit in another: the two sides of one transfer
 * or card payment. A pair needs the exact same amount to the cent, dates at most
 * PAIR_WINDOW_DAYS calendar days apart, and wording that fits (pairStrength). Pairing is
 * one-to-one, so one card payment cannot cancel several similar-sized rows: strongest
 * wording first, then closest dates, then the rows with the fewest other candidates (so a
 * row with one possible partner isn't left unpaired by a row that had a choice). Phase 1 rows stay eligible as partners: that is how a checking-side card payment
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
  strength: number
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
      const strength = pairStrength(debit, credit)
      if (strength === 0) continue
      candidates.push({ debit, credit, strength, days })
    }
  }

  const alternatives = new Map<string, number>()
  for (const { debit, credit } of candidates) {
    alternatives.set(debit.id, (alternatives.get(debit.id) ?? 0) + 1)
    alternatives.set(credit.id, (alternatives.get(credit.id) ?? 0) + 1)
  }
  const choices = (c: PairCandidate): number =>
    (alternatives.get(c.debit.id) ?? 0) + (alternatives.get(c.credit.id) ?? 0)
  // Array.prototype.sort is stable, so full ties keep input order.
  candidates.sort((a, b) => b.strength - a.strength || a.days - b.days || choices(a) - choices(b))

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
