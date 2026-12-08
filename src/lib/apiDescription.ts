/**
 * The account holder's name in a bank-added field, as in BofA's ACH lines ("... INDN:ALEX DOE
 * CO ID:9000313004 PPD"): it runs to the next field, an ACH entry code, or the end.
 */
const HOLDER_NAME = /\bINDN\s*:.*?(?=\s+(?:INDN|CO\s*ID|ID|DES)\s*:|\s+(?:PPD|CCD|WEB|TEL|ARC|BOC|POP)\b|$)/gi
/** An ID field's value: one token ("ID:XXXXX1234", "CO ID:PAYPALSI77"). */
const ID_FIELD = /\b(?:CO\s*)?ID\s*:\s*(\S*)/gi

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
