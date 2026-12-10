import { formatMoney } from '../lib/money'
import { categoryLabel } from '../lib/classification'
import { usePopover } from '../hooks/usePopover'

export interface CategoryVisibilityToggleProps {
  /** The spending categories the chart draws, and those hidden from it, with their totals */
  categories: { name: string; amount: number }[]
  hidden: Set<string>
  onChange: (hidden: Set<string>) => void
}

/**
 * "Categories", which opens a list of the spending categories to hide from the Where it went chart
 * and show again. Hiding takes their spending off the chart only: what came in, went out and is
 * left over still count it.
 */
export function CategoryVisibilityToggle({ categories, hidden, onChange }: CategoryVisibilityToggleProps) {
  const popover = usePopover()

  function toggle(name: string) {
    const next = new Set(hidden)
    if (next.has(name)) next.delete(name)
    else next.add(name)
    onChange(next)
  }

  const hiddenCount = categories.filter((c) => hidden.has(c.name)).length

  return (
    <div className="controls__pop">
      <button type="button" className="controls__btn" {...popover.button}>
        Categories{' '}
        {hiddenCount > 0 && (
          <span className="controls__badge">
            {hiddenCount}{' '}
            {/* Read out on a phone too, where only the count shows */}
            <span className="controls__badge-word">hidden</span>
          </span>
        )}
        <svg className="controls__icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>

      {popover.open && (
        <div className="controls__panel cat-visibility" {...popover.panel}>
          <p className="cat-visibility__hint">Untick one to take it off the chart. The totals above still count it.</p>
          <div className="cat-visibility__list">
            {categories.map((c) => (
              <label key={c.name} className={`cat-visibility__item ${hidden.has(c.name) ? 'cat-visibility__item--hidden' : ''}`}>
                <input type="checkbox" checked={!hidden.has(c.name)} onChange={() => toggle(c.name)} />
                <span className="cat-visibility__name">{categoryLabel(c.name)}</span>
                <span className="cat-visibility__amount">{formatMoney(c.amount, { cents: false })}</span>
              </label>
            ))}
          </div>
          {hiddenCount > 0 && (
            <button type="button" className="cat-visibility__show-all" onClick={() => onChange(new Set())}>
              Show all
            </button>
          )}
        </div>
      )}
    </div>
  )
}
