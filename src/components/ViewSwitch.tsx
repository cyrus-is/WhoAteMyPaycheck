import type { LensId } from '../lib/lenses/types'

interface ViewSwitchProps {
  view: LensId
  onChange: (view: LensId) => void
}

/** The views of the rows, by the names the page uses for them everywhere */
const VIEWS: { id: LensId; label: string }[] = [
  { id: 'spending', label: 'Where it went' },
  { id: 'essentials', label: 'Needs and wants' },
  { id: 'tax-us', label: 'Tax deductions' },
]

/** Switches between the views. Each can always be picked: one that needs Claude says so where it shows */
export function ViewSwitch({ view, onChange }: ViewSwitchProps) {
  return (
    <div className="view-switch" role="group" aria-label="View">
      {VIEWS.map(({ id, label }) => (
        <button key={id} type="button" className="view-switch__btn" aria-pressed={view === id} onClick={() => onChange(id)}>
          {label}
        </button>
      ))}
    </div>
  )
}
