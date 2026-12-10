/**
 * The payment-method words banks write before a store's name: "APLPAY SOME STORE", "SQ *SOME
 * STORE", "POS DEBIT SOME STORE". They say how the store was paid, not who it is, so a store is one
 * store with or without them: its name shown (normalizeVendorName: the table's, the budget's
 * lines', the bills'), its corrections and the offline lookup all go by the name without them.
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

/** Phone wallets, and how the money moved: taken off before a "*", a space or "#digits" */
const WALLETS_AND_CHANNELS = [
  String.raw`APL\s*PAY`, String.raw`APPLE\s*PAY`, String.raw`GOOGLE\s*PAY`, 'GPAY', String.raw`SAMSUNG\s*PAY`,
  String.raw`POS\s+DEBIT`, String.raw`POS\s+PURCHASE`, 'POS', String.raw`DEBIT\s+CARD\s+PURCHASE`, 'CHECKCARD',
  String.raw`ACH\s+DEBIT`, String.raw`ACH\s+CREDIT`, 'ACH', 'EFT', 'DD',
]

const PREFIX = new RegExp(
  String.raw`^\s*(?:(?:${PROCESSORS.join('|')})\s*(?:\*|#\d+)|(?:${WALLETS_AND_CHANNELS.join('|')})(?:\s*(?:\*|#\d+)|\s))\s*`,
  'i',
)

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
  let rest = description
  for (;;) {
    if (KEPT.test(rest)) break
    const prefix = PREFIX.exec(rest)
    if (!prefix || prefix[0].length === rest.length) break
    rest = rest.slice(prefix[0].length)
  }
  return rest === description ? description : rest.trim()
}
