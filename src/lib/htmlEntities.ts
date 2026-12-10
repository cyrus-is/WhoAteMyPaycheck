const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }

const ENTITY = /&(?:#(\d{1,7})|#x([0-9a-f]{1,6})|(amp|lt|gt|quot|apos));/gi

/** A code point that is a printable character: not a control character, a surrogate or out of range */
function printable(code: number): boolean {
  return code >= 0x20 && !(code >= 0x7f && code <= 0x9f) && !(code >= 0xd800 && code <= 0xdfff) && code <= 0x10ffff
}

/**
 * Text with the HTML entities some banks write into their exports turned back into the characters
 * they stand for: &amp; &lt; &gt; &quot; &apos; and numeric ones (&#39; &#x27;), in any letter
 * case (&AMP;). One pass, by string replacement: nothing is read as HTML. Anything else is left as
 * written, a bare & included, and so is a numeric entity that doesn't name a printable character.
 */
export function decodeEntities(text: string): string {
  if (!text.includes('&')) return text
  return text.replace(ENTITY, (entity: string, decimal?: string, hex?: string, name?: string) => {
    if (name !== undefined) return NAMED[name.toLowerCase()]
    const code = decimal !== undefined ? parseInt(decimal, 10) : parseInt(hex ?? '', 16)
    return printable(code) ? String.fromCodePoint(code) : entity
  })
}
