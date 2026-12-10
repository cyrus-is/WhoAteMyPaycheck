import { describe, it, expect, vi } from 'vitest'
import { flowAction, nodeAction } from './sankeyClicks'

const handlers = () => ({ onSelect: vi.fn(), onToggle: vi.fn(), onSort: vi.fn() })
const dining = { id: 'cat:Dining', label: 'Dining', opens: true, transactionIds: ['a', 'b'] }

describe('nodeAction', () => {
  it('opens a category that opens, saying whether it is opened', () => {
    const h = handlers()
    const action = nodeAction(dining, h, false)!
    expect(action).toMatchObject({ name: "Show what's in Dining", expanded: false })
    action.act()
    expect(h.onToggle).toHaveBeenCalledWith('cat:Dining')
    expect(nodeAction(dining, h, true)).toMatchObject({ name: "Hide what's in Dining", expanded: true })
  })

  it('lists its rows without a way to open it, and names a part with what it is part of', () => {
    const h = { ...handlers(), onToggle: undefined }
    const action = nodeAction(dining, h, false)!
    expect(action).toEqual({ act: expect.any(Function), name: 'List the 2 transactions in Dining' })
    action.act()
    expect(h.onSelect).toHaveBeenCalledWith({ source: 'cat:Dining' })
    expect(nodeAction({ id: 'sub:Dining/Bar', label: 'Bar', transactionIds: ['a'] }, h, false, 'Dining')?.name).toBe('List the 1 transaction in Dining: Bar')
  })

  it("sorts what's not sorted yet as a whole, and does nothing for a node with no rows", () => {
    const h = handlers()
    nodeAction({ id: 'cat:Uncategorized', label: 'Not sorted yet', transactionIds: ['u'] }, h, false)!.act()
    expect(h.onSort).toHaveBeenCalled()
    expect(nodeAction({ id: 'leftover', label: 'Left over' }, h, false)).toBeNull()
  })
})

describe('flowAction', () => {
  it("does what a click on a category does from the stream into it, and lists any other flow's rows", () => {
    const h = handlers()
    const hub = { id: 'hub:income', label: 'Income' }
    flowAction(hub, dining, ['a', 'b'], h)!()
    expect(h.onToggle).toHaveBeenCalledWith('cat:Dining')
    expect(h.onSelect).not.toHaveBeenCalled()
    flowAction({ id: 'income:Salary', label: 'Salary' }, hub, ['p'], h)!()
    expect(h.onSelect).toHaveBeenLastCalledWith({ source: 'income:Salary', target: 'hub:income' })
    flowAction(dining, { id: 'sub:Dining/Bar', label: 'Bar' }, ['a'], h)!()
    expect(h.onSelect).toHaveBeenLastCalledWith({ source: 'cat:Dining', target: 'sub:Dining/Bar' })
    expect(flowAction(hub, { id: 'leftover', label: 'Left over' }, undefined, h)).toBeNull()
  })
})
