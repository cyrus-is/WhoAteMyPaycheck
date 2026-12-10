import { describe, it, expect } from 'vitest'
import { spreadColumns, spreadSideColumns, FLOW_GAP, MIDDLE_GAP } from './sankeyColumns'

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

describe('spreadSideColumns', () => {
  it("gives the first column's labels room before it, every other's after it, and shares what's left between the gaps", () => {
    // 600 wide, four columns 16 wide: 536 to share. Labels need 80, 50, 90 and 120, each 10 more
    const list = nodes([0, [80, 40]], [200, [50]], [400, [90, 30]], [584, [120]])
    const rooms = spreadSideColumns(list, 600, (d) => d.width)
    // 90 before; gaps of 40, 60 and 100; 130 after: 420, so 116 more, shared by the three gaps
    const extra = (536 - 420) / 3
    expect(xs(list)).toEqual([90, 90 + 16 + FLOW_GAP + extra, 90 + 32 + FLOW_GAP + 60 + 2 * extra, 600 - 130 - 16])
    expect(list.every((d) => d.x1 === d.x0 + 16)).toBe(true)
    expect(rooms).toEqual([80, 50 + extra, 90 + extra, 120])
  })

  it('shortens the widest labels first when there is too little room, keeping the gaps the flows need', () => {
    // 400 wide, three columns: 352 to share. Labels need 210 before, 60 after the middle, 110 after
    // the last, and the first gap 40: 420. The first column's labels give way, to 352 - 40 - 60 - 110
    const list = nodes([0, [200]], [192, [50]], [384, [100]])
    const rooms = spreadSideColumns(list, 400, (d) => d.width)
    expect(rooms[0]).toBeCloseTo(142 - 10)
    expect(rooms.slice(1).map(Math.round)).toEqual([50, 100])
    expect(xs(list).map(Math.round)).toEqual([142, 142 + 16 + FLOW_GAP, 400 - 110 - 16])
    // Shorter still, every label gets the same most room, and a gap no less than the flows need:
    // 156 to share, so 38 before, 40 and 40 between, and 38 after
    const tight = nodes([0, [200]], [92, [50]], [184, [100]])
    const most = spreadSideColumns(tight, 204, (d) => d.width)
    expect(most.map((room) => Math.round(room))).toEqual([28, 30, 28])
  })

  it('shares the gaps the flows need when there is no room for any label', () => {
    const list = nodes([0, [200]], [30, [50]], [60, [100]])
    const rooms = spreadSideColumns(list, 76, (d) => d.width)
    expect(xs(list)).toEqual([0, 16 + 14, 16 + 14 + 16 + 14])
    // No room for the labels at the sides: they're left out
    expect([rooms[0], rooms[2]]).toEqual([-10, -10])
  })

  it('gives the first gap no more than the flows need when the labels after it need more', () => {
    // Two columns, as the phone's parts: the categories' labels before them, the parts' after
    const list = nodes([0, [100]], [284, [100]])
    spreadSideColumns(list, 400, (d) => d.width)
    expect(xs(list)).toEqual([110, 400 - 110 - 16])
  })
})
