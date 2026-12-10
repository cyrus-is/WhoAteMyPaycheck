/**
 * The payment-method words banks write before a store's name: "APLPAY SOME STORE", "SQ *SOME
 * STORE", "POS DEBIT SOME STORE", "ACH Debit: SOME STORE". They say how the store was paid, not who
 * it is, so a store is one store with or without them: its name shown (normalizeVendorName: the
 * table's, the budget's lines', the bills'), its corrections and the offline lookup all go by the
 * name without them.
 */

/**
 * Card processors' codes. Each is taken off only before a "*" (or "#digits"): followed by a space,
 * the word is as often the store or the payee itself ("SQUARE ONE PIZZA", "SHOP RITE", "SP PLUS
 * PARKING", "PAYPAL TRANSFER"). Longer codes first, so "SQR" isn't read as "SQ"
 */
const PROCESSORS = [
  'SQUARE', 'SQR', 'SQC', 'SQ', 'STRIPE', 'STRP', 'CLOVER', 'CLV', 'SUMUP', 'IZETTLE', 'IZ', 'ZET', 'SHOPPAY', 'SHOP', 'SP',
  'PAYPAL', 'PYPL', 'PP', 'TOAST', 'TST', 'WPY', 'CKE',
]

/** Phone wallets, and how the money moved: taken off before a "*", "#digits", a space, a colon or a hyphen */
const WALLETS_AND_CHANNELS = [
  String.raw`APL\s*PAY`, String.raw`APPLE\s*PAY`, String.raw`GOOGLE\s*PAY`, 'GPAY', String.raw`SAMSUNG\s*PAY`,
  String.raw`POS\s+DEBIT`, String.raw`POS\s+PURCHASE`, 'POS', String.raw`DEBIT\s+CARD\s+PURCHASE`, 'CHECKCARD',
  String.raw`ACH\s+DEBIT`, String.raw`ACH\s+CREDIT`, 'ACH', 'EFT', 'DD',
]

const CHANNEL = `(?:${WALLETS_AND_CHANNELS.join('|')})`

/**
 * A processor's code, wallet or channel word before a "*", "#digits" or a space, as the words came
 * off before a colon or a hyphen could follow them. Tried first at each step, so the name a store
 * was given then is one of its stages now (paymentPrefixStages), and what was kept under it is
 * still found
 */
const PREFIX = new RegExp(String.raw`^\s*(?:(?:${PROCESSORS.join('|')})\s*(?:\*|#\d+)|${CHANNEL}(?:\s*(?:\*|#\d+)|\s))\s*`, 'i')

/** A colon, or a hyphen before a space: "POS: ", "ACH DEBIT - " */
const MARK = String.raw`(?::|-(?=\s))`

/** DEBIT or CREDIT, as a line says which way the money went; not "CREDIT UNION", a payee */
const DEBIT_OR_CREDIT = String.raw`(?:DEBIT|CREDIT(?!\s+UNION\b))`

/**
 * A wallet or channel word before a colon or a hyphen ("POS: ", "EFT - "), or DEBIT or CREDIT
 * before a colon ("Debit: "). Before a space alone, DEBIT and CREDIT start a payee's name as often
 * ("CREDIT KARMA", "DEBIT QWZX"), and stay
 */
const MARKED = new RegExp(String.raw`^\s*(?:${CHANNEL}\s*${MARK}|${DEBIT_OR_CREDIT}\s*:)\s*`, 'i')

/**
 * After a payment word came off: DEBIT or CREDIT before a space or a hyphen ("EFT CREDIT ", "EFT
 * DEBIT - "), or a mark left on its own (the "- " of "ACH DEBIT - ")
 */
const AFTER_A_WORD = new RegExp(String.raw`^\s*(?:${DEBIT_OR_CREDIT}(?:\s*${MARK}|\s)|${MARK})\s*`, 'i')

/** Square's Cash App, which is the payee: kept whole */
const KEPT = /^\s*SQ\s*\*\s*CASH\b/i

/**
 * A description without the payment-method words before the store's name, taken off as many times
 * as they stack ("POS DEBIT APLPAY SOME STORE": "SOME STORE"). What says who was paid stays: a
 * peer payment app (Venmo, Zelle, Cash App), a check and its number, an ATM, Amazon, Google as the
 * merchant ("GOOGLE *YOUTUBE"), and short balance codes such as "DR", which may be a doctor. A
 * description that is nothing but such words is kept as it is.
 */
export function stripPaymentPrefix(description: string): string {
  const stages = paymentPrefixStages(description)
  return stages[stages.length - 1]
}

/**
 * The description at each step of taking the payment words off it, one at a time: first as it is
 * written, last stripPaymentPrefix's ("ACH Debit: SOME STORE", "Debit: SOME STORE", "SOME STORE").
 * A store's name was once one of the earlier ones, before more words came off, and a correction or
 * a budget line's type may still be kept under it. Only the description itself for one with none.
 */
export function paymentPrefixStages(description: string): string[] {
  const stages = [description]
  let rest = description
  for (;;) {
    if (KEPT.test(rest)) break
    const prefix = PREFIX.exec(rest) ?? MARKED.exec(rest) ?? (stages.length > 1 ? AFTER_A_WORD.exec(rest) : null)
    if (!prefix || prefix[0].length === rest.length) break
    rest = rest.slice(prefix[0].length)
    stages.push(rest.trim())
  }
  return stages
}
