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
 * where its labels and the last column's would share one gap. A node alone in its column, as an
 * opened category is, has no label beside it to cross: given the chart's height, its label may run
 * past the node's ends, kept inside the chart. A label run up its node lets a tap through to the
 * node. A shortened label keeps its amount, and its full text as its title.
 *
 * @param alone the chart's height, when the node is alone in its column
 */
export function placeCompactLabel(el: SVGTextElement, d: LabelNode, columns: number[], alone?: number): void {
  const [x0, x1, y0, y1] = [d.x0 ?? 0, d.x1 ?? 0, d.y0 ?? 0, d.y1 ?? 0]
  const column = columns.indexOf(x0)
  const last = columns.length - 1
  const y = (y0 + y1) / 2
  const text = select(el)
    .attr('paint-order', 'stroke')
    .attr('stroke', 'rgba(0, 0, 0, 0.6)')
    .attr('stroke-width', 3)
    .attr('stroke-linejoin', 'round')
  let room: number
  let up = false
  if (column === 0 && last >= 2) {
    text.attr('x', x1 + 6).attr('y', y).attr('text-anchor', 'start')
    room = (columns[1] ?? x1 + 200) - (x1 + 6) - 4
  } else if (column === last && last >= 1) {
    text.attr('x', x0 - 6).attr('y', y).attr('text-anchor', 'end')
    room = x0 - 6 - (columns[column - 1] + (x1 - x0)) - 4
  } else {
    // Drawn over its node, so a tap on it is the node's, to open it or list its rows
    text.attr('text-anchor', 'middle').attr('pointer-events', 'none')
    room = alone ?? y1 - y0 - 8
    up = true
  }
  const full = labelText(d)
  if (!fitLabel(el, d.label, dollars(d.value ?? 0), room)) {
    el.remove()
    return
  }
  if (up) {
    // Centred on its node; one that may run past its node's ends stays inside the chart
    const half = el.getComputedTextLength() / 2
    const at = alone === undefined ? y : Math.min(Math.max(y, half), alone - half)
    const x = (x0 + x1) / 2
    text.attr('x', x).attr('y', at).attr('transform', `rotate(-90 ${x} ${at})`)
  }
  if (el.textContent !== full) text.append('title').text(full)
}

/**
 * Sets a label to its name and amount, shortening the name to fit the room. Where even three
 * letters and the amount don't fit, the name alone, shortened; false when that doesn't fit either.
 */
function fitLabel(el: SVGTextElement, name: string, amount: string, room: number): boolean {
  for (const after of [` ${amount}`, '']) {
    el.textContent = `${name}${after}`
    if (el.getComputedTextLength() <= room) return true
    for (let keep = name.length - 1; keep >= 3; keep--) {
      el.textContent = `${name.slice(0, keep).trimEnd()}…${after}`
      if (el.getComputedTextLength() <= room) return true
    }
  }
  return false
}
