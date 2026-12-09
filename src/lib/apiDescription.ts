/** Field labels banks put in ACH lines (BofA's "INDN:", Chase's "IND NAME:", "TRN:", "TRACE#:"). */
const FIELD_LABEL = String.raw`(?:INDN|IND\s*NAME|IND\s*ID|ORIG\s*CO\s*NAME|ORIG\s*ID|CO\s*ID|ID|DES|DESC\s*DATE|CO\s*ENTRY\s*DESCR|SEC|TRACE\s*#?|EED|TRN)\s*:`
/**
 * The account holder's name or ID in a bank-added field, as in BofA's ACH lines ("... INDN:ALEX
 * DOE CO ID:9000313004 PPD") and Chase's ("... IND ID:ALEX DOE IND NAME:ALEX DOE TRN: ..."): it
 * runs to the next field, or to an ACH entry code that ends the line ("POP" can be a name). Not
 * a bare "NAME:", which labels payees and merchants too ("PAYEE NAME:", "MERCHANT NAME:").
 */
const HOLDER_NAME = new RegExp(String.raw`\b(?:INDN|IND\s*NAME|IND\s*ID)\s*:.*?(?=\s+${FIELD_LABEL}|\s+(?:PPD|CCD|WEB|TEL|ARC|BOC|POP)\s*$|$)`, 'gi')
/** Fields that identify the holder or the entry, one token each ("IND ID:ALEXDOE", "CO ID:PAYPALSI77", "TRACE#:0210000200"). */
const ID_FIELD = /\b(?:(?:CO|ORIG)\s*ID|TRACE\s*#?|EED|TRN)\s*:\s*\S*/gi
/** BofA's bare "ID:" field, one token: an account number, or the payee ("ID:UBER", "ID:7ELEVEN"). */
const BARE_ID = /\bID\s*:\s*(\S*)/gi
/**
 * A field value that is a number, not a name: masked ("XXXXX1234", "XXXX"); four or more digits
 * and no more letters than digits ("A1234"); or digits and letters mixed one at a time, no two
 * letters together ("A1B2C3"). Not a payee with a short number or an X in its name ("99 RANCH",
 * "3M", "F45", "7ELEVEN", "84LUMBER", "TJMAXX").
 */
const isNumberLike = (value: string): boolean => {
  const digits = value.match(/\d/g)?.length ?? 0
  const letters = value.match(/[A-Za-z]/g)?.length ?? 0
  if (/[X*]{2,}\d|^[X*]+$/i.test(value)) return true
  if (digits >= 4 && digits >= letters) return true
  return digits >= 2 && letters >= 2 && digits >= letters && !/[A-Za-z]{2}/.test(value)
}
/**
 * A masked account number anywhere, four or more digits after the mask ("XXXX1234", "XXXX-1234",
 * "x1234", "...1234", "…1234", "XXXX#1234", "*****5678", "XXXX 1234", "**** 1234"). Not a number
 * after a lone "*" or a short mask-like word and a space: a card processor's ("SQ *1849 COFFEE")
 * or a merchant's ("XX 2024 GALA", "PIER 1 IMPORTS X12"). After an account word, ACCOUNT_NUMBER
 * takes a lone "*" ("ACCT *123456").
 */
const MASKED_NUMBER = /(^|[^A-Za-z0-9])(?:(?:[X*.]{2,}|…)#?-?\d{4,}|[X*.]{3,}\s\d{4,}|X-?\d{4,})/gi
/** A card number masked in the middle, its first digits shown ("411111XXXXXX1111", "4111 11XX XXXX 1111"). */
const MASKED_CARD = /\b\d{4,6}[\s-]?[\dX*]{0,2}[X*]{2,}(?:[\s-]?[X*]{4})?[\s-]?\d{4}\b/gi
/**
 * An account or card number after an account word ("ACCT 0012345678", "ACCOUNT 123 456 7890",
 * "ACCT-123456", "CARD 1234", "ENDING IN 1234"); the word stays. Not a bare "ENDING", which a pay
 * period uses ("PAY PERIOD ENDING 0131").
 */
const ACCOUNT_NUMBER = /\b((?:CARD|CRD|ACCT|ACCOUNT)\s+ENDING(?:\s+IN)?|ACCT|ACCOUNT|A\/C|CHK|CHECKING|SAV|SAVINGS|CARD|CRD|ENDING\s+IN)([\s#:*_/-]*(?:(?:NO\.?|NBR|NUM(?:BER)?)[\s#:.*_/-]*)?)(?:\d{2,4}(?:\s\d{3,4})+|\d[\d-]{2,}\d)\b/gi
/**
 * Any run of seven or more digits, hyphens allowed ("ID NBR: 99887766", "1234-5678-9012"): an
 * account, reference or phone number, which says nothing about the merchant. Shorter runs stay
 * (store numbers, "7-ELEVEN 32145", a "DESC DATE:240102").
 */
const LONG_NUMBER = /\b\d[\d-]{5,}\d\b/g
/**
 * A year range or a date in a long number's shape ("2024-25", "2024-2025", "2024-01-31",
 * "06-10-2024"), which stays; not an account or sort code ("12-34-5678", "20-00-00").
 */
const isDateLike = (run: string): boolean => {
  if (/^(?:19|20)\d{2}-(?:\d{2}|(?:19|20)\d{2})$/.test(run)) return true
  const iso = /^(?:19|20)\d{2}-(\d{2})-(\d{2})$/.exec(run)
  if (iso) return realDate(Number(iso[1]), Number(iso[2]))
  const us = /^(\d{1,2})-(\d{1,2})-(?:\d{2}|\d{4})$/.exec(run)
  return us !== null && (realDate(Number(us[1]), Number(us[2])) || realDate(Number(us[2]), Number(us[1])))
}
const realDate = (month: number, day: number): boolean => month >= 1 && month <= 12 && day >= 1 && day <= 31
/** A US phone number ("415.555.1234", "+1 415 555 1234", "(415) 555-1234"). */
const PHONE_NUMBER = /(?:\+1[\s.-]?|\b1[.-])?(?:\(\d{3}\)\s?|\b\d{3}[\s.-])\d{3}[\s.-]\d{4}\b/g
/** A card's last digits after a network's name ("VISA 1234", "DEBIT MASTERCARD 1234", "AMEX *12345"); the name stays. */
const NETWORK_NUMBER = /\b(?:(VISA|MASTERCARD|DEBIT\s*CARD)\s?[#*]?\s?|(MC|AMEX|DISCOVER|CC)\s?[#*]\s?)\d{4,5}\b/gi
/** A card or account number in groups of four ("4532 0000 1111 2222"). */
const GROUPED_NUMBER = /\b\d{4}(?: \d{4}){2,3}\b/g

/**
 * A description as sent to the API: the merchant's words, without the holder's name or
 * account, card or phone numbers. BofA's bare ID field goes only when its value is a number
 * (isNumberLike): BofA puts the payee in it ("PAYPAL DES:INST XFER ID:UBER ...", "ID:7ELEVEN"),
 * and that word is what categorizes the row. A year range or a date stays ("2024-25").
 */
export function apiDescription(description: string): string {
  const scrubbed = description
    // First: no pattern below then backtracks over a run of spaces, and a field split across lines
    // ("INDN:JANE\nDOE") reads as one.
    .replace(/\s+/g, ' ')
    .replace(HOLDER_NAME, '')
    .replace(ID_FIELD, '')
    .replace(BARE_ID, (field, value: string) => (isNumberLike(value) ? '' : field))
    .replace(MASKED_CARD, '')
    .replace(MASKED_NUMBER, '$1')
    .replace(ACCOUNT_NUMBER, '$1')
    .replace(GROUPED_NUMBER, '')
    .replace(PHONE_NUMBER, '')
    .replace(NETWORK_NUMBER, (_match, network?: string, short?: string) => network ?? short ?? '')
    .replace(LONG_NUMBER, (run) => (isDateLike(run) ? run : ''))
    .replace(/\s+/g, ' ')
    .trim()
  // A line that was nothing but a holder field or a number still says so, not a blank.
  return scrubbed === '' ? 'NO DESCRIPTION' : scrubbed
}

