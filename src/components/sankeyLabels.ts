import { select } from 'd3-selection'
import { formatMoney } from '../lib/money'

/** What a chart label needs of its node, once d3-sankey has laid it out */
export interface LabelNode {
  label: string
  value?: number
  x0?: number
  x1?: number
  y0?: number
  y1?: number
}

function dollars(value: number): string {
  return formatMoney(value, { cents: false })
}

export function labelText(d: LabelNode): string {
  return `${d.label} ${dollars(d.value ?? 0)}`
}

/**
 * Places a node's label in the compact chart. The first column's labels sit to the right of their
 * nodes and the last column's to the left, each shortened to the room before the next column. A
 * middle column's label runs up its node, so it doesn't cross the labels beside it, and is left
 * out when the node is too short for it. So does the first column's in a chart of two columns,
 * where its labels and the last column's would share one gap. A label run up its node lets a tap
 * through to the node. A shortened label keeps its amount, and its full text as its title.
 */
export function placeCompactLabel(el: SVGTextElement, d: LabelNode, columns: number[]): void {
  const [x0, x1, y0, y1] = [d.x0 ?? 0, d.x1 ?? 0, d.y0 ?? 0, d.y1 ?? 0]
  const column = columns.indexOf(x0)
  const last = columns.length - 1
  const y = (y0 + y1) / 2
  const text = withHalo(el)
  let room: number
  if (column === 0 && last >= 2) {
    text.attr('x', x1 + 6).attr('y', y).attr('text-anchor', 'start')
    room = (columns[1] ?? x1 + 200) - (x1 + 6) - 4
  } else if (column === last && last >= 1) {
    text.attr('x', x0 - 6).attr('y', y).attr('text-anchor', 'end')
    room = x0 - 6 - (columns[column - 1] + (x1 - x0)) - 4
  } else {
    // Drawn over its node, so a tap on it is the node's, to open it or list its rows
    const x = (x0 + x1) / 2
    text.attr('x', x).attr('y', y).attr('text-anchor', 'middle').attr('transform', `rotate(-90 ${x} ${y})`)
      .attr('pointer-events', 'none')
    room = y1 - y0 - 8
  }
  fitOrRemove(el, d, room)
}

/**
 * Places a node's label at its side, level with its middle: before it, ending 6px from it, or after
 * it, starting 6px from it. Shortened to `room` as in the compact chart, and left out where even a
 * shortened name doesn't fit. It has a dark edge, so it reads where it lies over a flow.
 */
export function placeSideLabel(el: SVGTextElement, d: LabelNode, before: boolean, room: number): void {
  withHalo(el)
    .attr('x', before ? (d.x0 ?? 0) - 6 : (d.x1 ?? 0) + 6)
    .attr('y', ((d.y0 ?? 0) + (d.y1 ?? 0)) / 2)
    .attr('text-anchor', before ? 'end' : 'start')
  fitOrRemove(el, d, room)
}

/** How long a label is drawn, or 0 where text isn't laid out, as in jsdom */
export function textLength(el: SVGTextElement | null): number {
  return typeof el?.getComputedTextLength === 'function' ? el.getComputedTextLength() : 0
}

/** A dark edge drawn under the label's letters */
function withHalo(el: SVGTextElement) {
  return select(el)
    .attr('paint-order', 'stroke')
    .attr('stroke', 'rgba(0, 0, 0, 0.6)')
    .attr('stroke-width', 3)
    .attr('stroke-linejoin', 'round')
}

/** Sets a label's text, shortened to fit `room` with its full text as its title, or removes it */
function fitOrRemove(el: SVGTextElement, d: LabelNode, room: number): void {
  const full = labelText(d)
  if (!fitLabel(el, d.label, dollars(d.value ?? 0), room)) {
    el.remove()
    return
  }
  if (el.textContent !== full) select(el).append('title').text(full)
}

/**
 * Sets a label to its name and amount, shortening the name to fit the room. Where even three
 * letters and the amount don't fit, the name alone, shortened; false when that doesn't fit either.
 */
function fitLabel(el: SVGTextElement, name: string, amount: string, room: number): boolean {
  for (const after of [` ${amount}`, '']) {
    el.textContent = `${name}${after}`
    if (textLength(el) <= room) return true
    for (let keep = name.length - 1; keep >= 3; keep--) {
      el.textContent = `${name.slice(0, keep).trimEnd()}…${after}`
      if (textLength(el) <= room) return true
    }
  }
  return false
}
