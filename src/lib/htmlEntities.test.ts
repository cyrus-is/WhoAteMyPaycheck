import { describe, it, expect } from 'vitest'
import { decodeEntities } from './htmlEntities'

describe('decodeEntities', () => {
  it('decodes the named entities banks write, in any letter case', () => {
    expect(decodeEntities('QWZX TOOLS &AMP; GARDEN')).toBe('QWZX TOOLS & GARDEN')
    expect(decodeEntities('QWZX TOOLS &amp; GARDEN')).toBe('QWZX TOOLS & GARDEN')
    expect(decodeEntities('&Amp; &LT;1&gt; &QUOT;X&quot; &APOS;Y&apos;')).toBe('& <1> "X" \'Y\'')
  })

  it('decodes numeric entities, decimal or hex', () => {
    expect(decodeEntities('PLRV&#39;S DELI')).toBe("PLRV'S DELI")
    expect(decodeEntities('PLRV&#x27;S &#X27;DELI&#038;')).toBe("PLRV'S 'DELI&")
    expect(decodeEntities('CAF&#233; &#x1F600;')).toBe('CAFé \u{1F600}')
  })

  it('leaves text that only contains an ampersand as it is', () => {
    expect(decodeEntities('AT&T WIRELESS')).toBe('AT&T WIRELESS')
    expect(decodeEntities('QWZX & SONS')).toBe('QWZX & SONS')
    expect(decodeEntities('R&D; &AMP &ampx; &nbsp; &copy;')).toBe('R&D; &AMP &ampx; &nbsp; &copy;')
    expect(decodeEntities('NO ENTITIES HERE')).toBe('NO ENTITIES HERE')
  })

  it('decodes once, as HTML would, and never reads the text as HTML', () => {
    expect(decodeEntities('QWZX &amp;amp; CO')).toBe('QWZX &amp; CO')
    expect(decodeEntities('&lt;img src=x onerror=alert(1)&gt;')).toBe('<img src=x onerror=alert(1)>')
  })

  it("leaves a numeric entity that doesn't name a printable character", () => {
    expect(decodeEntities('A&#0;B &#10; &#x7F; &#xD800; &#1114112;')).toBe('A&#0;B &#10; &#x7F; &#xD800; &#1114112;')
  })
})
