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
/** BofA's bare "ID:" field, one token: an account number, or the payee ("ID:UBER"). */
const BARE_ID = /\bID\s*:\s*(\S*)/gi
/**
 * A masked account number anywhere, four or more digits after the mask ("XXXX1234", "XXXX-1234",
 * "x1234", "...1234", "*****5678", "XXXX 1234"). Not a number after a lone "*" or a short mask-like
 * word and a space: a card processor's ("SQ *1849 COFFEE") or a merchant's ("XX 2024 GALA",
 * "PIER 1 IMPORTS X12"). After an account word, ACCOUNT_NUMBER takes a lone "*" ("ACCT *123456").
 */
const MASKED_NUMBER = /(^|[^A-Za-z0-9])(?:[X*.]{2,}-?\d{4,}|X{3,}\s\d{4,}|X-?\d{4,})/gi
/** An account number after an account word ("ACCT 0012345678", "ACCOUNT 123 456 7890", "ENDING IN 1234"); the word stays. */
const ACCOUNT_NUMBER = /\b(ACCT|ACCOUNT|A\/C|CHK|CHECKING|SAV|SAVINGS|ENDING(?:\s+IN)?)(\s*(?:#|NO\.?|NBR|NUM(?:BER)?)?\s*:?\s*\*?)(?:\d{2,4}(?:\s\d{3,4})+|\d[\d-]{2,}\d)\b/gi
/**
 * Any run of seven or more digits, hyphens allowed ("ID NBR: 99887766", "1234-5678-9012"): an
 * account, reference or phone number, which says nothing about the merchant. Shorter runs stay
 * (store numbers, "7-ELEVEN 32145", a "DESC DATE:240102").
 */
const LONG_NUMBER = /\b\d[\d-]{5,}\d\b/g
/** A card or account number in groups of four ("4532 0000 1111 2222"). */
const GROUPED_NUMBER = /\b\d{4}(?: \d{4}){2,3}\b/g

/**
 * A description as sent to the API: the merchant's words, without the holder's name or
 * account numbers. BofA's bare ID field goes only when its value has a digit: BofA puts the
 * payee in it ("PAYPAL DES:INST XFER ID:UBER ..."), and that word is what categorizes the row.
 */
export function apiDescription(description: string): string {
  const scrubbed = description
    .replace(HOLDER_NAME, '')
    .replace(ID_FIELD, '')
    .replace(BARE_ID, (field, value: string) => (/\d/.test(value) ? '' : field))
    .replace(MASKED_NUMBER, '$1')
    .replace(ACCOUNT_NUMBER, '$1')
    .replace(GROUPED_NUMBER, '')
    .replace(LONG_NUMBER, '')
    .replace(/\s+/g, ' ')
    .trim()
  // A line that was nothing but a holder field or a number still says so, not a blank.
  return scrubbed === '' ? 'NO DESCRIPTION' : scrubbed
}
