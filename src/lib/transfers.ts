import type { Transaction } from './types'
import { US_STATE_CODES } from './merchant'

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
  // "PAYMENT THANK YOU", "PAYMENT RECEIVED - THANK YOU", "AUTOMATIC PAYMENT - THANK" (cut short),
  // "ONLINE PYMT-THANK YOU"; not "PAYMENT FROM ACME - THANK YOU"
  /^(?!.*\bfrom\b).*\b(?:payment|pymt|pmt)\b.*\bthank(?:\s*you\b|\s*$)/i,
  /^(?!.*\bfrom\b).*thank\s*you\s+for\s+(?:your\s+)?payment/i,
]

/** Card-statement wording that reads as a payment received on its own, as a credit. */
const CARD_LINE_WORDING = [
  /autopay\s+payment/i,                // "AUTOPAY PAYMENT - THANK YOU" (Amex)
  /\bautopay\b.*\bcredit\b/i,          // "AUTOPAY CREDIT" variations
  /credit\s+card\s+payment/i,
  /^\W*autopay\s+(?:\d+r?autopay\s+)?auto-?pmt\b/i, // Citi's "AUTOPAY AUTO-PMT" or "AUTOPAY 000000000012345RAUTOPAY AUTO-PMT"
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
 * 4321 ON 01/10"), not after a name ("TO A LEE ...1234"). "#" ("#1234-S01") or a UK account's kind
 * ("A/C 12345678") may lead it.
 */
const ACCOUNT_NUMBER = /^(?:#|(?:a\/c|c\/a|s\/a)[\s:-]*)?(?:[x*.]{2,}\s*)?\d{2,}/i
/**
 * An account number a single letter leads: a mask's X ("X1234"), a credit union's share or draft
 * ("S 0001", "D 0009"), with nothing after it but dates, references and account words ("X1234 ON
 * 03/10", "S 0001 REGULAR SHARES"). Not a name that starts so: a road, a school, a business or a
 * person ("E-470 PUBLIC HIGHWAY", "K 12 ACADEMY", "S 76 GAS", "X 1234 ALEX DOE").
 */
const LETTER_ACCOUNT = /^[xscd][\s:-]*(?:[x*.]{2,}\s*)?\d{2,}(.*)$/i
const AFTER_ACCOUNT_WORD = /^(?:on|ref|reference|conf|confirmation|id|trn|transaction|regular|shares?)$/i
const letterAccount = (target: string): boolean => {
  const rest = LETTER_ACCOUNT.exec(target)?.[1]
  return rest !== undefined && (rest.match(/[a-z]{2,}/gi) ?? []).every((w) => AFTER_ACCOUNT_WORD.test(w) || ACCOUNT_REF.test(w))
}
/** A UK account named by its kind alone ("TRF TO C/A"). */
const BARE_ACCOUNT = /^\W*(?:a\/c|c\/a|s\/a)\W*$/i
/** A bank's name for a transfer it originates ("Deposit from JPMorgan Chase Ext Trnsfr"), or a brokerage sweep ("FID BKG SVC LLC MONEYLINE"). */
const OWN_ORIGINATOR = /\bext\s+(?:transfer|trnsfr|trf|tfr|xfer)\b|\bmoneylin[ek]\b|\bcitibank(?:\s+na)?\s+(?:transfer|trnsfr|xfer)\b/i
/**
 * What follows the last TO or FROM on the line's last line, if it has either ("TFR FROM CHK TO A
 * LEE": "A LEE"). Anchored, so a long line is read once.
 */
const targetOf = (description: string): string | undefined => /^[\s\S]*\b(?:to|from)\s+(.*)$/i.exec(description)?.[1]
/** A loan, or someone else's account, even where an account word appears ("NORTHWIND BANK LOAN"). */
const NOT_OWN_ACCOUNT = /\b(?:loans?|mortgage|mtg|lending|heloc|lease)\b|\b(?:acct|account|a\/c)\s+of\b/i
/**
 * The text after TO/FROM names one of the user's accounts, or has no letters at all ("TO
 * ...1234"). Initials are a person ("TFR FROM J K").
 */
const namesOwnAccount = (target: string): boolean =>
  !NOT_OWN_ACCOUNT.test(target) &&
  (!/[a-z]/i.test(target) || ACCOUNT_REF.test(target) || ACCOUNT_NUMBER.test(target) || letterAccount(target) || BARE_ACCOUNT.test(target))
/** The plain side of a one-sided transfer may name its originator instead of an account. */
const namesOwnOriginator = (target: string): boolean => !NOT_OWN_ACCOUNT.test(target) && OWN_ORIGINATOR.test(target)
/** No TO/FROM, or one that names the user's own account: not money to or from someone else. */
const notToSomeoneElse = (description: string): boolean => {
  const target = targetOf(description)
  return target === undefined || namesOwnAccount(target)
}
/** A plain deposit or withdrawal's side: not to someone else, or from the transfer's originator. */
const plainOwnSide = (description: string): boolean => {
  const target = targetOf(description)
  return target === undefined || namesOwnAccount(target) || namesOwnOriginator(target)
}
/**
 * Transfer wording that moves the user's own money: not one to or from a person ("WEB TFR TO A
 * LEE", "TFR FROM PARTNER"), which has a name after TO/FROM and nothing naming an account. That
 * pays or repays someone, so it never pairs as a transfer between the user's accounts. Nor does
 * a returned or reversed transfer, which undoes one.
 */
const ownTransfer = (description: string): boolean => {
  return TRANSFER_WORD.test(description) && !REVERSED.test(description) && notToSomeoneElse(description)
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
const ZELLE = 0
const p2pService = (description: string): number => P2P_SERVICES.findIndex((p) => p.test(description))
/** Words in a peer payment's description that aren't the counterparty's name. */
const NOT_A_NAME = new Set([
  'ZELLE', 'VENMO', 'CASH', 'APP', 'SQUARE', 'PAYMENT', 'PAYMENTS', 'PMT', 'PYMT', 'TO', 'FROM', 'SENT',
  'RECEIVED', 'RECEIVE', 'RECEIVING', 'RECD', 'TRANSFER', 'XFER', 'WEB', 'ONLINE', 'MOBILE', 'INST', 'INSTANT', 'CONF', 'REF',
  'DEBIT', 'CREDIT', 'ACH', 'THE', 'AND', 'FOR', 'CASHOUT', 'ADDFUNDS', 'CASHAPP', 'SQUARECASH', 'INC', 'LLC',
  'ID', 'OF', 'ON', 'AT', 'BY', 'IN', 'CO', 'NO', 'RE', 'PD', 'CR', 'DR',
  // Titles and suffixes, and "ST" (street, saint) and "US": not what tells two people apart.
  // Not state codes, though: some are surnames ("WEI MA", "OH", "DE").
  'JR', 'SR', 'ST', 'US', 'MR', 'MRS', 'II', 'III', 'IV',
  // A returned payment's wording, so it is shown under the payee it undoes.
  'RETURN', 'RETURNED', 'RTN', 'REVERSAL', 'REVERSED', 'REFUND', 'REFUNDED', 'CHARGEBACK', 'NSF', 'ITEM',
  'CANCELED', 'CANCELLED', 'FUNDS', 'EXPIRED', 'FRAUD', 'NOTICE', 'SENDER', 'RECIPIENT', 'UNABLE',
  'DELIVER', 'WAS', 'FAILED', 'DECLINED', 'REJECTED', 'RECALL', 'RECALLED', 'VOID', 'VOIDED', 'BOUNCED',
  'UNPAID', 'CANCELLATION', 'CANCEL', 'REVERSE', 'RVSL', 'REV', 'RET', 'RTRN', 'RETN', 'ADJ', 'ADJUSTMENT',
  'STOP', 'STOPPED', 'UNDELIVERABLE', 'UNCLAIMED', 'INSUFFICIENT', 'FEE',
  // A bank's channel, field and posting words ("Online Transfer to ALEX DOE via Zelle", "TRN:",
  // "ELECTRONIC DEPOSIT ZELLE ...", "POS REFUND VENMO*...").
  'DES', 'SEND', 'VIA', 'TRN', 'TRACE', 'ORIG', 'NAME', 'PPD', 'CCD', 'RTP', 'DEPOSIT', 'WITHDRAWAL',
  'ELECTRONIC', 'REQUEST', 'PAID', 'POSTED', 'BANK', 'AUTO', 'POS', 'DBT', 'CRD', 'DDA', 'CHECKCARD',
  'VISA', 'DIRECT', 'MERCHANT', 'VOUCHER', 'ADD', 'OUT', 'MONEY',
])
/**
 * Name-like tokens, one-letter ones included ("PAT O BRIEN"): confirmation codes carry digits, so
 * they are dropped. Latin accents fold ("JOSÉ" is JOSE); letters of any script count, with the
 * marks they are spelled with ("张伟", "राहुल").
 */
const nameTokens = (description: string): string[] =>
  description
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .normalize('NFC')
    .toUpperCase()
    // "*", "/", ";" and "-" separate words too: a reference stuck to a name ("JANE DOE*4155551234",
    // "JANE DOE-RETURNED") is dropped, not the name, and "MARY-ANN" is MARY ANN.
    .split(/[\s*/;-]+/)
    .filter((w) => !/\d/.test(w))
    .map((w) => w.replace(/[^\p{L}\p{M}]/gu, ''))
    .filter((w) => w.length >= 1 && !NOT_A_NAME.has(w))
/**
 * The counterparty's name words: what follows TO or FROM; failing those, a "*" or ";" after
 * the app's name ("CASH APP*JANE DOE"); failing those, the whole line ("ZELLE PAYMENT ALEX
 * DOE", whose app and payment words aren't names; "anchored" is false then). Up to a bank field ("DES:", "ID:", "INDN:",
 * which can carry the account holder's own name), an account word ("ACCT"), a memo ("for ...", a
 * quote) or a reference.
 */
interface Counterparty {
  words: string[]
  /** The name's letters run together, one-letter parts included ("PATOBRIEN"). */
  letters: string
  /** Read after TO/FROM, "*" or ";", not from the whole line. */
  anchored: boolean
  /** Read after TO or FROM. */
  named?: boolean
}
/** Longer than any real description: the scan for a name after each TO/FROM stays short. */
const PARTY_SCAN_LIMIT = 256
const counterparty = (description: string): Counterparty => {
  // "... JANE DOE RETURNED TO SENDER NY S384 CARD 1234": the payee ends at the return phrase.
  const line = description.slice(0, PARTY_SCAN_LIMIT).replace(/\breturn(?:ed)?\s+to\s+sender\b.*$/i, ' RETURNED')
  // The first TO or FROM a name follows ("TO: ALEX DOE" too): a credit union may name the
  // account first ("ZELLE SEND FROM CHK 1234 TO ALEX DOE").
  const anchor = /\b(?:to|from)\b:?\s+/gi
  for (let m = anchor.exec(line); m !== null; m = anchor.exec(line)) {
    const party = nameIn(line.slice(m.index + m[0].length), true)
    if (namesSomeone(party)) return { ...party, named: true }
  }
  const star = /[*;]\s*(.*)$/.exec(line)?.[1]
  if (star !== undefined) return nameIn(star, true)
  // The whole line. On a Venmo or Cash App ACH line, only up to the entry ID: what follows it is
  // the holder's own name ("VENMO PAYMENT 230105 1023456789 ALEX DOE"). A Zelle line puts its
  // reference before the payee ("ZELLE DEBIT 2401051234 JANE DOE"). A heading of app and return
  // words before a colon isn't a field ("ZELLE PAYMENT RETURNED: JANE DOE").
  const whole = p2pService(line) === ZELLE ? line : line.replace(/\b\d{6,}\b.*$/, '')
  const heading = /^[^:]*:/.exec(whole)?.[0]
  const plainHeading = heading !== undefined && nameTokens(heading).length === 0 && !FIELD_WORD.test(heading)
  return nameIn(plainHeading ? whole.slice(heading.length) : whole, false)
}
/** A state's or territory's code, as a card-rail line ends with one. */
const PLACE_CODES = new Set([...US_STATE_CODES, 'PR', 'GU', 'VI', 'AS', 'MP'])
/**
 * Any letters after TO, FROM, "*" or ";": a payee, if only initials ("FROM J", "CASH APP*AL
 * REFUND"). Not a card-rail line's trailing state ("VENMO *REFUND NY").
 */
const writesPayee = (description: string): boolean => {
  const line = description.slice(0, PARTY_SCAN_LIMIT)
  const anchor = /\b(?:to|from)\b:?\s+/gi
  for (let m = anchor.exec(line); m !== null; m = anchor.exec(line)) {
    if (nameIn(line.slice(m.index + m[0].length), true).letters !== '') return true
  }
  const star = /[*;]\s*(.*)$/.exec(line)?.[1]
  if (star === undefined) return false
  const state = /(?:^|\s)([a-z]{2})\s*$/i.exec(star)
  const payee = state && PLACE_CODES.has(state[1].toUpperCase()) ? star.slice(0, state.index) : star
  return nameIn(payee, true).letters !== ''
}
/** A bank field's label: what follows it may be the holder's own name or an ID, not the payee. */
const FIELD_WORD = /\b(?:des|id|indn|co|orig|trn|trace|name|conf|ref)\b/i
/** A name, not a lone state or initial ("TO SENDER NY"): two words, or one of three or more letters. */
const namesSomeone = (party: Counterparty): boolean =>
  party.words.length >= 2 || party.words.some((w) => w.length >= 3)
const nameIn = (text: string, anchored: boolean): Counterparty => {
  const tokens = nameTokens(text.split(/\b(?:des|id|indn|co\s*id|conf|ref|memo|for|acct|account|chk|checking|sav|savings|share|ending)\b|["#:]/i)[0])
  return { words: tokens.filter((w) => w.length >= 2), letters: tokens.join(''), anchored }
}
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
  // A Venmo or Cash App line with no TO/FROM may carry a city ("VENMO PAYMENT NEW YORK NY"): one
  // side must name the person. Zelle lines carry no city ("ZELLE SEND ALEX DOE").
  if (!a.anchored && !b.anchored && service !== ZELLE) return false
  // A card-rail line ("CASH APP*JANE DOE SAN FRANCISCO CA", "VENMO *VISA DIRECT NEW YORK NY") ends
  // in a city: there, a shorter name inside a longer one counts only when read after TO or FROM.
  if (service !== ZELLE && a.words.length !== b.words.length) {
    const [shorter, longer] = a.words.length < b.words.length ? [a, b] : [b, a]
    // Unless the shorter name starts the longer one: the name, then a city ("VENMO *ALEX DOE NEW YORK NY").
    const starts = shorter.words.every((w, i) => longer.words[i] === w)
    if (!shorter.named && !starts) return false
  }
  return sameName(a, b)
}
/**
 * The same person on both lines: at least two name words, all of them on the other side too, two
 * of three or more letters unless both sides name exactly the same words; or, both lines naming
 * the person, the same six or more letters spaced or punctuated differently ("MARYANN LEE" /
 * "MARY-ANN LEE", "PAT O'BRIEN" / "PAT O BRIEN").
 */
function sameName(a: Counterparty, b: Counterparty): boolean {
  if (a.anchored && b.anchored && a.words.length >= 2 && b.words.length >= 2 && a.letters.length >= 6 && a.letters === b.letters) return true
  const [shorter, longer] = [new Set(a.words), new Set(b.words)].sort((x, y) => x.size - y.size)
  if (shorter.size < 2 || ![...shorter].every((w) => longer.has(w))) return false
  return [...shorter].filter((w) => w.length >= 3).length >= 2 || shorter.size === longer.size
}
/** Exactly the same name words, two or more of them of three or more letters. */
const sameFullName = (a: Counterparty, b: Counterparty): boolean =>
  a.words.length >= 2 &&
  a.words.length === b.words.length &&
  a.words.every((w) => b.words.includes(w)) &&
  a.words.filter((w) => w.length >= 3).length >= 2
/** How a bank words an incoming instant payment without naming the app. */
const PLAIN_PEER_RECEIPT = /\b(?:p2p|rtp|instant\s+payment|real[\s-]*time\s+payment|online\s+transfer|deposit\s+from|electronic\s+deposit)\b/i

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
/**
 * Money moved from a bank account into the user's own peer-app balance ("VENMO ADDFUNDS", "VENMO
 * *ADD-FUNDS", "CASH APP*TRANSFER", "VENMO BANK TRANSFER"), or into the app's investing or savings
 * right after its name ("CASH APP*BITCOIN", "CASH APP*SAVINGS"; not a payee named so: "ZELLE
 * PAYMENT NORTHWIND INVESTMENTS LLC", "CASH APP*JANE DOE*SAVINGS").
 */
export const WALLET_TOP_UP = new RegExp(
  String.raw`${PEER_HEAD}(?:\badd[\s-]*(?:funds|cash|money)\b|\baddfunds\b|\btop\s*-?\s*up\b|\b(?:venmo|cash\s*app|square\s*cash)\b[\s*]*(?:(?:bitcoin|btc|crypto|invest\w*|stocks?|savings)\b|(?:bank\s+)?transfer\s*$))`,
  'i',
)
/** A move into the app itself, only its account words after ("ONLINE TRANSFER TO VENMO", "TRANSFER TO CASH APP SAVINGS XXXX1234"). */
const TO_THE_APP = /\bto\s+(?:venmo|cash\s*app|square\s*cash)\b(?:\s+(?:acct|account|balance|wallet|savings|sav|[x*.]+\d+|\d+))*\s*$/i
/** Money moved into the user's own balance in a peer app, or into its investing or savings. */
export const isAppTopUp = (description: string): boolean => WALLET_TOP_UP.test(description) || TO_THE_APP.test(description)

/** A peer-app payment, not a payment to a peer app's credit card ("VENMO CREDIT CARD PMT", PEER_CARD_PAYMENT). */
export const isPeerPayment = (description: string): boolean =>
  P2P_WORD.test(description) && !PEER_CARD_PAYMENT.test(description)

const NOT_A_CARD = String.raw`(?!.*\b(?:mortgage|mtg|loans?|lending|heloc|home\s+equity|escrow|lease|ins|insurance|p\s*&\s*c|auto\s+(?:loan|fin|finance)|purchase|pur|pos|dda|checkcard|check\s+card|debit\s+(?:card|crd|purchase)|dbt\s+(?:card|crd)|visa\s+debit|atm|fee|gift|amex\s+send|ln|merchant|merch|paymentech|elavon|tsys|fiserv|first\s+data|worldpay|heartland(?!\s+(?:cu|fcu|credit\s+union|bank|federal))|global\s+payments|clover(?!\s+(?:cu|fcu|credit\s+union|bank|federal))|square(?!\s+(?:one\s+)?(?:cu|fcu|credit\s+union|bank|federal))|authorized\s+on)\b)`
/** A processor's "CARD SERVICES" too names card payments, but also merchant fees ("ELAVON CARD SERVICES"). */
const CARD_SERVICES = String.raw`\bcard\s*(?:srvc|svcs?|services?)\b`
/** Card-payment tokens no biller writes ("CRD AUTOPAY", "TO CREDIT CARD", "APPLECARD", Venmo's card). */
const CARD_TOKEN_NAMED = String.raw`\bcrd\s*(?:des:\s*)?(?:auto\s*pay|epay|pmt|pymt)\b|\bto\s+crd\b|\bto\s+credit\s*card\b|\bcrcardpmt\b|\bcardmember\s*serv|\bapplecard\b|\bbarclaycard\b|\bvenmo\s+(?:credit\s*)?(?:card|crd|visa|cc)\b`
/** Generic tokens, which a biller's own descriptor carries too ("TUITION CC PAYMENT", "CITY OF ANYTOWN CREDIT CARD PAYMENT"). */
const CARD_TOKEN_GENERIC = String.raw`\bcc\s*(?:pmt|pymt|payment)\b|\bccpa?ymt\b|\bcredit\s*card\s*(?:auto\s*pay|pmt|pymt|payment|epay)\b|\bcreditcard\b|\bcard\s*(?:pmt|pymt|autopay|auto\s*pay)\b`
const CARD_TOKEN_CORE = `${CARD_TOKEN_NAMED}|${CARD_TOKEN_GENERIC}`
/**
 * A peer-app line that pays a card: a card-payment token or Venmo's card ("VENMO CREDIT CARD PMT",
 * "BILLPAY VENMO CREDIT CARD", "SYNCB VENMO PMT") before any memo, which starts at FOR or a quote ("ZELLE TO JANE DOE FOR CARD PMT" pays Jane). Not a
 * payee named like an issuer ("Zelle payment to Citi Garcia").
 */
const CARD_TOKEN = `${CARD_TOKEN_CORE}|${CARD_SERVICES}`
export const PEER_CARD_PAYMENT = new RegExp(String.raw`^(?:(?!\bfor\b|"|\s').)*(?:${CARD_TOKEN}|\bcredit\s*card\b|\bsync(?:hrony|b)\b)`, 'i')
/** Issuers that don't make car or home loans: their name with payment wording is a card payment. */
const CARD_ISSUER = String.raw`\b(?:amex|american\s+express|discover|citi(?!\s*(?:bike|field))|barclays|synchrony|syncb)\b`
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
/** Store cards, whose payments carry only a generic card token ("TARGET CARD PMT", "KOHLS CREDIT CARD PAYMENT"). */
const STORE_CARD = String.raw`\b(?:target|macy'?s|kohl'?s|amazon|best\s*buy|home\s*depot|lowe'?s|walmart|old\s*navy|nordstrom|jcpenney|jcp|wayfair|sams\s*club|care\s*credit|usaa|shell)\b`
/** Between an issuer's name and payment wording, only bank and channel words ("AMERICAN EXPRESS ACH PMT", BofA's "DES:ACH PMT"). */
const ISSUER_FILLER = String.raw`(?:[\s:]+(?:bank|ach|online|mobile|web|electronic|e|card|crd|us|usa|des|venmo))*`
const labelPattern = (tokens: string): RegExp =>
  new RegExp(
    `^${NOT_A_CARD}(?:.*(?:${tokens}|${CARD_ISSUER}${ISSUER_FILLER}[\\s:]*${PAY}|${PAY}(?:\\s+(?:to|ach|online|web))*\\s+${CARD_ISSUER}(?:\\s+(?:card|crd|bank))*(?![\\s-]*(?!(?:return(?:ed)?|reversal|reversed|rtn|nsf)\\b)[a-z]))|(?=.*${PAY}).*(?:${BANK_ISSUER}.*${CARD_WORD}|${CARD_WORD}.*${BANK_ISSUER}))`,
    'i',
  )
/**
 * A card payment by its wording alone, to label one the card's own file doesn't show: narrower
 * than CARD_PAYMENT_SENT, which pairs only with a card-side line. An issuer's name with payment
 * wording only next to it, bank and channel words aside ("SYNCHRONY BANK PAYMENT", "ACH PMT
 * AMEX"), not across another business's name ("AMEX TRAVEL PAYMENT", "CITI TRENDS PAYMENT"); a
 * bank's name with a card word; a token no biller writes; a store card's generic token. Never a
 * processor's fee ("ELAVON CARD SERVICES", NOT_A_CARD).
 */
export const CARD_PAYMENT_NAMED = labelPattern(
  // Bounded gaps: nested inside labelPattern's leading .*, an unbounded one went cubic.
  `${CARD_TOKEN_NAMED}|${STORE_CARD}.{0,80}?(?:${CARD_TOKEN_GENERIC}|${CARD_SERVICES}(?=.{0,80}?${PAY}))|(?:${CARD_TOKEN_GENERIC}).{0,80}?${STORE_CARD}`,
)
/** CARD_PAYMENT_NAMED, or a generic token alone ("CREDIT CARD PAYMENT", "CARD SERVICES PMT"): read after every biller's own rule. */
export const CARD_PAYMENT_LABEL = labelPattern(`${CARD_TOKEN_CORE}|${CARD_SERVICES}(?=.{0,80}?${PAY})`)
/**
 * Terser card-side wording ("MOBILE PYMT", "CAPITAL ONE AUTOPAY PYMT", "BA ELECTRONIC PAYMENT",
 * "Payment Received", Discover's "DIRECTPAY FULL BALANCE"): the whole line, with at most an issuer's name before it and reference
 * numbers after. A bank account can show the same words on real income ("ONLINE PAYMENT
 * NORTHWIND CLIENT"), so these count only when paired with a debit worded like a card payment,
 * never on their own in Phase 1.
 */
const CARD_SIDE_HEAD = new RegExp(
  `^(?!.*\\b(?:from|refund|reversal|returned)\\b)\\W*(?:(?:${BANK_ISSUER}|${CARD_ISSUER}|ba|bank|card)\\s+)*` +
    `(?:(?:(?:web\\s+)?(?:mobile|online|web|internet|electronic|automatic|automtc|autopay|auto\\s*pay|auto)\\s+(?:pymt|pmt|payment)(?:\\s+received)?|payment\\s+received)(?:\\s*-\\s*(?:web|online|mobile))?|directpay(?:\\s+full\\s+balance(?:\\s*see\\s+details\\s+of\\s+your\\s+next\\s+directpay\\s+below)?)?)\\b`,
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

/** The account a row belongs to: its file's account (lib/dedupe.ts), or its file before that's known. */
const accountOf = (tx: Transaction): string => tx.account ?? tx.sourceFile

const toCents = (amount: number): number => Math.round(amount * 100)

/**
 * A card's side of a payment worded as a transfer from the paying account: Apple Card writes
 * "INTERNET TRANSFER FROM ACCOUNT ENDING IN 1234". Not any transfer in ("TRANSFER FROM
 * BROKERAGE"), which is the far side of some other move.
 */
const CARD_SIDE_TRANSFER = /\btransfer\s+from\s+(?:acct|account)\s+ending\s+(?:in\s+)?\d{2,}\b/i
/**
 * The same, worded as a payment from an account type at the start of the line ("Online payment
 * from CHK 1234", "PAYMENT FROM SHARE 0001"), or a credit union's transfer from a share ("TRANSFER
 * FROM SHARE 01"). Pairs only with a debit worded like a card payment. Not any "TRANSFER FROM
 * SAVINGS", which a bank file shows for the user's own moves too.
 */
const CARD_SIDE_FROM = /^\W*(?:(?:online|mobile|web|internet|electronic)\s+)?(?:(?:payment|pymt|pmt)\s+from\s+(?:chk|checking|share|sav|savings|acct|account)|(?:transfer|xfer)\s+from\s+share)\b/i

/**
 * The card statement's debit undoing a payment that bounced, worded as such on its own ("PAYMENT
 * REVERSAL", "RETURNED PAYMENT", "AUTOMATIC PAYMENT - RETURNED"); not a fee for it.
 */
const CARD_SIDE_REVERSAL =
  /^(?!.*\b(?:fees?|charge)\b)\W*(?:(?:(?:automatic|online|electronic|mobile|ach|autopay)\s+)?(?:payment|pymt|pmt)\b[\s-]*(?:reversal|reversed|returned|return|rtn)\b|(?:returned|reversed)\s+(?:payment|pymt|pmt)\b|return\s+of\s+(?:payment|pymt|pmt)\b)/i
/** A line without the dashes, colons, brackets and spaces left at its end; a loop, as a regex went quadratic. */
function trimTrailing(line: string): string {
  let end = line.length
  while (end > 0 && /[\s\-–:()]/.test(line[end - 1])) end--
  return line.slice(0, end)
}
const RETURNED_ITEM_ALL = /\b(?:reversal|reversed|return(?:ed)?|rtn|cancell?ed|chargeback|nsf|bounced|dishonou?red|reject(?:ed)?|unpaid)\b/gi
/**
 * Any card-side payment line with return wording, once that is set aside ("PAYMENT THANK YOU
 * REVERSAL", "CITI AUTOPAY PAYMENT RETURNED", "NSF PAYMENT RETURN"): paired only with a bank's
 * return of a card payment.
 */
const isCardSideReversal = (description: string): boolean => {
  if (CARD_SIDE_REVERSAL.test(description)) return true
  if (/\b(?:fees?|charge)\b/i.test(description) || !isReturnedItem(description)) return false
  const line = trimTrailing(description.replace(RETURNED_ITEM_ALL, ' ')).replace(/\s+/g, ' ').trim()
  return (
    /^\W*(?:(?:ach|automatic|online|electronic|internet)\s+)?(?:payment|pymt|pmt)\W*$/i.test(line) ||
    CARD_PAYMENT_RECEIVED.some((p) => p.test(line)) ||
    isCardSidePayment(line) ||
    CARD_PAYMENT_SENT.test(line)
  )
}
/** A payment that bounced or was undone: never the card side of a payment that went through. */
const REVERSED = /\b(?:reversal|reversed|returned?|refund(?:ed)?|chargeback|nsf)\b/i
/** A bank's word for a payment that came back; not "refund", which a memo or a repayment uses too. */
const RETURN_WORD = /\b(?:reversal|reversed|return(?:ed)?|rtn|cancell?ed|chargeback|nsf)\b/i
/** How a bank posts a peer payment that never went through, on a line that names nobody ("VENMO CASHOUT FAILED"). */
const FAILED_WORD =
  /\b(?:expired|failed|declined|rejected|recall(?:ed)?|void(?:ed)?|bounced|unpaid|cancellation|reverse|adjustment|stop\s+payment|stopped|undeliverable|unclaimed|insufficient)\b/i
/** Short forms of the same ("RVSL", "ADJ"), which also start names ("REV JOHN SMITH", "ADJ PLUMBING"): only right before a TO/FROM payee, or last on a line that names nobody. */
const FAILED_ABBREVIATION = /\b(?:cancel|rev|ret|rvsl|rtrn|retn|adj)\b/i
/** A return word a bank appends, even after a memo; not a bare "RETURN", which a memo can end with. */
const TRAILING_RETURN = /\b(?:reversal|reversed|returned|rtn|cancell?ed|chargeback|nsf)\b/i
/** After a FOR memo, a bank's appended word; not CANCELLED, which a memo ends with too ("FOR FLIGHT CANCELLED"). */
const MEMO_END_RETURN = /\b(?:reversal|reversed|returned|rtn|chargeback|nsf)\b/i
/** A non-peer payment that bounced or came back ("AMEX EPAYMENT RETURN", "CARD PMT DISHONORED"); not a refund. */
const RETURNED_ITEM = /\b(?:reversal|reversed|return(?:ed)?|rtn|cancell?ed|chargeback|nsf|bounced|dishonou?red|reject(?:ed)?|unpaid)\b/i
export const isReturnedItem = (description: string): boolean => RETURNED_ITEM.test(description)
const RETURN_FEE = /\b(?:fees?|charge)\b/i
/** Where a peer line's memo starts: FOR, a quote, or an apostrophe after a space (not "O'BRIEN"). */
const MEMO_START = /\bfor\b|"|\s'/i
/** A label a reference follows ("CONF ABCDEF", "TRN: 1234", "REF # WFCT..."). */
const REFERENCE_LABEL = /^(?:conf(?:irmation)?|ref|id|no|trn|txn|seq|trace|orig)[#:.-]*$/i
/**
 * Not a word of the line's own: a token with a digit, a reference label or what follows one, an
 * ACH entry code ("PPD", "WEB"), a month ("ON JAN 12"), or two letters ("ON", "CR", a state).
 */
const isReference = (token: string, previous: string | undefined): boolean =>
  /\d/.test(token) ||
  REFERENCE_LABEL.test(token) ||
  (previous !== undefined && REFERENCE_LABEL.test(previous)) ||
  /^(?:[a-z]{0,2}|ppd|ccd|web|tel|jan|feb|mar|apr|may|jun|jul|aug|sept?|oct|nov|dec)[#:.-]*$/i.test(token)
/**
 * A peer payment returned or reversed: a bank's return word before the payee, which starts at TO,
 * FROM, "*" or ";" ("WF ZELLE RETURNED TO JANE DOE"), or, on a line with none of those, among the
 * app's own words after its name ("ZELLE PMT RTN JANE DOE"); or a bank's word (RETURNED, not a bare
 * RETURN) as the line's last word, a reference or date aside ("ZELLE PAYMENT TO JANE DOE RETURNED
 * ON 01/10"), before a memo ("... RETURNED FOR RENT") or appended after a FOR memo ("ZELLE TO JOHN
 * DOE FOR RENT RETURNED", not CANCELLED there). Given the row's direction, a word at the end that
 * the payee's side contradicts doesn't count (a credit FROM someone is money received: "VENMO FROM
 * JANE DOE concert cancelled"), and where the side agrees a bare RETURN counts too ("ZELLE PAYMENT
 * TO JANE DOE RETURN", a credit). Not elsewhere after a name, where it is a memo
 * ("ZELLE TO JANE DOE RETURN TRIP", "CASH APP*JANE DOE RETURN TRIP"), nor in a quote ("VENMO TO
 * JANE \"concert cancelled\""), nor elsewhere after FOR; not "REFUND" on a line that names someone ("ZELLE REFUND FROM JOHN DOE"
 * and "ZELLE FROM JOHN DOE REFUND" are both someone paying the user back). Not a fee for a return ("ZELLE RETURNED
 * PAYMENT FEE"), which is spending; a fee in the memo doesn't count. Code, not a regex: a pattern
 * for "the last word, a reference aside" backtracked exponentially on a long run of references.
 */
export function isPeerReturned(description: string, type?: 'debit' | 'credit'): boolean {
  const memo = MEMO_START.exec(description)
  const text = memo ? description.slice(0, memo.index) : description
  if (RETURN_FEE.test(text)) return false
  // Before the app's name ("RETURNED ZELLE ..."), or after it up to the payee: TO, FROM, "*" or ";"
  // ("SP *ZELLE RETURNED TO JANE DOE"). A "*" or ";" right after the name only separates it
  // ("CASH APP*RETURN JANE DOE").
  const app = P2P_WORD.exec(text)
  // Not a failure word in a payee written before the app ("Online Transfer from ADJ PLUMBING via
  // Zelle"). A short form ("RVSL", "ADJ") also starts names, so it counts only on a line that names
  // nobody ("RVSL OF VENMO PAYMENT ...", "CANCEL CASH APP*CASH OUT").
  let nameless: boolean | undefined
  const namesNobody = (): boolean => (nameless ??= !namesSomeone(counterparty(text)))
  const shortForm = (words: string): boolean => FAILED_ABBREVIATION.test(words) && namesNobody()
  // REFUND is someone paying the user back when the line names them, even by initials ("ZELLE
  // REFUND FROM AL", "CASH APP*J D REFUND"); on one that names nobody, the payment came back
  // ("REFUND VENMO PAYMENT 1023456789 WEB", "CASH APP*REFUNDED").
  if (/\brefund(?:ed)?\b/i.test(text) && namesNobody() && !writesPayee(text)) return true
  if (app) {
    const before = text.slice(0, app.index)
    const head = before.split(/\b(?:to|from|via)\b/i)[0]
    if (RETURN_WORD.test(before) || FAILED_WORD.test(head) || shortForm(head)) return true
  }
  const rest = text.slice(app ? app.index + app[0].length : 0).replace(/^\s*[*;]/, '')
  const payee = /\b(?:to|from)\b|[*;]/i.exec(rest)
  if (payee) {
    const head = rest.slice(0, payee.index)
    if (RETURN_WORD.test(head)) return true
    if (/^\s*(?:to|from)\b/i.test(rest.slice(payee.index)) && (FAILED_WORD.test(head) || FAILED_ABBREVIATION.test(head))) return true
  } else {
    // The words up to the payee, read together for a phrase ("VENMO DES:STOP PAYMENT ...").
    const lead: string[] = []
    for (const word of rest.split(/[^a-z]+/i).filter(Boolean)) {
      if (!NOT_A_NAME.has(word.toUpperCase())) break
      lead.push(word)
    }
    const leading = lead.join(' ')
    if (RETURN_WORD.test(leading) || FAILED_WORD.test(leading) || shortForm(leading)) return true
  }
  // At the end: a payee's side that contradicts the row's direction rules a return word out (a
  // credit FROM someone, a debit TO someone). Otherwise only a bank's word, since a memo can end in
  // RETURN ("TAX RETURN"), unless the side agrees. Before any memo ("... RETURNED FOR RENT"); after
  // FOR, a bank's appended word other than CANCELLED ("... FOR RENT RETURNED"); never in a quote,
  // which the user wrote ("concert cancelled").
  const side = payeeSide(text)
  const agrees = type !== undefined && side !== undefined
  if (agrees && (side === 'to') !== (type === 'credit')) return false
  const [previous, last] = lastWords(text)
  if ((agrees ? RETURN_WORD : TRAILING_RETURN).test(last)) return true
  // A line that names nobody: a bare RETURN after an ACH entry code ("... CO ID:3264681992 WEB
  // RETURN"), or a failure word ("VENMO PAYMENT ... FAILED").
  if (side === undefined && /^return$/i.test(last) && /^(?:web|ppd|ccd|tel|nsf|ach|credit)$/i.test(previous)) return true
  if (side === undefined && !namesSomeone(counterparty(text))) {
    // A line that names nobody has no payee for a memo to follow: a return phrase at the end
    // ("... WEB RETURNED ITEM", "RETURN OF FUNDS"), or a failure word ("... STOP PAYMENT").
    const tail = lastWords(text, 3)
    if (tail.some((w) => RETURN_WORD.test(w) || FAILED_ABBREVIATION.test(w)) || FAILED_WORD.test(tail.join(' '))) return true
  }
  if (memo === null) return false
  return MEMO_END_RETURN.test(lastWord(description.replace(/"[^"]*"?|\s'[^']*'?/g, ' ')))
}

/** The last word of a line, references and dates aside. */
function lastWord(text: string): string {
  return lastWords(text)[1]
}
const WORD_CHAR = /[\p{L}\p{N}]/u
const REFERENCE_END = /[\p{L}\p{N}#:.-]/u
/**
 * A token without the punctuation around it ("(RETURN)" is RETURN, "-" is nothing), keeping a
 * reference's own trailing "#", ":", "." or "-". A loop: as a regex, a long run of punctuation
 * went quadratic.
 */
function trimToken(token: string): string {
  let start = 0
  let end = token.length
  while (start < end && !WORD_CHAR.test(token[start])) start++
  while (end > start && !REFERENCE_END.test(token[end - 1])) end--
  return token.slice(start, end)
}
/** The last words of a line, references and dates aside: two by default, the last one last. */
function lastWords(text: string, count = 2): string[] {
  const tokens = text.trim().split(/\s+/).map(trimToken).filter(Boolean)
  while (tokens.length > 0 && isReference(tokens[tokens.length - 1], tokens[tokens.length - 2])) tokens.pop()
  const tail = tokens.slice(-count)
  return [...Array<string>(count - tail.length).fill(''), ...tail]
}
/**
 * The side a peer line names its counterparty on: the TO or FROM a name follows, as counterparty()
 * reads it ("ZELLE RECEIVE TO CHK 1234 FROM JANE DOE" is FROM). Undefined when none does, or when
 * both do ("ZELLE PAYMENT TO ALEX DOE FROM JANE DOE").
 */
function payeeSide(text: string): 'to' | 'from' | undefined {
  const line = text.slice(0, PARTY_SCAN_LIMIT)
  const named = new Set<'to' | 'from'>()
  const anchor = /\b(to|from)\b:?\s+/gi
  for (let m = anchor.exec(line); m !== null; m = anchor.exec(line)) {
    if (namesSomeone(nameIn(line.slice(m.index + m[0].length), true))) named.add(m[1].toLowerCase() === 'to' ? 'to' : 'from')
  }
  return named.size === 1 ? [...named][0] : undefined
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
 * A card statement's line for a payment it received ("PAYMENT THANK YOU", "Payment Received",
 * "MOBILE PYMT"): the file it's in is a card's. lib/fileCoverage.ts reads it so; pairing doesn't.
 */
export const isCardStatementLine = (tx: Transaction): boolean =>
  isCardLine(tx) || (tx.type === 'credit' && !REVERSED.test(tx.description) && isCardSidePayment(tx.description))

/** Card issuers as a payment's description names them (CARD_ISSUER, BANK_ISSUER and the named cards), and as the app says them */
const ISSUER_NAMES: [RegExp, string][] = [
  [/\b(?:amex|american\s+express)\b/i, 'American Express'],
  [/\bdiscover\b/i, 'Discover'],
  // CITIBANK and CITICARD too, not CITI BIKE, CITIFIELD or CITIZENS
  [/\bciti(?:bank|cards?)?\b(?!\s*(?:bike|field))/i, 'Citi'],
  [/\bbarclay(?:s|card)\b/i, 'Barclays'],
  [/\bsync(?:hrony|b)\b/i, 'Synchrony'],
  [/\bapple\s*card\b/i, 'Apple'],
  [/\bchase\b/i, 'Chase'],
  [/\bwells\s+fargo\b/i, 'Wells Fargo'],
  [/\bbank\s+of\s+america\b|\bbk\s+of\s+amer\b|\bbofa\b/i, 'Bank of America'],
  // US BANK, U.S. BANK, USBANK
  [/\bu\.?\s?s\.?\s*bank\b/i, 'U.S. Bank'],
  [/\bcapital\s+one\b/i, 'Capital One'],
  [/\btd\s+bank\b/i, 'TD Bank'],
  [/\bpnc\b/i, 'PNC'],
  [/\btruist\b/i, 'Truist'],
  [/\bfifth\s+third\b/i, 'Fifth Third'],
  [/\bkeybank\b/i, 'KeyBank'],
  [/\bcitizens\s+bank\b/i, 'Citizens Bank'],
  [/\bnavy\s+federal\b/i, 'Navy Federal'],
]

/** The card issuer a payment's description names, as the app says it ("American Express"), if it names one */
export function issuerIn(description: string): string | undefined {
  return ISSUER_NAMES.find(([pattern]) => pattern.test(description))?.[1]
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
 *  2 — a transfer word on one side and a plain deposit or withdrawal on the other that names
 *      no one else after TO/FROM (an account, or the transfer's originator); or a plain
 *      withdrawal and deposit that each name one of the user's accounts after TO/FROM;
 * Never: a peer payment with anything else; a card-side payment line with a bill or a bare
 * transfer (the line is a transfer on its own, so pairing would only hide the debit); ACH
 * alone, which most electronic bills and income carry; a check, cash or bonus deposit.
 */
function pairStrength(debit: Transaction, credit: Transaction): number {
  const out = debit.description
  const into = credit.description
  if (isPeerPayment(out) || isPeerPayment(into)) {
    if (samePeerTransfer(out, into)) return 4
    // A Zelle payment to the user's own account at a bank whose receipt doesn't name Zelle ("P2P
    // CREDIT ALEX DOE", "INSTANT PAYMENT FROM ALEX DOE"): exactly the same name on both.
    if (p2pService(out) !== ZELLE || P2P_WORD.test(into) || !PLAIN_PEER_RECEIPT.test(into)) return 0
    return sameFullName(counterparty(out), counterparty(into)) ? 2 : 0
  }
  // A card payment that bounced: the bank's return of it ("AMEX EPAYMENT ACH PMT RETURN") and the
  // card's reversal ("PAYMENT REVERSAL", "RETURNED PAYMENT") cancel, as the payment and the card's
  // thank-you line do.
  if (isReturnedItem(into) && CARD_PAYMENT_SENT.test(into) && isCardSideReversal(out)) return 3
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
  if ((CARD_SIDE_TRANSFER.test(into) || CARD_SIDE_FROM.test(into)) && !REVERSED.test(into) && CARD_PAYMENT_SENT.test(out)) return 3
  // The plain side mustn't name someone else either ("Deposit from ACME INC" is a payment in).
  if (outTransfer && PLAIN_DEPOSIT.test(into) && plainOwnSide(into)) return 2
  if (intoTransfer && PLAIN_WITHDRAWAL.test(out) && plainOwnSide(out)) return 2
  if (PLAIN_WITHDRAWAL.test(out) && PLAIN_DEPOSIT.test(into) && toOwnAccount(out) && toOwnAccount(into)) return 2
  return 0
}

/**
 * Match transactions that are transfers between the user's own accounts.
 *
 * Phase 1 flags descriptions that are transfers on their own (TRANSFER_PATTERNS), a card
 * statement's payment line (isCardLine), and peer payments received (P2P_WORD on a credit).
 * A peer payment sent usually pays a person (a sitter, a cleaner), which is spending; one to
 * the user's own account elsewhere is caught by Phase 2 when both accounts' files are loaded.
 *
 * Phase 2 pairs a debit in one account with a credit in another: the two sides of one transfer
 * or card payment. A pair needs the exact same amount to the cent, dates at most
 * PAIR_WINDOW_DAYS calendar days apart, and wording that fits (pairStrength). Pairing is
 * one-to-one, so one card payment cannot cancel several similar-sized rows. Tiers are paired
 * strongest first, each with a maximum matching (see maximumMatching). Phase 1 rows stay
 * eligible as partners: that is how a checking-side card payment ("... CRD AUTOPAY") becomes a
 * transfer, by its card-side counterpart.
 *
 * Rows within one account are never paired: a debit and a credit in one account are as likely to
 * be a charge and its refund as a transfer. An account is a row's `account` (lib/dedupe.ts, which
 * joins overlapping exports of one account), or its file before that is known.
 */
export function detectTransfers(transactions: Transaction[]): Set<string> {
  const transferIds = new Set<string>()
  const { netted, topUps } = nettedPeerPairs(transactions)

  for (const tx of transactions) {
    if (netted.has(tx.id)) {
      transferIds.add(tx.id)
      continue
    }
    // A peer payment sent is spending however it's worded ("ZELLE TRANSFER TO ..."): only a
    // pair in Phase 2 makes it a transfer. One received is a transfer, and so is topping up
    // the user's own balance ("VENMO ADDFUNDS"). A return undoes the other direction: a
    // payment sent coming back isn't one, a payment received taken back is.
    const flagged = isPeerPayment(tx.description)
      ? (tx.type === 'credit') !== isPeerReturned(tx.description, tx.type) || isAppTopUp(tx.description)
      : tx.trade === true || isCardLine(tx) || TRANSFER_PATTERNS.some((p) => p.test(tx.description))
    if (flagged) {
      transferIds.add(tx.id)
    }
  }

  const paired = new Set(netted)
  // A trade is the user's own money moving within one account: never another account's partner
  for (const [debitId, creditId] of pairAcrossFiles(transactions.filter((tx) => !netted.has(tx.id) && !tx.trade))) {
    transferIds.add(debitId)
    transferIds.add(creditId)
    paired.add(debitId)
    paired.add(creditId)
  }

  for (const id of topUps(transferIds, paired)) transferIds.add(id)
  return transferIds
}

/** How long a bank can take to return a peer payment, or to take back one received. */
const RETURN_WINDOW_DAYS = 30
/** How many earlier rows of one account, app and amount a row is compared with: the closest ones. */
const NET_SCAN_LIMIT = 64
/** A bill or card payment that a bank reverses with its own text and the other sign. */
const REVERSIBLE_PAYMENT = /\bACH\s*(?:DEBIT|PMT|PAYMENT)\b/i
interface NetRow {
  tx: Transaction
  day: number
  party: Counterparty
  /** Worded as a return or reversal (isPeerReturned). */
  returned: boolean
  /** Money moved into the app (isAppTopUp): "VENMO TOP UP", "CASH APP ADD CASH". */
  topUp: boolean
  plain: string
}
/**
 * A payment and the row that undoes it, in one account, both held as transfers: the two cancel.
 * Wording can't be relied on to mark a return: a bank may post a reversal with the payment's own
 * text and the other sign, word it "EXPIRED" or "FAILED", or leave out the memo that put the
 * payment in Housing.
 * - A peer payment: the same app and amount the other way, within RETURN_WINDOW_DAYS. A row worded
 *   as a return nets first, with the closest earlier row naming the same person (samePayee with
 *   `loose`): a receipt from the same person in between isn't what came back. Last, a return that
 *   names nobody, with no other payment it could undo nearby, nets with a top-up. Then the rest, with
 *   exactly the same name, or the same text with a name or a reference. That is what main did for
 *   every peer row, and it also nets a repayment of the same amount by the same person.
 * - A bill or card payment ("ACH DEBIT", "CARD PMT"): the same text, amount the other way.
 * Each row nets once, with the closest earlier row.
 */
function nettedPeerPairs(transactions: Transaction[]): { netted: Set<string>; topUps: (hidden: Set<string>, paired: Set<string>) => string[] } {
  const netted = new Set<string>()
  const groups = new Map<string, { kind: string; rows: NetRow[] }>()
  // Peer debits by app and amount, in every file, for the top-up pass.
  const debitsByApp = new Map<string, NetRow[]>()
  for (const tx of transactions) {
    const peer = isPeerPayment(tx.description)
    if (!peer && !REVERSIBLE_PAYMENT.test(tx.description) && !CARD_PAYMENT_SENT.test(tx.description)) continue
    const kind = peer ? `p${p2pService(tx.description)}` : 'bill'
    const key = `${accountOf(tx)}|${kind}|${toCents(tx.amount)}`
    const row: NetRow = {
      tx,
      day: dayNumber(tx.date),
      party: peer ? counterparty(tx.description) : { words: [], letters: '', anchored: false },
      returned: peer && isPeerReturned(tx.description, tx.type),
      topUp: peer && tx.type === 'debit' && isAppTopUp(tx.description),
      plain: tx.description.trim().replace(/\s+/g, ' ').toUpperCase(),
    }
    const group = groups.get(key)
    if (group) group.rows.push(row)
    else groups.set(key, { kind, rows: [row] })
    if (peer && tx.type === 'debit') {
      const appKey = `${kind}|${toCents(tx.amount)}`
      const debits = debitsByApp.get(appKey)
      if (debits) debits.push(row)
      else debitsByApp.set(appKey, [row])
    }
  }
  for (const debits of debitsByApp.values()) debits.sort((a, b) => a.day - b.day)
  for (const { kind, rows } of groups.values()) {
    rows.sort((a, b) => a.day - b.day)
    const bill = kind === 'bill'
    const pass = (only: (row: NetRow) => boolean, matches: (a: NetRow, b: NetRow) => boolean): void => {
      for (let i = 0; i < rows.length; i++) {
        const later = rows[i]
        if (netted.has(later.tx.id) || !only(later)) continue
        for (let j = i - 1, seen = 0; j >= 0 && seen < NET_SCAN_LIMIT; j--, seen++) {
          const earlier = rows[j]
          if (later.day - earlier.day > RETURN_WINDOW_DAYS) break
          if (netted.has(earlier.tx.id) || earlier.tx.type === later.tx.type || !matches(earlier, later)) continue
          netted.add(earlier.tx.id)
          netted.add(later.tx.id)
          break
        }
      }
    }
    if (bill) {
      // Only a line that names its payee: a bare "ACH PAYMENT" could be anything.
      pass(() => true, (a, b) => a.tx.type === 'debit' && a.plain === b.plain && namesPayee(a.plain))
      continue
    }
    pass((row) => row.returned, (a, b) => samePayee(a, b, true))
    pass(() => true, (a, b) => samePayee(a, b, false))
  }
  // Last, once every row's fate is known (`hidden`: held as a transfer; `paired`: netted or paired
  // across accounts), a return that names nobody may be the app sending back a top-up in its account
  // ("VENMO TOP UP", then "VENMO REFUND"), whose words aren't a payee's: only when no payment it
  // could undo is still counted in the window in any file, since a return worded unlike its
  // payment fails samePayee. Each top-up is sent back once.
  const topUps = (hidden: Set<string>, paired: Set<string>): string[] => {
    const ids: string[] = []
    const used = new Set<string>()
    for (const { kind, rows } of groups.values()) {
      if (kind === 'bill') continue
      for (let i = 0; i < rows.length; i++) {
        const back = rows[i]
        if (hidden.has(back.tx.id) || !back.returned || back.tx.type !== 'credit' || namesSomeone(back.party) || writesPayee(back.tx.description)) continue
        if (paymentNear(debitsByApp.get(`${kind}|${toCents(back.tx.amount)}`) ?? [], back.day, hidden)) continue
        for (let k = i - 1; k >= Math.max(0, i - NET_SCAN_LIMIT); k--) {
          const up = rows[k]
          if (back.day - up.day > RETURN_WINDOW_DAYS) break
          if (!up.topUp || paired.has(up.tx.id) || used.has(up.tx.id)) continue
          used.add(up.tx.id)
          ids.push(up.tx.id, back.tx.id)
          break
        }
      }
    }
    return ids
  }
  return { netted, topUps }
}
/**
 * A peer debit still counted (not in `hidden`), other than a top-up, within RETURN_WINDOW_DAYS of
 * `day`, in debits sorted by day. Past NET_SCAN_LIMIT rows in the window, assume one is.
 */
function paymentNear(debits: NetRow[], day: number, hidden: Set<string>): boolean {
  let lo = 0
  let hi = debits.length
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (debits[mid].day < day - RETURN_WINDOW_DAYS) lo = mid + 1
    else hi = mid
  }
  for (let k = lo, seen = 0; k < debits.length && debits[k].day <= day + RETURN_WINDOW_DAYS; k++, seen++) {
    if (seen >= NET_SCAN_LIMIT) return true
    if (!debits[k].topUp && !hidden.has(debits[k].tx.id)) return true
  }
  return false
}
/**
 * Two peer lines of one app about one payment. Exactly the same name; the same text with a name;
 * or, on lines that name nobody, the same text but for entry numbers, sharing a reference of six
 * or more digits ("VENMO PAYMENT 1023456789 WEB ID: 3264681992" and "... 1023456790 WEB ID:
 * 3264681992"). With `loose`, for a line worded as a return, also the payment's name in part
 * ("ZELLE RETURNED TO NORTHWIND LLC" undoes "ZELLE TO NORTHWIND MORTGAGE LLC").
 */
function samePayee(a: NetRow, b: NetRow, loose: boolean): boolean {
  if (sameFullName(a.party, b.party)) return true
  if (a.plain === b.plain && a.party.words.length >= 2) return true
  if (loose && (sameName(a.party, b.party) || partOfName(a.party, b.party))) return true
  if (namesSomeone(a.party) || namesSomeone(b.party)) return false
  const numbers = (d: string): string[] => d.match(/\b\d{6,}\b/g) ?? []
  const shared = numbers(a.plain).some((n) => numbers(b.plain).includes(n))
  const strip = (d: string): string => d.replace(/\d+/g, '#')
  return shared && strip(a.plain) === strip(b.plain)
}
/** A bill line with a word of its own besides the ACH and payment wording ("MR COOPER ACH DEBIT", not "ACH PAYMENT"). */
const namesPayee = (line: string): boolean =>
  line
    .replace(/\b(?:ACH|DEBIT|PMT|PAYMENT|PYMT|WEB|PPD|CCD|ID|ONLINE|ELECTRONIC|CARD|CRD|CC|CREDIT|AUTOPAY|AUTO|BILL|EPAY)\b/g, ' ')
    .split(/[^A-Z]+/)
    .some((w) => w.length >= 3)
/** One side's single name word, of four or more letters, in the other's name ("NORTHWIND" in "NORTHWIND MORTGAGE"). */
const partOfName = (a: Counterparty, b: Counterparty): boolean => {
  const [shorter, longer] = a.words.length <= b.words.length ? [a, b] : [b, a]
  return shorter.words.length === 1 && shorter.words[0].length >= 4 && longer.words.includes(shorter.words[0])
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
      if (accountOf(credit) === accountOf(debit)) continue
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
