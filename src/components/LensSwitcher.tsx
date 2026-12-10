import type { LensId } from '../lib/lenses/types'

interface LensSwitcherProps {
  active: LensId
  onChange: (lens: LensId) => void
}

const LENSES: { id: LensId; label: string }[] = [
  { id: 'spending',   label: 'Spending' },
  { id: 'tax-us',     label: 'Tax (US)' },
  { id: 'essentials', label: 'Essentials' },
]

/** The views of the rows. Each can always be picked: one that needs Claude says so where it shows */
export function LensSwitcher({ active, onChange }: LensSwitcherProps) {
  return (
    <div className="lens-switcher" role="group" aria-label="View lens">
      {LENSES.map(({ id, label }) => (
        <button
          key={id}
          className={`lens-switcher__btn${active === id ? ' lens-switcher__btn--active' : ''}`}
          onClick={() => onChange(id)}
          aria-pressed={active === id}
        >
          {label}
        </button>
      ))}
    </div>
  )
}
