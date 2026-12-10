import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { placeCompactLabel, placeSideLabel, textLength } from './sankeyLabels'
import type { LabelNode } from './sankeyLabels'

const SVG = 'http://www.w3.org/2000/svg'

// jsdom lays out no text: say each character is 6px wide
const original = Object.getOwnPropertyDescriptor(SVGElement.prototype, 'getComputedTextLength')
beforeEach(() => {
  Object.defineProperty(SVGElement.prototype, 'getComputedTextLength', {
    configurable: true,
    value(this: SVGTextElement) {
      return (this.firstChild?.textContent ?? '').length * 6
    },
  })
})
afterEach(() => {
  if (original) Object.defineProperty(SVGElement.prototype, 'getComputedTextLength', original)
  else delete (SVGElement.prototype as { getComputedTextLength?: unknown }).getComputedTextLength
})

/** A label placed for a node, in a group so it can be removed */
function place(d: LabelNode, columns: number[]): SVGTextElement {
  const group = document.createElementNS(SVG, 'g')
  const text = document.createElementNS(SVG, 'text')
  group.appendChild(text)
  placeCompactLabel(text, d, columns)
  return text
}

// Three columns 16 wide, at 0, 100 and 284
const columns = [0, 100, 284]

describe('placeCompactLabel', () => {
  it("puts the first column's label to the right of its node, and the last column's to the left", () => {
    const first = place({ label: 'Salary', value: 100, x0: 0, x1: 16, y0: 0, y1: 40 }, columns)
    expect([first.getAttribute('x'), first.getAttribute('y'), first.getAttribute('text-anchor')]).toEqual(['22', '20', 'start'])
    expect(first.textContent).toBe('Salary $100')
    const last = place({ label: 'Rent', value: 900, x0: 284, x1: 300, y0: 10, y1: 30 }, columns)
    expect([last.getAttribute('x'), last.getAttribute('text-anchor')]).toEqual(['278', 'end'])
    expect(last.textContent).toBe('Rent $900')
  })

  it('shortens a name that would reach the next column, keeping its amount, with the full text as its title', () => {
    // Room after the first column: 100 - 22 - 4 = 74px, 12 characters
    const label = place({ label: 'Consulting income', value: 50, x0: 0, x1: 16, y0: 0, y1: 40 }, columns)
    expect(label.firstChild?.textContent).toBe('Consult… $50')
    expect(label.querySelector('title')?.textContent).toBe('Consulting income $50')
  })

  it('shows the name alone where three letters and the amount would not fit', () => {
    const label = place({ label: 'Consulting', value: 123456, x0: 0, x1: 16, y0: 0, y1: 40 }, columns)
    expect(label.firstChild?.textContent).toBe('Consulting')
  })

  it("runs a middle column's label up its node, lets a tap through to it, and leaves it out when the node is too short", () => {
    const tall = place({ label: 'Spending', value: 5, x0: 100, x1: 116, y0: 0, y1: 200 }, columns)
    expect(tall.getAttribute('transform')).toBe('rotate(-90 108 100)')
    expect(tall.textContent).toBe('Spending $5')
    // It's over its node: a tap on it goes to the node
    expect(tall.getAttribute('pointer-events')).toBe('none')
    const short = place({ label: 'Spending', value: 5, x0: 100, x1: 116, y0: 0, y1: 20 }, columns)
    expect(short.isConnected || short.parentNode !== null).toBe(false)
  })

  it("runs the first column's label up its node in a chart of two columns, leaving the gap to the last's", () => {
    const first = place({ label: 'Spending', value: 5, x0: 0, x1: 16, y0: 0, y1: 200 }, [0, 284])
    expect(first.getAttribute('transform')).toBe('rotate(-90 8 100)')
    const last = place({ label: 'Rent', value: 900, x0: 284, x1: 300, y0: 10, y1: 30 }, [0, 284])
    expect(last.getAttribute('text-anchor')).toBe('end')
  })
})

describe('placeSideLabel', () => {
  /** A label placed at a node's side, in a group so it can be removed */
  function side(d: LabelNode, before: boolean, room: number): SVGTextElement {
    const group = document.createElementNS(SVG, 'g')
    const text = document.createElementNS(SVG, 'text')
    group.appendChild(text)
    placeSideLabel(text, d, before, room)
    return text
  }

  it('puts a label before its node, ending 6px from it, or after it, starting 6px from it, level with its middle', () => {
    const before = side({ label: 'Salary', value: 100, x0: 120, x1: 136, y0: 0, y1: 40 }, true, 200)
    expect([before.getAttribute('x'), before.getAttribute('y'), before.getAttribute('text-anchor')]).toEqual(['114', '20', 'end'])
    expect(before.textContent).toBe('Salary $100')
    const after = side({ label: 'Rent/Mortgage', value: 900, x0: 120, x1: 136, y0: 10, y1: 30 }, false, 200)
    expect([after.getAttribute('x'), after.getAttribute('text-anchor')]).toEqual(['142', 'start'])
    // A dark edge, so it reads over a flow
    expect(after.getAttribute('stroke')).toBeTruthy()
  })

  it('shortens a label to its room, keeping the amount, and leaves it out where nothing fits', () => {
    const short = side({ label: 'Consulting income', value: 50, x0: 0, x1: 16, y0: 0, y1: 40 }, false, 72)
    expect(short.firstChild?.textContent).toBe('Consult… $50')
    expect(short.querySelector('title')?.textContent).toBe('Consulting income $50')
    const none = side({ label: 'Consulting', value: 50, x0: 0, x1: 16, y0: 0, y1: 40 }, false, 10)
    expect(none.parentNode).toBeNull()
  })

  it('measures nothing where text is not laid out', () => {
    expect(textLength(null)).toBe(0)
  })
})
