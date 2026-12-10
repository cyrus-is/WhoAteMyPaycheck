import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'
import { MoneyTotals } from './MoneyTotals'

/** The amount given under a name */
const amount = (name: string) => screen.getByText(name).nextElementSibling

describe('MoneyTotals', () => {
  it('names what came in, what went out and what is left over, in whole dollars', () => {
    render(<MoneyTotals cameIn={95640.4} wentOut={71447.25} />)
    expect(amount('Came in')).toHaveTextContent('$95,640')
    expect(amount('Went out')).toHaveTextContent('$71,447')
    // $95,640 less $71,447
    expect(amount('Left over')).toHaveTextContent('$24,193')
    expect(amount('Left over')).toHaveClass('money-totals__value--in')
    expect(screen.queryByText('Spent more than came in')).not.toBeInTheDocument()
  })

  it('shows what is left over below zero, with a minus sign, when more went out than came in', () => {
    render(<MoneyTotals cameIn={0} wentOut={105} />)
    expect(amount('Came in')).toHaveTextContent('$0')
    expect(amount('Went out')).toHaveTextContent('$105')
    expect(amount('Left over')).toHaveTextContent('−$105')
    expect(amount('Left over')).toHaveClass('money-totals__value--short')
    expect(screen.getByText('Spent more than came in')).toBeInTheDocument()
  })

  it("adds up on screen: what's left over is the difference of the two whole dollars shown", () => {
    // 100.10 left over, which would show as $100 under $101 in and $0 out
    render(<MoneyTotals cameIn={100.5} wentOut={0.4} />)
    expect(amount('Came in')).toHaveTextContent('$101')
    expect(amount('Went out')).toHaveTextContent('$0')
    expect(amount('Left over')).toHaveTextContent('$101')
  })

  it("is short by the shown dollar when the two round apart, though under a dollar went out over what came in", () => {
    // 0.10 short to the cent: $0 in and $1 out show $1 short
    render(<MoneyTotals cameIn={0.4} wentOut={0.5} />)
    expect(amount('Came in')).toHaveTextContent('$0')
    expect(amount('Went out')).toHaveTextContent('$1')
    expect(amount('Left over')).toHaveTextContent('−$1')
    expect(screen.getByText('Spent more than came in')).toBeInTheDocument()
  })

  it('leaves nothing over, and nothing short, when as much went out as came in', () => {
    render(<MoneyTotals cameIn={0.1 + 0.2} wentOut={0.3} />)
    expect(amount('Left over')).toHaveTextContent('$0')
    expect(screen.queryByText('Spent more than came in')).not.toBeInTheDocument()
  })
})
