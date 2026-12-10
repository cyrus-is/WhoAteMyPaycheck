import { describe, it, expect } from 'vitest'
import { spreadColumns, MIDDLE_GAP } from './sankeyColumns'

interface Node {
  x0: number
  x1: number
  width: number
}

/** Nodes 16 wide in columns at the given x positions, each with a label of the given width */
function nodes(...columns: [number, number[]][]): Node[] {
  return columns.flatMap(([x, widths]) => widths.map((width) => ({ x0: x, x1: x + 16, width })))
}

const xs = (list: Node[]) => [...new Set(list.map((d) => d.x0))]

describe('spreadColumns', () => {
  it('gives each side what its labels need when both fit, sharing what is left', () => {
    // 300 wide, three columns: 252 between them; the left needs 60 + 10, the right 100 + 10
    const list = nodes([0, [60, 40]], [142, [0]], [284, [100, 80]])
    spreadColumns(list, 300, (d) => d.width)
    // 70 + (252 - 70 - 110) / 2 = 106 after the first column
    expect(xs(list)).toEqual([0, 16 + 106, 284])
    expect(list.every((d) => d.x1 === d.x0 + 16)).toBe(true)
  })

  it('gives the side that needs less what it needs, when the two need more than there is', () => {
    // 202 between the columns. One long name on the left needs 270; the right needs 110, so it
    // gets that and the left the rest
    const list = nodes([0, [260, 80]], [117, [0]], [234, [100, 60]])
    spreadColumns(list, 250, (d) => d.width)
    expect(xs(list)).toEqual([0, 16 + 202 - 110, 234])
  })

  it('gives the side that needs less no more than 60%', () => {
    // Needs of 150 and 200 in 202: the left gets 60%
    const leftLess = nodes([0, [140]], [117, [0]], [234, [190]])
    spreadColumns(leftLess, 250, (d) => d.width)
    expect(xs(leftLess)).toEqual([0, 16 + 202 * 0.6, 234])
    // Needs of 270 and 135: the right gets 60%
    const rightLess = nodes([0, [260]], [117, [0]], [234, [125]])
    spreadColumns(rightLess, 250, (d) => d.width)
    expect(xs(rightLess)).toEqual([0, 16 + 202 * 0.4, 234])
  })

  it('keeps middle columns close together, so the outer labels get the room', () => {
    const list = nodes([0, [50]], [100, [0]], [200, [0]], [284, [50]])
    spreadColumns(list, 300, (d) => d.width)
    const room = 300 - 4 * 16 - MIDDLE_GAP
    const first = 60 + (room - 120) / 2
    expect(xs(list)).toEqual([0, 16 + first, 16 + first + 16 + MIDDLE_GAP, 284])
  })

  it('leaves the columns where they are when there is no room for the gaps between them', () => {
    const list = nodes([0, [50]], [20, [0]], [40, [0]], [60, [50]])
    spreadColumns(list, 76, (d) => d.width)
    expect(xs(list)).toEqual([0, 20, 40, 60])
  })

  it('leaves fewer than three columns where they are', () => {
    const list = nodes([0, [50]], [284, [50]])
    spreadColumns(list, 300, (d) => d.width)
    expect(xs(list)).toEqual([0, 284])
  })
})
