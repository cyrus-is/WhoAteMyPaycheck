import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { placeCompactLabel } from './sankeyLabels'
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
function place(d: LabelNode, columns: number[], alone?: number): SVGTextElement {
  const group = document.createElementNS(SVG, 'g')
  const text = document.createElementNS(SVG, 'text')
  group.appendChild(text)
  placeCompactLabel(text, d, columns, alone)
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

  it("runs a label past the ends of a node alone in its column, inside the chart", () => {
    // 'Shopping $5' is 66px long: past the 20px node, and kept 33px from the chart's top
    const opened = place({ label: 'Shopping', value: 5, x0: 100, x1: 116, y0: 0, y1: 20 }, columns, 300)
    expect(opened.textContent).toBe('Shopping $5')
    expect(opened.getAttribute('transform')).toBe('rotate(-90 108 33)')
    const middle = place({ label: 'Shopping', value: 5, x0: 100, x1: 116, y0: 140, y1: 160 }, columns, 300)
    expect(middle.getAttribute('transform')).toBe('rotate(-90 108 150)')
    const bottom = place({ label: 'Shopping', value: 5, x0: 100, x1: 116, y0: 290, y1: 300 }, columns, 300)
    expect(bottom.getAttribute('transform')).toBe('rotate(-90 108 267)')
  })

  it("runs the first column's label up its node in a chart of two columns, leaving the gap to the last's", () => {
    const first = place({ label: 'Spending', value: 5, x0: 0, x1: 16, y0: 0, y1: 200 }, [0, 284])
    expect(first.getAttribute('transform')).toBe('rotate(-90 8 100)')
    const last = place({ label: 'Rent', value: 900, x0: 284, x1: 300, y0: 10, y1: 30 }, [0, 284])
    expect(last.getAttribute('text-anchor')).toBe('end')
  })
})
