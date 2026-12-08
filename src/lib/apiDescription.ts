/** Field labels banks put in ACH lines (BofA's "INDN:", Chase's "IND NAME:", "TRN:", "TRACE#:"). */
const FIELD_LABEL = String.raw`(?:INDN|IND\s*NAME|IND\s*ID|ORIG\s*CO\s*NAME|ORIG\s*ID|CO\s*ID|ID|DES|DESC\s*DATE|CO\s*ENTRY\s*DESCR|SEC|TRACE\s*#?|EED|TRN)\s*:`
/**
 * The account holder's name in a bank-added field, as in BofA's ACH lines ("... INDN:ALEX DOE
 * CO ID:9000313004 PPD") and Chase's ("... IND NAME:ALEX DOE TRN: ..."): it runs to the next
 * field, an ACH entry code, or the end.
 */
const HOLDER_NAME = new RegExp(String.raw`\b(?:INDN|IND\s*NAME)\s*:.*?(?=\s+${FIELD_LABEL}|\s+(?:PPD|CCD|WEB|TEL|ARC|BOC|POP)\b|$)`, 'gi')
/** A reference field's value: one token ("ID:XXXXX1234", "CO ID:PAYPALSI77", "TRACE#:0210000200"). */
const ID_FIELD = /\b(?:(?:CO|IND|ORIG)\s*)?(?:ID|TRACE\s*#?|EED|TRN)\s*:\s*(\S*)/gi

/**
 * A description as sent to the API: the merchant's words, without the holder's name or
 * account numbers. An ID field goes only when its value has a digit: BofA puts the payee in
 * one ("PAYPAL DES:INST XFER ID:UBER ..."), and that word is what categorizes the row.
 */
export function apiDescription(description: string): string {
  return description
    .replace(HOLDER_NAME, '')
    .replace(ID_FIELD, (field, value: string) => (/\d/.test(value) ? '' : field))
    .replace(/\s+/g, ' ')
    .trim()
}
