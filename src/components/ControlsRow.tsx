import type { LensId } from '../lib/lenses/types'
import { ViewSwitch } from './ViewSwitch'
import type { PeriodPickerProps } from './PeriodPicker'
import { PeriodPicker } from './PeriodPicker'
import type { PersonSelectProps } from './PersonSelect'
import { PersonSelect } from './PersonSelect'
import type { CategoryVisibilityToggleProps } from './CategoryVisibilityToggle'
import { CategoryVisibilityToggle } from './CategoryVisibilityToggle'

interface ControlsRowProps {
  view: LensId
  onView: (view: LensId) => void
  /** The period in view: none until rows load */
  period: PeriodPickerProps | null
  /** Whose spending: offered once two people are named */
  person?: PersonSelectProps
  /** The categories the Where it went chart can hide: none in the other views */
  categories: CategoryVisibilityToggleProps
}

/** Above the results, in one row: the view, then the period, whose spending, and the categories to hide */
export function ControlsRow({ view, onView, period, person, categories }: ControlsRowProps) {
  return (
    <div className="controls">
      <ViewSwitch view={view} onChange={onView} />
      <div className="controls__more">
        {period && <PeriodPicker {...period} />}
        {person && person.people.length >= 2 && <PersonSelect {...person} />}
        {categories.categories.length > 0 && <CategoryVisibilityToggle {...categories} />}
      </div>
    </div>
  )
}
