import { useEffect, useRef, useState } from 'react'
import { select } from 'd3-selection'
import type { BaseType } from 'd3-selection'
import { sankey, sankeyLinkHorizontal, sankeyLeft, sankeyJustify } from 'd3-sankey'
import type { SankeyNodeMinimal, SankeyLinkMinimal } from 'd3-sankey'
import { hasParts, isPart, sankeyLayoutHeight } from '../lib/sankey'
import { spreadColumns, spreadSideColumns } from '../lib/sankeyColumns'
import { decodeEntities } from '../lib/htmlEntities'
import { labelText, placeCompactLabel, placeSideLabel, textLength } from './sankeyLabels'
import { flowAction, nodeAction } from '../lib/sankeyClicks'
import { drawBudgetOverlay } from './sankeyBudget'
import { COMPACT_BELOW, useElementWidth } from '../hooks/useElementWidth'
import type { ChartPick, NodeKind, SankeyData, VendorTotal } from '../lib/sankey'
import { isOverBudget } from '../lib/budget'
import { taxAreaName } from '../lib/lenses/taxAreas'
import { formatMoney } from '../lib/money'

/** The Tax deductions view's name for spending with no tax benefit: its node is drawn muted */
const NON_DEDUCTIBLE = taxAreaName('non-deductible')
const NON_DEDUCTIBLE_NODE = `cat:${NON_DEDUCTIBLE}`

interface SankeyChartProps {
  data: SankeyData
  /** Called with the flow or node clicked, to list its transactions */
  onSelect?: (pick: ChartPick) => void
  /**
   * Called with the category or group clicked that opens, or whose flow in is clicked, to open it
   * into its parts or close it. Without it, each lists its rows
   */
  onToggle?: (nodeId: string) => void
  /** Called when Not sorted yet, or the flow into it, is clicked, to sort what's in it rather than list it */
  onSort?: () => void
  /**
   * Optional budget overlay: maps category name (e.g. "Groceries") to monthly budgeted amount.
   * When set, draws dashed ghost rects at the budgeted height on expense category nodes,
   * and applies a red tint to over-budget nodes.
   */
  budgetOverlay?: Record<string, number>
}

// d3-sankey node/link types
interface D3Node extends SankeyNodeMinimal<D3Node, D3Link> {
  id: string
  label: string
  color: string
  value: number
  kind?: NodeKind
  topVendors?: VendorTotal[]
  transactionIds?: string[]
  opens?: boolean
}

interface TooltipState {
  x: number
  y: number
  label: string
  total: number
  vendors: VendorTotal[]
}

interface D3Link extends SankeyLinkMinimal<D3Node, D3Link> {
  value: number
  transactionIds?: string[]
}

const WIDTH = 900
/**
 * With parts there are four columns, so the chart is drawn wider; narrower than this, it is laid out
 * at the width there is, so its labels aren't shrunk
 */
const OPEN_WIDTH = 1200
/** The least height: the chart grows taller when a column holds more nodes than fit */
const HEIGHT = 500
const MARGIN = { top: 10, right: 160, bottom: 10, left: 160 }
const NODE_PADDING = 12
/** With parts, nodes are far enough apart that the labels beside them never overlap */
const PARTS_NODE_PADDING = 14

/** Not sorted yet's label is muted, as its outline is */
const UNSORTED_LABEL_COLOR = '#cbd5e0'
/** The middle node and Left over are named in bold, Not sorted yet in italics */
const labelWeight = (d: { kind?: NodeKind }) => (d.kind === 'hub' || d.kind === 'leftover' ? 600 : null)
const labelStyle = (d: { kind?: NodeKind }) => (d.kind === 'unsorted' ? 'italic' : null)

/**
 * Narrower than COMPACT_BELOW, as on a phone, the chart is laid out at its real width rather than
 * shrunk to fit, so its labels stay a size you can read. Its labels then sit inside it, so it has
 * almost no margin, and its nodes are further apart so the labels beside them don't overlap. A chart
 * with parts has the same margin, as its columns are moved to make room for its labels
 */
const COMPACT_MARGIN = { top: 10, right: 2, bottom: 10, left: 2 }
const COMPACT_NODE_PADDING = 20

