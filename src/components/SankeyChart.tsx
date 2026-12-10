import { useEffect, useRef, useState } from 'react'
import { select } from 'd3-selection'
import type { BaseType } from 'd3-selection'
import { sankey, sankeyLinkHorizontal, sankeyLeft, sankeyJustify } from 'd3-sankey'
import type { SankeyNodeMinimal, SankeyLinkMinimal } from 'd3-sankey'
import { sankeyLayoutHeight } from '../lib/sankey'
import { spreadColumns } from '../lib/sankeyColumns'
import { decodeEntities } from '../lib/htmlEntities'
import { labelText, placeCompactLabel } from './sankeyLabels'
import { useElementWidth } from '../hooks/useElementWidth'
import type { ChartPick, NodeKind, SankeyData, VendorTotal } from '../lib/sankey'
import { isOverBudget } from '../lib/budget'
import { taxAreaName } from '../lib/lenses/taxAreas'
import { formatMoney } from '../lib/money'
import { UNSORTED } from '../lib/classification'

/** The Tax (US) view's name for spending with no tax benefit: its node is drawn muted, and its total shown */
const NON_DEDUCTIBLE = taxAreaName('non-deductible')
const NON_DEDUCTIBLE_NODE = `cat:${NON_DEDUCTIBLE}`
/** The node of everything not sorted yet, which onSort sorts */
const SORTABLE = `cat:${UNSORTED}`

