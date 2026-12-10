import type { LensId } from '../lib/lenses/types'
import { VIEW_LABELS } from '../lib/lenses/types'

interface ViewSwitchProps {
  view: LensId
  onChange: (view: LensId) => void
}

/** Switches between the views. Each can always be picked: one that needs Claude says so where it shows */
export function ViewSwitch({ view, onChange }: ViewSwitchProps) {
  return (
    <div className="view-switch" role="group" aria-label="View">
      {(Object.keys(VIEW_LABELS) as LensId[]).map((id) => (
        <button key={id} type="button" className="view-switch__btn" aria-pressed={view === id} onClick={() => onChange(id)}>
          {VIEW_LABELS[id]}
        </button>
      ))}
    </div>
  )
}
