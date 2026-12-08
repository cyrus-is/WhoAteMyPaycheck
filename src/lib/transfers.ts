import type { Transaction } from './types'

/**
 * Phase 1 — descriptions that are transfers on their own, whichever way the money moves.
 *
 * Intentionally NOT matching bare "payment" or "autopay" — too broad and would flag real
 * expenses (e.g. "PAYMENT TO DENTIST", "INSURANCE AUTOPAY"). Only exact bank phrases below.
 */
const TRANSFER_PATTERNS = [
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
 * A card statement's "thank you" for a payment received, in any of its variations. Loose, so it
 * counts only when Phase 2 pairs it with a card payment: a lone credit like "INVOICE 1042
 * PAYMENT - THANK YOU" is income. On its own, only the bare line counts (isCardLine).
 */
const CARD_THANK_YOU = [
  // "PAYMENT THANK YOU", "PAYMENT RECEIVED - THANK YOU", "AUTOMATIC PAYMENT - THANK" (cut short);
  // not "PAYMENT FROM ACME - THANK YOU"
  /^(?!.*\bfrom\b).*\bpayment\b.*\bthank(?:\s*you\b|\s*$)/i,
  /^(?!.*\bfrom\b).*thank\s*you\s+for\s+(?:your\s+)?payment/i,
]

/** Card-statement wording that reads as a payment received on its own, as a credit. */
const CARD_LINE_WORDING = [
  /autopay\s+payment/i,                // "AUTOPAY PAYMENT - THANK YOU" (Amex)
  /\bautopay\b.*\bcredit\b/i,          // "AUTOPAY CREDIT" variations
  /credit\s+card\s+payment/i,
]
/**
 * The line a card issuer writes on the card statement when a payment arrives, as Phase 2 reads
 * it for pairing. The bank-account side of the same payment (a debit) is a transfer only when
 * Phase 2 pairs it with this line. Unpaired, it is the only record of that card's spending in
 * the loaded files, so it stays spending.
 */
const CARD_PAYMENT_RECEIVED = [...CARD_LINE_WORDING, ...CARD_THANK_YOU]
// Phase 2 vocabulary. A pair needs specific evidence that two rows are one transfer: hiding two
// real rows as a false pair is worse than leaving a true pair unmatched, which stays visible.
const TRANSFER_WORD = /\b(?:transfer|xfer|trnsfr|trf|tfr)\b/i
/**
 * Words that name an account or an institution rather than a person, digits may follow
 * ("SAV9876"), and a credit union's "SHARE" accounts. Not "IRA", "ROTH" or "CU"
 * alone, which can be names ("TO IRA COHEN"): "CU" counts as a credit union's suffix, after its
 * name and at the end or before a number ("FROM NORTHWIND CU").
 */
const ACCOUNT_REF =
  /\b(?:sav(?:ings?)?|chk|chking|checking|acct|account|brokerage|invest\w*|(?:roth|traditional|trad)\s+ira|ira\s+(?:acct|account|contrib\w*)|401k|hsa|mmkt|money\s+(?:market|mkt)|share(?:\s+draft)?|shr|bank|fcu|credit\s+union|external|internal)(?=\b|\d)|\S\s+cu(?=\s*$|\s+[\d#*.])/i
/**
 * An account number, masked or not, as the first thing after TO/FROM ("TO XXXXXX1234", "FROM
 * 4321 ON 01/10"), not after a name ("TO A LEE ...1234").
 */
const ACCOUNT_NUMBER = /^(?:[x*.]{2,}\s*)?\d{2,}/i
/** What follows the last TO or FROM, if the line has either ("TFR FROM CHK TO A LEE": "A LEE"). */
const targetOf = (description: string): string | undefined => /.*\b(?:to|from)\s+(.*)$/i.exec(description)?.[1]
/** A loan, or someone else's account, even where an account word appears ("NORTHWIND BANK LOAN"). */
const NOT_OWN_ACCOUNT = /\b(?:loans?|mortgage|mtg|lending|heloc|lease)\b|\b(?:acct|account)\s+of\b/i
/** The text after TO/FROM names one of the user's accounts, or has no words at all. */
const namesOwnAccount = (target: string): boolean =>
  !NOT_OWN_ACCOUNT.test(target) && (!/[a-z]{2,}/i.test(target) || ACCOUNT_REF.test(target) || ACCOUNT_NUMBER.test(target))
/**
 * Transfer wording that moves the user's own money: not one to or from a person ("WEB TFR TO A
 * LEE", "TFR FROM PARTNER"), which has a name after TO/FROM and nothing naming an account. That
 * pays or repays someone, so it never pairs as a transfer between the user's accounts. Nor does
 * a returned or reversed transfer, which undoes one.
 */
const ownTransfer = (description: string): boolean => {
  if (!TRANSFER_WORD.test(description) || REVERSED.test(description)) return false
  const target = targetOf(description)
  return target === undefined || namesOwnAccount(target)
}
/** Names one of the user's accounts after TO/FROM ("Withdrawal to 360 Performance Savings XXXXXXX1234"). */
const toOwnAccount = (description: string): boolean => {
  const target = targetOf(description)
  return target !== undefined && namesOwnAccount(target)
}
/**
 * A plain incoming deposit: the line starts with the deposit wording ("DEPOSIT", "ONLINE DEP"),
 * so a payer's name before it ("ACME CORP DEPOSIT") is income; and not a check, cash, a bonus,
 * a refund, or ACH income.
 */
const PLAIN_DEPOSIT =
  /^(?!.*\b(?:mobile|remote|check|cash|atm|bonus|rewards?|interest|dividend|refund|rebate|reimb\w*|claim|tax|irs|treas|ach|ppd|ccd|reversal|reversed|return(?:ed)?|chargeback|nsf)\b)\W*(?:(?:online|ext(?:ernal)?|internal|branch)\s+)?(?:e-?)?(?:deposit|dep)\b/i
/** A plain outgoing withdrawal: not a purchase, a bill, a premium or a loan payment. */
const PLAIN_WITHDRAWAL =
  /^(?!.*\b(?:atm|cash|check|pos|purchase|card|ins|insurance|premium|loan|mortgage|mtg|tax|irs|bill|payment|pymt|pmt)\b).*\b(?:withdrawal|withdrwl|wd)\b/i

/** Peer-to-peer services. A self-transfer goes out and comes back on the same one. */
const P2P_SERVICES = [/\bzelle\b/i, /\bvenmo\b/i, /\bcash\s*app\b|square\s*cash\b/i]
const P2P_WORD = /\bzelle\b|\bvenmo\b|\bcash\s*app\b|square\s*cash\b/i
const p2pService = (description: string): number => P2P_SERVICES.findIndex((p) => p.test(description))
/** Words in a peer payment's description that aren't the counterparty's name. */
const NOT_A_NAME = new Set([
  'ZELLE', 'VENMO', 'CASH', 'APP', 'SQUARE', 'PAYMENT', 'PAYMENTS', 'PMT', 'PYMT', 'TO', 'FROM', 'SENT',
  'RECEIVED', 'RECD', 'TRANSFER', 'XFER', 'WEB', 'ONLINE', 'MOBILE', 'INST', 'INSTANT', 'CONF', 'REF',
  'DEBIT', 'CREDIT', 'ACH', 'THE', 'AND', 'FOR', 'CASHOUT', 'ADDFUNDS', 'CASHAPP', 'SQUARECASH', 'INC', 'LLC',
  'ID', 'OF', 'ON', 'AT', 'BY', 'IN', 'CO', 'NO', 'RE', 'PD', 'CR', 'DR',
  // Titles and suffixes, and "ST" (street, saint) and "US": not what tells two people apart.
  // Not state codes, though: some are surnames ("WEI MA", "OH", "DE").
  'JR', 'SR', 'ST', 'US', 'MR', 'MRS', 'II', 'III', 'IV',
  // A returned payment's wording, so it is shown under the payee it undoes.
  'RETURN', 'RETURNED', 'RTN', 'REVERSAL', 'REVERSED', 'REFUND', 'REFUNDED', 'CHARGEBACK', 'NSF', 'ITEM',
  'CANCELED', 'CANCELLED',
  'DES', 'SEND',
])
/** Name-like words: confirmation codes carry digits, so they are dropped. */
const nameWords = (description: string): string[] =>
  description
    .toUpperCase()
    // "*", "/" and ";" separate words too: a reference stuck to a name ("JANE DOE*4155551234") is dropped, not the name.
    .split(/[\s*/;]+/)
    .filter((w) => !/\d/.test(w))
    .map((w) => w.replace(/[^A-Z]/g, ''))
    .filter((w) => w.length >= 2 && !NOT_A_NAME.has(w))
/**
 * The counterparty's name words: what follows TO or FROM; failing those, a "*" or ";" after
 * the app's name ("CASH APP*JANE DOE"); failing those, the whole line ("ZELLE PAYMENT ALEX
 * DOE", whose app and payment words aren't names; "anchored" is false then). Up to a bank field ("DES:", "ID:", "INDN:",
 * which can carry the account holder's own name), an account word ("ACCT"), a memo ("for ...", a
 * quote) or a reference.
 */
interface Counterparty {
  words: string[]
  /** Read after TO/FROM, "*" or ";", not from the whole line. */
  anchored: boolean
}
const counterparty = (description: string): Counterparty => {
  // The first TO or FROM a name follows: a credit union may name the account first ("ZELLE SEND
  // FROM CHK 1234 TO ALEX DOE").
  const anchor = /\b(?:to|from)\s+/gi
  for (let m = anchor.exec(description); m !== null; m = anchor.exec(description)) {
    const words = nameBefore(description.slice(m.index + m[0].length))
    if (words.length > 0) return { words, anchored: true }
  }
  const star = /[*;]\s*(.*)$/.exec(description)?.[1]
  return { words: nameBefore(star ?? description), anchored: star !== undefined }
}
const nameBefore = (text: string): string[] =>
  nameWords(text.split(/\b(?:des|id|indn|co\s*id|conf|ref|memo|for|acct|account|chk|checking|sav|savings|share|ending)\b|["#:]/i)[0])
/**
 * A peer payment pairs only with one on the same service naming the same person, in full: a
 * transfer to yourself ("ZELLE TO ALEX DOE" / "ZELLE FROM ALEX DOE"). At least two name words,
 * all of them on the other side too; two of three or more letters, unless both sides name
 * exactly the same words ("WEI MA"), since a two-letter word may be a state ("DOE NY"). A
 * first name alone could be anyone, and two payments to
 * and from different people that happen to match in amount (round amounts are common) are not
 * one transfer, even when the people share a surname or a memo.
 */
function samePeerTransfer(out: string, into: string): boolean {
  const service = p2pService(out)
  if (service === -1 || service !== p2pService(into)) return false
  const a = counterparty(out)
  const b = counterparty(into)
  // A line with no TO/FROM may carry a city ("VENMO PAYMENT NEW YORK NY"): one side must name the person.
  if (!a.anchored && !b.anchored) return false
  const [shorter, longer] = [new Set(a.words), new Set(b.words)].sort((x, y) => x.size - y.size)
  if (shorter.size < 2 || ![...shorter].every((w) => longer.has(w))) return false
  return [...shorter].filter((w) => w.length >= 3).length >= 2 || shorter.size === longer.size
}

const PEER_APP_NAMES = ['Zelle', 'Venmo', 'Cash App']
/** A peer payment's app and its counterparty's name words. */
export interface PeerParty {
  app: string
  name: string[]
}
/** The app and counterparty of a peer payment ("ZELLE TO JANE DOE": Zelle, JANE DOE); undefined for any other line. */
export function peerParty(description: string): PeerParty | undefined {
  if (!isPeerPayment(description)) return undefined
  return { app: PEER_APP_NAMES[p2pService(description)], name: counterparty(description).words }
}

/**
 * The start of a peer-app line, before its payee and memo (TO, FROM, FOR, a quote; an apostrophe
 * only after a space, not in "O'BRIEN"): what the app says happened. A memo can say anything ("ZELLE TO JANE DOE FOR PHONE TOP UP").
 */
const PEER_HEAD = String.raw`^(?:(?!\b(?:to|from|for)\b|"|\s').)*`
/** Money moved from a bank account into the user's own peer-app balance ("VENMO ADDFUNDS"). */
export const WALLET_TOP_UP = new RegExp(String.raw`${PEER_HEAD}(?:\badd\s*(?:funds|cash|money)\b|\baddfunds\b|\btop\s*-?\s*up\b)`, 'i')

/** A peer-app payment, not a payment to a peer app's credit card ("VENMO CREDIT CARD PMT", PEER_CARD_PAYMENT). */
export const isPeerPayment = (description: string): boolean =>
  P2P_WORD.test(description) && !PEER_CARD_PAYMENT.test(description)

const NOT_A_CARD = String.raw`(?!.*\b(?:mortgage|mtg|loans?|lending|heloc|home\s+equity|escrow|lease|ins|insurance|p\s*&\s*c|auto\s+(?:loan|fin|finance)|purchase|pur|pos|dda|checkcard|check\s+card|debit\s+(?:card|crd|purchase)|dbt\s+(?:card|crd)|visa\s+debit|atm|fee|gift|amex\s+send|ln)\b)`
/** A processor's "CARD SERVICES" too names card payments, but also merchant fees ("ELAVON CARD SERVICES"). */
const CARD_SERVICES = String.raw`\bcard\s*(?:srvc|svcs?|services?)\b`
const CARD_TOKEN_CORE = String.raw`\bcrd\s*(?:des:\s*)?(?:auto\s*pay|epay|pmt|pymt)\b|\bto\s+crd\b|\bto\s+credit\s*card\b|\bcrcardpmt\b|\bcc\s*(?:pmt|pymt|payment)\b|\bccpa?ymt\b|\bcardmember\s*serv|\bapplecard\b|\bbarclaycard\b|\bcredit\s*card\s*(?:auto\s*pay|pmt|pymt|payment|epay)\b|\bcreditcard\b|\bcard\s*(?:pmt|pymt|autopay|auto\s*pay)\b`
/**
 * A peer-app line that pays a card: a card-payment token ("VENMO CREDIT CARD PMT") before any
 * memo, which starts at FOR or a quote ("ZELLE TO JANE DOE FOR CARD PMT" pays Jane). Not a
 * payee named like an issuer ("Zelle payment to Citi Garcia").
 */
const CARD_TOKEN = `${CARD_TOKEN_CORE}|${CARD_SERVICES}`
export const PEER_CARD_PAYMENT = new RegExp(String.raw`^(?:(?!\bfor\b|"|\s').)*(?:${CARD_TOKEN})`, 'i')
/** Issuers that don't make car or home loans: their name with payment wording is a card payment. */
const CARD_ISSUER = String.raw`\b(?:amex|american\s+express|discover|citi(?!\s*(?:bike|field))|barclays|synchrony)\b`
/**
 * Banks that also lend for cars and homes. Next to "card", "visa" or "mastercard" and payment
 * wording their name is a card payment; with only payment wording it may be a loan
 * (BANK_PAYMENT); with only a card word it may be a debit-card purchase at a venue named for
 * the bank ("VISA ... CAPITAL ONE ARENA").
 */
const BANK_ISSUER = String.raw`\b(?:chase|wells\s+fargo|bank\s+of\s+america|bk\s+of\s+amer|us\s+bank|capital\s+one|td\s+bank|pnc|truist|fifth\s+third|keybank|citizens\s+bank|navy\s+federal)\b`
const CARD_WORD = String.raw`\b(?:card|visa|mastercard)\b`
const PAY = String.raw`\b(?:autopay|auto\s*pay|pmt|pymt|payment|e-?payment|epay)\b`
/**
 * How a bank account words a payment to a card issuer: card-specific tokens ("Online Banking
 * payment to CRD 1234"); a card-only
 * issuer's name with payment wording in either order ("CITI AUTOPAY", "ACH PMT AMEX"); or a
 * bank's name with a card word and payment wording ("Payment to Chase card ending in 1234",
 * "BK OF AMER VISA ONLINE PMT"). Not a bare "EPAY", which utilities use too, nor "CARD PAYMENT", which UK banks
 * write on every debit-card purchase; and never a loan, lease or insurance payment.
 */
export const CARD_PAYMENT_SENT = new RegExp(
  `^${NOT_A_CARD}(?:.*(?:${CARD_TOKEN}|${CARD_ISSUER}.*${PAY}|${PAY}.*${CARD_ISSUER})|(?=.*${PAY}).*(?:${BANK_ISSUER}.*${CARD_WORD}|${CARD_WORD}.*${BANK_ISSUER}))`,
  'i',
)
/**
 * A card payment by its wording alone, to label one the card's own file doesn't show: narrower
 * than CARD_PAYMENT_SENT, which pairs only with a card-side line. A processor's "CARD SERVICES"
 * only with payment wording; an issuer's name with payment wording only next to it, bank and
 * channel words aside ("AMERICAN EXPRESS ACH PMT", "SYNCHRONY BANK PAYMENT", "ACH PMT AMEX"), not
 * across another business's name ("AMEX TRAVEL PAYMENT", "CITI TRENDS PAYMENT"). Not a payment
 * that bounced ("AMEX EPAYMENT RETURNED"), which isn't spending.
 */
export const CARD_PAYMENT_LABEL = new RegExp(
  `^${NOT_A_CARD}(?!.*\\b(?:reversal|reversed|returned?|chargeback|nsf)\\b)(?:.*(?:${CARD_TOKEN_CORE}|${CARD_SERVICES}(?=.*${PAY})|${CARD_ISSUER}(?:\\s+(?:bank|ach|online|mobile|web|electronic|e|card|crd|us|usa|des:))*\\s*${PAY}|${PAY}(?:\\s+(?:to|ach|online|web))*\\s+${CARD_ISSUER}(?:\\s+(?:card|crd|bank))*(?![\\s-]*[a-z]))|(?=.*${PAY}).*(?:${BANK_ISSUER}.*${CARD_WORD}|${CARD_WORD}.*${BANK_ISSUER}))`,
  'i',
)
/**
 * Terser card-side wording ("MOBILE PYMT", "CAPITAL ONE AUTOPAY PYMT", "BA ELECTRONIC PAYMENT",
 * "Payment Received", Discover's "DIRECTPAY FULL BALANCE"): the whole line, with at most an issuer's name before it and reference
 * numbers after. A bank account can show the same words on real income ("ONLINE PAYMENT
 * NORTHWIND CLIENT"), so these count only when paired with a debit worded like a card payment,
 * never on their own in Phase 1.
 */
const CARD_SIDE_HEAD = new RegExp(
  `^(?!.*\\b(?:from|refund|reversal|returned)\\b)\\W*(?:(?:${BANK_ISSUER}|${CARD_ISSUER}|ba|bank|card)\\s+)*` +
    `(?:(?:mobile|online|web|internet|electronic|automatic|autopay|auto\\s*pay)\\s+(?:pymt|pmt|payment)(?:\\s+received)?|payment\\s+received|directpay(?:\\s+full\\s+balance)?)\\b`,
  'i',
)
/** Words a bank puts before a reference number. */
const REFERENCE_WORD = /^(?:conf|confirmation|ref|id|no|nbr|num|trace)$/i
/**
 * Card-side wording followed only by reference numbers. The tail is checked in code, one token
 * at a time: as a regex it backtracked exponentially on long references and froze the tab.
 */
const isCardSidePayment = (description: string): boolean => {
  const head = CARD_SIDE_HEAD.exec(description)
  if (head === null) return false
  return description
    .slice(head[0].length)
    .split(/[\s\-#:.]+/)
    .every((token) => token === '' || /\d/.test(token) || REFERENCE_WORD.test(token))
}
/** A bank's name with payment wording ("CAPITAL ONE ONLINE PMT"): a card payment or a car loan. */
const BANK_PAYMENT = new RegExp(`^${NOT_A_CARD}.*(?:${BANK_ISSUER}.*${PAY}|${PAY}.*${BANK_ISSUER})`, 'i')
const BANK_NAME = new RegExp(BANK_ISSUER, 'i')
/** Which bank a description names, spelled one way ("BK OF AMER" is "BANK OF AMERICA"). */
const bankNamed = (description: string): string | undefined =>
  BANK_NAME.exec(description)?.[0].toLowerCase().replace(/\s+/g, ' ').replace('bk of amer', 'bank of america')
/** Paychecks are never one side of an internal transfer, even when the amount matches. */
const PAYROLL = /\bpayroll\b|\bpayrl\b|\bpaycheck\b|\bdir(?:ect)?\s*dep(?:osit)?\b|\bsalary\b|\badp\b|\bgusto\b|\bpaychex\b/i

/** ACH between institutions can take three business days; a holiday weekend adds two more. */
const PAIR_WINDOW_DAYS = 7
const DAY_MS = 86_400_000

/** Calendar-day number of a date's local year/month/day: ignores time of day and DST. */
const dayNumber = (d: Date): number => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY_MS

const toCents = (amount: number): number => Math.round(amount * 100)

/**
 * A card's side of a payment worded as a transfer from the paying account: Apple Card writes
 * "INTERNET TRANSFER FROM ACCOUNT ENDING IN 1234". Not any transfer in ("TRANSFER FROM
 * BROKERAGE"), which is the far side of some other move.
 */
const CARD_SIDE_TRANSFER = /\btransfer\s+from\s+(?:acct|account)\s+ending\s+(?:in\s+)?\d{2,}\b/i

/** A payment that bounced or was undone: never the card side of a payment that went through. */
const REVERSED = /\b(?:reversal|reversed|returned?|refund(?:ed)?|chargeback|nsf)\b/i
/** A bank's word for a payment that came back; not "refund", which a memo or a repayment uses too. */
const RETURN_WORD = /\b(?:reversal|reversed|return(?:ed)?|rtn|cancell?ed|chargeback|nsf)\b/i
/** A return word a bank appends, even after a memo; not a bare "RETURN", which a memo can end with. */
const TRAILING_RETURN = /\b(?:reversal|reversed|returned|rtn|cancell?ed|chargeback|nsf)\b/i
/** After a FOR memo, a bank's appended word; not CANCELLED, which a memo ends with too ("FOR FLIGHT CANCELLED"). */
const MEMO_END_RETURN = /\b(?:reversal|reversed|returned|rtn|chargeback|nsf)\b/i
const QUOTE = /"|\s'/
const RETURN_FEE = /\b(?:fees?|charge)\b/i
/** Where a peer line's memo starts: FOR, a quote, or an apostrophe after a space (not "O'BRIEN"). */
const MEMO_START = /\bfor\b|"|\s'/i
/** A reference after a return word: a token with a digit, or a label ("CONF", "REF #"). */
const isReference = (token: string): boolean => /\d/.test(token) || /^(?:conf|ref|trace|id|no|on)?[#:.-]*$/i.test(token)
/**
 * A peer payment returned or reversed: a bank's return word before the payee, which starts at TO,
 * FROM, "*" or ";" ("WF ZELLE RETURNED TO JANE DOE"), or, on a line with none of those, among the
 * app's own words after its name ("ZELLE PMT RTN JANE DOE"); or a bank's word (RETURNED, not a bare
 * RETURN) as the line's last word, a reference or date aside ("ZELLE PAYMENT TO JANE DOE RETURNED
 * ON 01/10"), before a memo ("... RETURNED FOR RENT") or appended after a FOR memo ("ZELLE TO JOHN
 * DOE FOR RENT RETURNED", not CANCELLED there). Not elsewhere after a name, where it is a memo
 * ("ZELLE TO JANE DOE RETURN TRIP", "CASH APP*JANE DOE RETURN TRIP"), nor in a quote ("VENMO TO
 * JANE \"concert cancelled\""), nor elsewhere after FOR; not "REFUND" ("ZELLE REFUND FROM JOHN DOE" and "ZELLE FROM JOHN DOE
 * REFUND" are both someone paying the user back). Not a fee for a return ("ZELLE RETURNED
 * PAYMENT FEE"), which is spending; a fee in the memo doesn't count. Code, not a regex: a pattern
 * for "the last word, a reference aside" backtracked exponentially on a long run of references.
 */
export function isPeerReturned(description: string): boolean {
  const memo = MEMO_START.exec(description)
  const text = memo ? description.slice(0, memo.index) : description
  if (RETURN_FEE.test(text)) return false
  // Before the app's name ("RETURNED ZELLE ..."), or after it up to the payee: TO, FROM, "*" or ";"
  // ("SP *ZELLE RETURNED TO JANE DOE"). A "*" or ";" right after the name only separates it
  // ("CASH APP*RETURN JANE DOE").
  const app = P2P_WORD.exec(text)
  if (app && RETURN_WORD.test(text.slice(0, app.index))) return true
  const rest = text.slice(app ? app.index + app[0].length : 0).replace(/^\s*[*;]/, '')
  const payee = /\b(?:to|from)\b|[*;]/i.exec(rest)
  if (payee) {
    if (RETURN_WORD.test(rest.slice(0, payee.index))) return true
  } else {
    for (const word of rest.split(/[^a-z]+/i).filter(Boolean)) {
      if (!NOT_A_NAME.has(word.toUpperCase())) break
      if (RETURN_WORD.test(word)) return true
    }
  }
  // At the end, only a bank's word: a memo can end in RETURN ("TAX RETURN"). Before any memo
  // ("... RETURNED FOR RENT"); after FOR, a bank's appended word other than CANCELLED ("... FOR
  // RENT RETURNED"); never in a quote, which the user wrote ("concert cancelled").
  if (TRAILING_RETURN.test(lastWord(text))) return true
  if (memo === null) return false
  const quote = QUOTE.exec(description)
  return MEMO_END_RETURN.test(lastWord(quote ? description.slice(0, quote.index) : description))
}

/** The last word of a line, references and dates aside. */
function lastWord(text: string): string {
  const tokens = text.trim().split(/\s+/)
  while (tokens.length > 0 && isReference(tokens[tokens.length - 1])) tokens.pop()
  return tokens[tokens.length - 1] ?? ''
}

const isCardPaymentReceived = (tx: Transaction): boolean =>
  tx.type === 'credit' && !REVERSED.test(tx.description) && CARD_PAYMENT_RECEIVED.some((p) => p.test(tx.description))

/** What may follow "THANK YOU" on a bare card line: punctuation, numbers, a channel ("-Mobile"). */
const THANK_YOU_TAIL = String.raw`[^a-z]*thank(?:\s*you)?[^a-z]*(?:(?:mobile|web|online|internet|phone|electronic|ach|auto|automatic)[^a-z]*)?$`
const BARE_THANK_YOU =
  String.raw`\W*(?:(?:autopay|auto\s*pay|automatic|online|mobile|electronic|internet|web|ach)\s+){0,2}(?:e-?)?payment(?:\s+received)?` +
  THANK_YOU_TAIL +
  String.raw`|\W*thank\s*you\s+for\s+(?:your\s+)?payment[^a-z]*$`
/**
 * A card statement's bare thank-you line ("PAYMENT THANK YOU", "AUTOPAY PAYMENT - THANK YOU",
 * "Payment Thank You-Mobile"), with nothing but punctuation, numbers and a channel around the
 * words. Counted whatever its sign: a card file's sign convention can be misread when it has
 * few rows. A biller names itself before or after the payment word ("COMCAST PAYMENT THANK
 * YOU", "ONLINE PAYMENT TO CITY WATER - THANK YOU"), so a bank-side bill isn't caught.
 */
const CARD_THANK_YOU_LINE = new RegExp(`^(?:${BARE_THANK_YOU})`, 'i')
/** The same line after the issuer's name ("CHASE PAYMENT THANK YOU"): a credit only, since a
 * bank-side debit naming the issuer is the payment itself, which stays spending unpaired. */
const ISSUER_THANK_YOU_LINE = new RegExp(`^\\W*(?:${BANK_ISSUER}|${CARD_ISSUER}|ba)\\s+(?:${BARE_THANK_YOU})`, 'i')

/** "PAYMENT THANK YOU" anywhere in a credit ("CHASE CARD PAYMENT THANK YOU", "... REF IB12AB"). */
const PAYMENT_THANK_YOU = /^(?!.*\bfrom\b).*\bpayment\s+thank\s*you\b/i

/** Phase 1 — a card statement's payment line, a transfer on its own. */
const isCardLine = (tx: Transaction): boolean => {
  const d = tx.description
  if (REVERSED.test(d)) return false
  if (CARD_THANK_YOU_LINE.test(d)) return true
  return (
    tx.type === 'credit' &&
    (ISSUER_THANK_YOU_LINE.test(d) || PAYMENT_THANK_YOU.test(d) || CARD_LINE_WORDING.some((p) => p.test(d)))
  )
}


/**
 * How strongly a same-amount debit and credit read as two sides of one transfer; 0 if not.
 * Each tier is paired before the next, so a weaker reading never takes a stronger one's partner:
 *  5 — a card-side payment line, and a debit worded like a card payment (CARD_PAYMENT_SENT);
 *  4 — terser card-side wording and a card-payment debit; a transfer word on both sides; or a
 *      peer payment to and from the same person on the same service;
 *  3 — a card-side payment line, or terser card-side wording naming the same bank, with a
 *      bank's payment that could also be a loan ("CAPITAL ONE ONLINE PMT"). Below the real
 *      card payments, so a car loan only pairs with a card line nothing better claimed; or a
 *      card payment debit with a card side worded as a transfer from the paying account
 *      (CARD_SIDE_TRANSFER). Below a transfer worded on both sides, so a real transfer between
 *      the user's accounts pairs first;
 *  2 — a transfer word on one side and a plain deposit or withdrawal on the other; or a plain
 *      withdrawal and deposit that each name one of the user's accounts after TO/FROM;
 * Never: a peer payment with anything else; a card-side payment line with a bill or a bare
 * transfer (the line is a transfer on its own, so pairing would only hide the debit); ACH
 * alone, which most electronic bills and income carry; a check, cash or bonus deposit.
 */
function pairStrength(debit: Transaction, credit: Transaction): number {
  const out = debit.description
  const into = credit.description
  if (isPeerPayment(out) || isPeerPayment(into)) return samePeerTransfer(out, into) ? 4 : 0
  if (isCardPaymentReceived(credit)) {
    if (CARD_PAYMENT_SENT.test(out)) return 5
    // A bank's payment may be a car loan, and loose thank-you wording may be income: only a
    // card line that stands on its own pairs with one.
    return isCardLine(credit) && BANK_PAYMENT.test(out) ? 3 : 0
  }
  if (isCardSidePayment(into)) {
    if (CARD_PAYMENT_SENT.test(out)) return 4
    const bank = bankNamed(out)
    if (BANK_PAYMENT.test(out) && bank !== undefined && bank === bankNamed(into)) return 3
  }
  const outTransfer = ownTransfer(out)
  const intoTransfer = ownTransfer(into)
  if (outTransfer && intoTransfer) return 4
  if (CARD_SIDE_TRANSFER.test(into) && !REVERSED.test(into) && CARD_PAYMENT_SENT.test(out)) return 3
  if ((outTransfer && PLAIN_DEPOSIT.test(into)) || (intoTransfer && PLAIN_WITHDRAWAL.test(out))) return 2
  if (PLAIN_WITHDRAWAL.test(out) && PLAIN_DEPOSIT.test(into) && toOwnAccount(out) && toOwnAccount(into)) return 2
  return 0
}

/**
 * Match transactions that are transfers between the user's own accounts.
 *
 * Phase 1 flags descriptions that are transfers on their own (TRANSFER_PATTERNS), a card
 * statement's payment line (isCardLine), and peer payments received (P2P_WORD on a credit).
 * A peer payment sent usually pays a person (a sitter, a cleaner), which is spending; one to
 * the user's own account elsewhere is caught by Phase 2 when both files are loaded.
 *
 * Phase 2 pairs a debit in one file with a credit in another: the two sides of one transfer
 * or card payment. A pair needs the exact same amount to the cent, dates at most
 * PAIR_WINDOW_DAYS calendar days apart, and wording that fits (pairStrength). Pairing is
 * one-to-one, so one card payment cannot cancel several similar-sized rows. Tiers are paired
 * strongest first, each with a maximum matching (see maximumMatching). Phase 1 rows stay
 * eligible as partners: that is how a checking-side card payment ("... CRD AUTOPAY") becomes a
 * transfer, by its card-side counterpart.
 *
 * Rows within one file are never paired: without account identity a same-file debit and
 * credit are as likely to be a charge and its refund as a transfer.
 */
export function detectTransfers(transactions: Transaction[]): Set<string> {
  const transferIds = new Set<string>()

  for (const tx of transactions) {
    // A peer payment sent is spending however it's worded ("ZELLE TRANSFER TO ..."): only a
    // pair in Phase 2 makes it a transfer. One received is a transfer, and so is topping up
    // the user's own balance ("VENMO ADDFUNDS"). A return undoes the other direction: a
    // payment sent coming back isn't one, a payment received taken back is.
    const flagged = isPeerPayment(tx.description)
      ? (tx.type === 'credit') !== isPeerReturned(tx.description) || WALLET_TOP_UP.test(tx.description)
      : isCardLine(tx) || TRANSFER_PATTERNS.some((p) => p.test(tx.description))
    if (flagged) {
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

  const used = new Set<string>()
  const pairs: Array<[string, string]> = []
  for (const strength of [5, 4, 3, 2]) {
    const tier = candidates.filter(
      (c) => c.strength === strength && !used.has(c.debit.id) && !used.has(c.credit.id),
    )
    for (const [debitId, creditId] of maximumMatching(tier)) {
      used.add(debitId)
      used.add(creditId)
      pairs.push([debitId, creditId])
    }
  }
  return pairs
}

/**
 * Closest dates first, then augmenting paths for any debit that left unpaired, so the result
 * has as many pairs as these candidates allow. A recurring same-amount transfer that posts
 * late, into the next one's window, then can't cost two rows their partners.
 */
function maximumMatching(candidates: PairCandidate[]): Array<[string, string]> {
  const options = new Map<string, PairCandidate[]>()
  for (const c of candidates) {
    const list = options.get(c.debit.id)
    if (list) list.push(c)
    else options.set(c.debit.id, [c])
  }
  for (const list of options.values()) list.sort((a, b) => a.days - b.days)

  const debitOfCredit = new Map<string, string>()
  const paired = new Set<string>()
  for (const c of [...candidates].sort((a, b) => a.days - b.days)) {
    if (paired.has(c.debit.id) || debitOfCredit.has(c.credit.id)) continue
    debitOfCredit.set(c.credit.id, c.debit.id)
    paired.add(c.debit.id)
  }

  const augment = (debitId: string, tried: Set<string>): boolean => {
    for (const { credit } of options.get(debitId) ?? []) {
      if (tried.has(credit.id)) continue
      tried.add(credit.id)
      const holder = debitOfCredit.get(credit.id)
      if (holder === undefined || augment(holder, tried)) {
        debitOfCredit.set(credit.id, debitId)
        return true
      }
    }
    return false
  }
  for (const debitId of options.keys()) {
    if (!paired.has(debitId) && augment(debitId, new Set())) paired.add(debitId)
  }
  return [...debitOfCredit].map(([creditId, debitId]) => [debitId, creditId])
}