interface SankeyChartProps {
  data: SankeyData
  /** Called with the flow or node clicked, to list its transactions */
  onSelect?: (pick: ChartPick) => void
  /** Called with the category or group clicked that opens, to open it into its parts or close it */
  onToggle?: (nodeId: string) => void
  /** Called when Not sorted yet is clicked, to sort what's in it rather than list it */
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
/** With a category open there are four columns, so it is drawn wider, and shrunk to fit if it must */
const OPEN_WIDTH = 1200
/** The least height: the chart grows taller when a column holds more nodes than fit */
const HEIGHT = 500
const MARGIN = { top: 10, right: 160, bottom: 10, left: 160 }
const NODE_PADDING = 12

/** Not sorted yet's label is muted, as its outline is */
const UNSORTED_LABEL_COLOR = '#cbd5e0'
/** The middle node and Left over are named in bold, Not sorted yet in italics */
const labelWeight = (d: { kind?: NodeKind }) => (d.kind === 'hub' || d.kind === 'leftover' ? 600 : null)
const labelStyle = (d: { kind?: NodeKind }) => (d.kind === 'unsorted' ? 'italic' : null)

/**
 * Narrower than this, as on a phone, the chart is laid out at its real width rather than shrunk
 * to fit, so its labels stay a size you can read. Its labels then sit inside it, so it has almost
 * no margin, and its nodes are further apart so the labels beside them don't overlap. The
 * transaction table lists its rows one under another, as a phone's list, below the same width
 */
export const COMPACT_BELOW = 600
const COMPACT_MARGIN = { top: 10, right: 2, bottom: 10, left: 2 }
const COMPACT_NODE_PADDING = 20

export function SankeyChart({ data, onSelect, onToggle, onSort, budgetOverlay }: SankeyChartProps) {
  const svgRef = useRef<SVGSVGElement>(null)
  const [wrap, setWrap] = useState<HTMLDivElement | null>(null)
  const tooltipRef = useRef<HTMLDivElement>(null)
  const [tooltip, setTooltip] = useState<TooltipState | null>(null)
  const available = useElementWidth(wrap)
  const compact = available !== null && available > 0 && available < COMPACT_BELOW
  const drawWidth = compact ? available : data.opened !== undefined ? OPEN_WIDTH : WIDTH
  const margin = compact ? COMPACT_MARGIN : MARGIN
  const nodePadding = compact ? COMPACT_NODE_PADDING : NODE_PADDING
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
    if (compact) {
      // Measured as they'll be drawn, then gone before anything else is
      const probe = svg.append('text').attr('font-size', '12px')
      spreadColumns(nodes, innerWidth, (d) => {
        probe.text(labelText(d)).attr('font-weight', labelWeight(d)).attr('font-style', labelStyle(d))
        return probe.node()?.getComputedTextLength() ?? 0
      })
      probe.remove()
      // An opened category is alone in its column here, a narrow gap after the middle node: laid
      // level with the flow into it, that flow runs straight, and its parts' flows bend across the
      // wide gap after it instead. A wide flow bent across a narrow gap spills past its ends
      const into = opened?.targetLinks ?? []
      if (opened && into.length === 1) {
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
        if (!onSelect || !d.transactionIds?.length) return
        // Mouse only: each flow lists the same rows as the node it ends or starts at, which the keyboard reaches
        const pick = { source: (d.source as D3Node).id, target: (d.target as D3Node).id }
        makeButton(this, () => onSelect(pick))
      })
      .append('title')
      .text((d) => {
        const src = d.source as D3Node
        const tgt = d.target as D3Node
        return `${src.label} → ${tgt.label}\n${formatMoney(d.value, { cents: true })}`
      })

    // Budget overlay ghost rects — drawn BEFORE nodes so they appear behind node rects.
    // Scale derived as a weighted average (totalPx / totalValue) across non-min-clamped nodes.
    // d3-sankey floors node height at 1px, so clamped nodes give a false px-per-dollar ratio;
    // we exclude any node whose rendered height is ≤ 1px to avoid contaminating the scale.
    if (budgetOverlay) {
      const expenseNodes = nodes.filter((d) => d.id.startsWith('cat:') && (d.value ?? 0) > 0)
      if (expenseNodes.length > 0) {
        const reliableNodes = expenseNodes.filter((d) => ((d.y1 ?? 0) - (d.y0 ?? 0)) > 1)
        const scaleNodes = reliableNodes.length > 0 ? reliableNodes : expenseNodes
        const totalPx = scaleNodes.reduce((s, d) => s + ((d.y1 ?? 0) - (d.y0 ?? 0)), 0)
        const totalVal = scaleNodes.reduce((s, d) => s + (d.value ?? 0), 0)
        const globalScale = totalVal > 0 ? totalPx / totalVal : 0

        // With no scale there's no overlay, but the nodes and labels below are still drawn
        const overlayGroup = g.append('g').attr('class', 'budget-overlay')
        if (globalScale > 0) expenseNodes.forEach((d) => {
          const category = d.id.slice(4)
          const budgeted = budgetOverlay[category]
          if (budgeted === undefined || budgeted <= 0) return

          const ghostHeight = Math.max(1, budgeted * globalScale)
          const nodeWidth = (d.x1 ?? 0) - (d.x0 ?? 0)

          overlayGroup
            .append('rect')
            .attr('x', d.x0 ?? 0)
            .attr('y', d.y0 ?? 0)
            .attr('width', nodeWidth)
            .attr('height', ghostHeight)
            .attr('fill', 'none')
            .attr('stroke', '#e2e8f0')
            .attr('stroke-width', 1.5)
            .attr('stroke-dasharray', '4,3')
            .attr('rx', 2)
            .attr('opacity', 0.7)
        })
      }
    }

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
        if (onToggle && d.opens) {
          // Opens into its parts, and closes again. The chart is drawn anew under the pointer, so
          // the node it was over never hears it leave: its tooltip goes with the click
          const open = d === opened
          const toggle = () => {
            setTooltip(null)
            onToggle(d.id)
          }
          makeButton(this, toggle, { name: `${open ? 'Hide' : 'Show'} what's in ${d.label}`, key: `node:${d.id}` })
          select(this).attr('aria-expanded', String(open))
          return
        }
        // Not sorted yet as a whole, not a part of a category or tax area: it opens the Sort screen
        if (onSort && d.id === SORTABLE && d.transactionIds?.length) {
          const count = d.transactionIds.length
          makeButton(this, () => { setTooltip(null); onSort() }, { name: `Sort the ${count} ${count === 1 ? 'transaction' : 'transactions'} not sorted yet`, key: `node:${d.id}` })
          return
        }
        if (!onSelect || !d.transactionIds?.length) return
        // A part is named with what it's part of, as a part may share its category's name
        const within = d.targetLinks?.some((l) => l.source === opened) ? `${opened?.label}: ` : ''
        makeButton(this, () => onSelect({ source: d.id }), { name: listName(d.transactionIds.length, within + d.label), key: `node:${d.id}` })
      })

    // Node labels
    const labels = nodeGroup
      .append('text')
      .attr('dy', '0.35em')
      // Left over is named in its node's color
      .attr('fill', (d) => (d.kind === 'leftover' ? d.color : d.kind === 'unsorted' ? UNSORTED_LABEL_COLOR : '#e2e8f0'))
      .attr('font-weight', labelWeight)
      .attr('font-style', labelStyle)
    if (compact) {
      const columns = [...new Set(nodes.map((d) => d.x0 ?? 0))].sort((a, b) => a - b)
      labels.attr('font-size', '12px').each(function (d) {
        placeCompactLabel(this, d, columns)
      })
    } else {
      // A label sits after its node, but the last column's sits before it. With a category opened,
      // every label sits after its node, so the categories' and their parts' don't share a gap
      const after = (d: D3Node) => opened !== undefined || (d.x0 ?? 0) < innerWidth / 2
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
  }, [data, drawWidth, compact, innerHeight, budgetOverlay, onSelect, onToggle, onSort, margin, nodePadding])

  if (data.nodes.length === 0) return null

  // To the cent, so float noise can't color an even month as a loss
  const net = Math.round((data.totalIncome - data.totalExpenses) * 100) / 100

  return (
    <div className="sankey-wrap">
      <div className="sankey-summary">
        {data.totalDeductible !== undefined ? (
          <>
            <div className="sankey-summary__item sankey-summary__item--income">
              <span className="sankey-summary__label">Total Deductible</span>
              <span className="sankey-summary__value">
                {formatMoney(data.totalDeductible, { cents: true })}
              </span>
            </div>
            <div className="sankey-summary__item sankey-summary__item--expense">
              <span className="sankey-summary__label">{NON_DEDUCTIBLE}</span>
              <span className="sankey-summary__value">
                {formatMoney(data.totalNonDeductible ?? 0, { cents: true })}
              </span>
            </div>
          </>
        ) : (
          <>
            <div className="sankey-summary__item sankey-summary__item--income">
              <span className="sankey-summary__label">Total Income</span>
              <span className="sankey-summary__value">
                {formatMoney(data.totalIncome, { cents: true })}
              </span>
            </div>
            <div className="sankey-summary__item sankey-summary__item--expense">
              <span className="sankey-summary__label">Total Expenses</span>
              <span className="sankey-summary__value">
                {formatMoney(data.totalExpenses, { cents: true })}
              </span>
            </div>
            <div
              className={`sankey-summary__item ${net >= 0 ? 'sankey-summary__item--positive' : 'sankey-summary__item--negative'}`}
            >
              <span className="sankey-summary__label">Net</span>
              <span className="sankey-summary__value">
                {formatMoney(net, { cents: true, signed: true })}
              </span>
            </div>
          </>
        )}
      </div>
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
      {onSelect && (
        <p className="date-filter__label sankey-hint">
          {onToggle
            ? "Click a flow or a category to list its transactions. A category also opens to show what's in it."
            : 'Click a flow or a category to list its transactions.'}
        </p>
      )}
    </div>
  )
}

/** What a node or flow that lists its rows is called */
function listName(count: number, label: string): string {
  return `List the ${count} ${count === 1 ? 'transaction' : 'transactions'} in ${label}`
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