export function SankeyChart({ data, onSelect, onToggle, onSort, budgetOverlay }: SankeyChartProps) {
  const svgRef = useRef<SVGSVGElement>(null)
  const [wrap, setWrap] = useState<HTMLDivElement | null>(null)
  const tooltipRef = useRef<HTMLDivElement>(null)
  const [tooltip, setTooltip] = useState<TooltipState | null>(null)
  const available = useElementWidth(wrap)
  const measured = available !== null && available > 0
  const compact = measured && available < COMPACT_BELOW
  const parted = hasParts(data)
  const drawWidth = compact ? available : parted ? Math.min(OPEN_WIDTH, measured ? available : OPEN_WIDTH) : WIDTH
  const margin = compact || parted ? COMPACT_MARGIN : MARGIN
  const nodePadding = compact ? COMPACT_NODE_PADDING : parted ? PARTS_NODE_PADDING : NODE_PADDING
  // On a phone every node no flow leaves, such as Left over, goes in the last column, where there's
  // room for its label beside it; a middle column has only enough to run a label up its node
  const innerHeight = sankeyLayoutHeight(data, HEIGHT - margin.top - margin.bottom, nodePadding, compact)
  const svgHeight = innerHeight + margin.top + margin.bottom

  // After tooltip renders, clamp to viewport edges so it never clips off-screen
  useEffect(() => {
    if (!tooltip || !tooltipRef.current) return
    const tipRect = tooltipRef.current.getBoundingClientRect()
    const vw = window.innerWidth
    const vh = window.innerHeight
    const MARGIN_PX = 8
    let { x, y } = tooltip
    if (x + tipRect.width > vw - MARGIN_PX) x = vw - tipRect.width - MARGIN_PX
    if (y + tipRect.height > vh - MARGIN_PX) y = vh - tipRect.height - MARGIN_PX
    if (x < MARGIN_PX) x = MARGIN_PX
    if (x !== tooltip.x || y !== tooltip.y) {
      setTooltip((prev) => prev && { ...prev, x, y })
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps -- intentionally keyed on specific fields to avoid infinite loop (setTooltip inside effect)
  }, [tooltip?.label, tooltip?.x, tooltip?.y])

  useEffect(() => {
    if (!svgRef.current || data.nodes.length === 0) return

    const svg = select(svgRef.current)
    // The node or flow the keyboard is on, found again once the chart is drawn anew, as it is when a
    // category opens or closes
    const active = document.activeElement
    const focused = active && svgRef.current.contains(active) ? active.getAttribute('data-key') : null
    svg.selectAll('*').remove()

    const innerWidth = drawWidth - margin.left - margin.right
    const handlers = { onSelect, onToggle, onSort }

    const sankeyNodes: D3Node[] = data.nodes.map((n) => ({
      id: n.id,
      // An income source is named from the bank's description, which may hold HTML entities
      label: decodeEntities(n.label),
      color: n.color,
      value: n.value,
      kind: n.kind,
      topVendors: n.topVendors,
      transactionIds: n.transactionIds,
      opens: n.opens,
    }))

    // Links reference nodes by string ID (nodeId accessor below must match)
    const sankeyLinks: D3Link[] = data.links.map((l) => ({
      source: l.source as unknown as D3Node,
      target: l.target as unknown as D3Node,
      value: l.value,
      transactionIds: l.transactionIds,
    }))

    const sankeyLayout = sankey<D3Node, D3Link>()
      .nodeId((d) => d.id)
      .nodeAlign(compact ? sankeyJustify : sankeyLeft)
      // In the order given: categories biggest first, then Not sorted yet, then Left over
      .nodeSort(null)
      .nodeWidth(16)
      .nodePadding(nodePadding)
      .extent([
        [0, 0],
        [innerWidth, innerHeight],
      ])

    const { nodes, links } = sankeyLayout({
      nodes: sankeyNodes,
      links: sankeyLinks,
    })
    const opened = nodes.find((d) => d.id === data.opened)
    // On a phone, a chart of three columns or more has its labels inside it (placeCompactLabel). A
    // chart of two columns there, as the phone's page of parts, and one with parts on a wider screen
    // have theirs beside their nodes, out of the flows' way where they can be (placeSideLabel)
    const columnCount = new Set(nodes.map((d) => d.x0)).size
    const layout = compact && columnCount >= 3 ? 'inside' : compact || parted ? 'side' : 'wide'
    const fontSize = compact ? '12px' : '11px'
    let rooms: number[] = []
    if (layout !== 'wide') {
      // Measured as they'll be drawn, then gone before anything else is
      const probe = svg.append('text').attr('font-size', fontSize)
      const measure = (d: D3Node) => {
        probe.text(labelText(d)).attr('font-weight', labelWeight(d)).attr('font-style', labelStyle(d))
        return textLength(probe.node())
      }
      if (layout === 'inside') spreadColumns(nodes, innerWidth, measure)
      else rooms = spreadSideColumns(nodes, innerWidth, measure)
      probe.remove()
      // An opened category is alone in its column here, a narrow gap after the middle node: laid
      // level with the flow into it, that flow runs straight, and its parts' flows bend across the
      // wide gap after it instead. A wide flow bent across a narrow gap spills past its ends
      const into = opened?.targetLinks ?? []
      if (layout === 'inside' && opened && into.length === 1) {
        const shift = (into[0].y0 ?? 0) - (into[0].y1 ?? 0)
        opened.y0 = (opened.y0 ?? 0) + shift
        opened.y1 = (opened.y1 ?? 0) + shift
        sankeyLayout.update({ nodes, links })
      }
    }

    const g = svg
      .append('g')
      .attr('transform', `translate(${margin.left},${margin.top})`)

    // Links
    g.append('g')
      .attr('fill', 'none')
      .selectAll('path')
      .data(links)
      .join('path')
      .attr('d', sankeyLinkHorizontal())
      // A flow takes its source's color, but the flow into Not sorted yet takes that node's own
      .attr('stroke', (d) => {
        const target = d.target as D3Node
        return target.kind === 'unsorted' ? target.color : (d.source as D3Node).color
      })
      .attr('stroke-width', (d) => Math.max(1, d.width ?? 1))
      .attr('stroke-opacity', 0.3)
      .on('mouseover', function () {
        select(this).attr('stroke-opacity', 0.6)
      })
      .on('mouseout', function () {
        select(this).attr('stroke-opacity', 0.3)
      })
      .each(function (d) {
        // Mouse only: each flow does what the node it ends or starts at does, which the keyboard reaches
        const act = flowAction(d.source as D3Node, d.target as D3Node, d.transactionIds, handlers, data.opened)
        if (act) makeButton(this, act)
      })
      .append('title')
      .text((d) => {
        const src = d.source as D3Node
        const tgt = d.target as D3Node
        return `${src.label} → ${tgt.label}\n${formatMoney(d.value, { cents: true })}`
      })

    // Drawn before the nodes, so it's behind them
    if (budgetOverlay) drawBudgetOverlay(g, nodes, budgetOverlay)

    // Node rectangles
    const nodeGroup = g
      .append('g')
      .selectAll('g')
      .data(nodes)
      .join('g')

    nodeGroup
      .append('rect')
      .attr('x', (d) => d.x0 ?? 0)
      .attr('y', (d) => d.y0 ?? 0)
      .attr('width', (d) => (d.x1 ?? 0) - (d.x0 ?? 0))
      .attr('height', (d) => Math.max(1, (d.y1 ?? 0) - (d.y0 ?? 0)))
      .attr('fill', (d) => {
        if (d.id === NON_DEDUCTIBLE_NODE) return '#4a5568'
        // Not sorted yet is drawn as an outline: it's where spending goes until it has a category
        if (d.kind === 'unsorted') return 'none'
        // Red tint if over budget
        if (budgetOverlay && d.id.startsWith('cat:')) {
          const category = d.id.slice(4)
          const budgeted = budgetOverlay[category]
          if (budgeted !== undefined && isOverBudget(d.value ?? 0, budgeted)) return '#c53030'
        }
        return d.color
      })
      .attr('opacity', (d) => d.id === NON_DEDUCTIBLE_NODE ? 0.5 : 1)
      .attr('rx', 2)
      .each(function (d) {
        if (d.kind !== 'unsorted') return
        // Its inside still takes the pointer, though it isn't filled
        select(this)
          .attr('stroke', '#a0aec0')
          .attr('stroke-width', 1.5)
          .attr('stroke-dasharray', '3,2')
          .attr('pointer-events', 'all')
      })
      .style('cursor', (d) => (d.topVendors && d.topVendors.length > 0 ? 'pointer' : 'default'))
      .on('mousemove', function (event: MouseEvent, d: D3Node) {
        if (!d.topVendors || d.topVendors.length === 0) return
        setTooltip({
          x: event.clientX + 14,
          y: event.clientY - 8,
          label: d.label,
          total: d.value ?? 0,
          vendors: d.topVendors,
        })
      })
      .on('mouseleave', () => setTooltip(null))
      .each(function (d) {
        const within = isPart(d.id) ? (d.targetLinks?.[0]?.source as D3Node | undefined)?.label : undefined
        const action = nodeAction(d, handlers, d === opened, within)
        if (!action) return
        // The chart is drawn anew under the pointer as a category opens, so the node it was over
        // never hears it leave: its tooltip goes with the click
        makeButton(this, () => { setTooltip(null); action.act() }, { name: action.name, key: `node:${d.id}` })
        if (action.expanded !== undefined) select(this).attr('aria-expanded', String(action.expanded))
      })

    // Node labels
    const labels = nodeGroup
      .append('text')
      .attr('dy', '0.35em')
      // Left over is named in its node's color
      .attr('fill', (d) => (d.kind === 'leftover' ? d.color : d.kind === 'unsorted' ? UNSORTED_LABEL_COLOR : '#e2e8f0'))
      .attr('font-weight', labelWeight)
      .attr('font-style', labelStyle)
    const columns = [...new Set(nodes.map((d) => d.x0 ?? 0))].sort((a, b) => a - b)
    if (layout === 'inside') {
      labels.attr('font-size', fontSize).each(function (d) {
        placeCompactLabel(this, d, columns)
      })
    } else if (layout === 'side') {
      // The first column's labels before it, every other's after it, so a category's and its parts' don't share a gap
      labels.attr('font-size', fontSize).each(function (d) {
        const column = columns.indexOf(d.x0 ?? 0)
        placeSideLabel(this, d, column === 0, rooms[column])
      })
    } else {
      // A label sits after its node, but the last column's sits before it
      const after = (d: D3Node) => (d.x0 ?? 0) < innerWidth / 2
      labels
        .attr('x', (d) => (after(d) ? (d.x1 ?? 0) + 6 : (d.x0 ?? 0) - 6))
        .attr('y', (d) => ((d.y1 ?? 0) + (d.y0 ?? 0)) / 2)
        .attr('text-anchor', (d) => (after(d) ? 'start' : 'end'))
        .attr('font-size', '11px')
        .text(labelText)
    }

    if (focused !== null) {
      const again = [...svgRef.current.querySelectorAll<SVGElement>('[data-key]')].find((el) => el.getAttribute('data-key') === focused)
      again?.focus({ preventScroll: true })
    }
  }, [data, drawWidth, compact, parted, innerHeight, budgetOverlay, onSelect, onToggle, onSort, margin, nodePadding])

  if (data.nodes.length === 0) return null

  return (
    <div className="sankey-wrap">
      <div className="sankey-svg-wrap" ref={setWrap}>
        <svg
          ref={svgRef}
          viewBox={`0 0 ${drawWidth} ${svgHeight}`}
          width="100%"
          // Height follows the width, so a screen a little narrower than the chart shrinks it and
          // leaves no blank band; it is never drawn larger than its size. On a phone it is drawn
          // at the screen's width, so it isn't shrunk at all.
          style={{ display: 'block', height: 'auto', maxWidth: drawWidth, margin: '0 auto' }}
        />
        {tooltip && (
          <div
            ref={tooltipRef}
            className="sankey-tooltip"
            style={{ left: tooltip.x, top: tooltip.y }}
          >
            <div className="sankey-tooltip__header">
              <span className="sankey-tooltip__label">{tooltip.label}</span>
              <span className="sankey-tooltip__total">
                {formatMoney(tooltip.total, { cents: false })}
              </span>
            </div>
            <ol className="sankey-tooltip__vendors">
              {tooltip.vendors.map((v) => (
                <li key={v.name} className="sankey-tooltip__vendor-row">
                  <span className="sankey-tooltip__vendor-name">{v.name}</span>
                  <span className="sankey-tooltip__vendor-amount">
                    {formatMoney(v.amount, { cents: false })}
                  </span>
                </li>
              ))}
            </ol>
          </div>
        )}
      </div>
      {onSelect && <p className="date-filter__label sankey-hint">{hint(onToggle !== undefined, parted)}</p>}
    </div>
  )
}

/** What a click on the chart does, said under it */
function hint(opens: boolean, parted: boolean): string {
  if (opens) return "Click a flow or a category to list its transactions. A category also opens to show what's in it."
  return parted ? 'Click a flow, a category or one of its parts to list its transactions.' : 'Click a flow or a category to list its transactions.'
}

/**
 * Lets a flow or node be clicked. Given a name, it is also a button the keyboard reaches, and its
 * key finds it again when the chart is drawn anew.
 */
function makeButton(el: BaseType, act: () => void, button?: { name: string; key: string }): void {
  const target = select(el).style('cursor', 'pointer').on('click', act)
  if (button === undefined) return
  target
    .attr('tabindex', 0)
    .attr('role', 'button')
    .attr('aria-label', button.name)
    .attr('data-key', button.key)
    .on('keydown', (event: KeyboardEvent) => {
      if (event.key !== 'Enter' && event.key !== ' ') return
      event.preventDefault()
      act()
    })
}
