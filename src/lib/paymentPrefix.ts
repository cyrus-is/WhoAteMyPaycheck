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

/**
 * Phone wallets, and how the money moved: taken off before a "*", "#digits", a space, a colon or a
 * hyphen. Not "ACH CREDIT" before "UNION": "CREDIT UNION OF ..." is the payee
 */
const WALLETS_AND_CHANNELS = [
  String.raw`APL\s*PAY`, String.raw`APPLE\s*PAY`, String.raw`GOOGLE\s*PAY`, 'GPAY', String.raw`SAMSUNG\s*PAY`,
  String.raw`POS\s+DEBIT`, String.raw`POS\s+PURCHASE`, 'POS', String.raw`DEBIT\s+CARD\s+PURCHASE`, 'CHECKCARD',
  String.raw`ACH\s+DEBIT`, String.raw`ACH\s+CREDIT(?!\s+UNION\b)`, 'ACH', 'EFT', 'DD',
]

const CHANNEL = `(?:${WALLETS_AND_CHANNELS.join('|')})`

/** A processor's code, wallet or channel word before a "*", "#digits" or a space */
const PREFIX = new RegExp(String.raw`^\s*(?:(?:${PROCESSORS.join('|')})\s*(?:\*|#\d+)|${CHANNEL}(?:\s*(?:\*|#\d+)|\s))\s*`, 'i')

/** A colon, or a hyphen before a space */
const MARK = String.raw`(?::|-(?=\s))`

/**
 * A wallet or channel word, or DEBIT or CREDIT, before a colon or a hyphen: "POS: ", "Debit: ",
 * "ACH Credit - ". DEBIT or CREDIT before a space alone stay, wherever they are: they start a
 * payee's name as often ("CREDIT KARMA", "CREDIT ONE BANK", "DEBIT CARD SERVICES")
 */
const MARKED = new RegExp(String.raw`^\s*(?:${CHANNEL}|DEBIT|CREDIT)\s*${MARK}\s*`, 'i')

/** After a payment word came off, a mark left on its own: the "- " of "ACH DEBIT - SOME STORE" */
const LONE_MARK = new RegExp(String.raw`^\s*${MARK}\s*`)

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
  return strip(description, true)
}

/**
 * The description as earlier versions of the app took the payment words off it: first not at all,
 * as before they came off; then not before a colon or a hyphen ("ACH Debit: SOME STORE" was "Debit:
 * SOME STORE"). A store's corrections and budget line types made then are kept under the names
 * these gave it. That version also took "CREDIT" off "ACH CREDIT UNION ...", which stays now: the
 * name it gave ("UNION ...") is one a store may have now, which would not be looked up anyway
 */
export function earlierStrips(description: string): string[] {
  return [description, strip(description, false)]
}

/** The description without the payment words before it; with `marks`, those before a colon or a hyphen too */
function strip(description: string, marks: boolean): string {
  let rest = description
  let taken = false
  for (;;) {
    if (KEPT.test(rest)) break
    const prefix = PREFIX.exec(rest) ?? (marks ? MARKED.exec(rest) : null) ?? (marks && taken ? LONE_MARK.exec(rest) : null)
    if (!prefix || prefix[0].length === rest.length) break
    rest = rest.slice(prefix[0].length)
    taken = true
  }
  return rest === description ? description : rest.trim()
}
