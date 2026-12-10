import type { DateRange, Preset } from '../lib/dateRange'
import { PRESETS, activePreset, presetRange, rangeLabel, shownDays } from '../lib/dateRange'
import { usePopover } from '../hooks/usePopover'

export interface PeriodPickerProps {
  /** The days as typed, in either order */
  range: DateRange
  /** The data's first and last days */
  minDate: string
  maxDate: string
  onChange: (range: DateRange) => void
}

const PRESET_NAMES: Record<Preset, string> = { all: 'All time', year: 'Last year', '3mo': 'Last 3 months', '1mo': 'Last month' }

/**
 * The period in view, named on its button ("Jan 1 to Mar 31, 2026"), which opens the quick picks
 * and the From and To days. A quick pick closes it; the days are typed with it open.
 */
export function PeriodPicker({ range, minDate, maxDate, onChange }: PeriodPickerProps) {
  const popover = usePopover()
  // What's shown, as inRange shows it: the data's own days while either end is empty
  const { start: first, end: last } = shownDays(range, minDate, maxDate)
  const active = activePreset({ start: first, end: last }, minDate, maxDate)
  const label = rangeLabel(first, last)
  const pick = (preset: Preset) => {
    onChange(presetRange(preset, minDate, maxDate))
    popover.close()
  }

  return (
    <div className="controls__pop">
      <button type="button" className="controls__btn" aria-label={`Period: ${label}`} {...popover.button}>
        <svg className="controls__icon controls__wide" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor"
          strokeWidth="2" strokeLinecap="round" aria-hidden="true">
          <rect x="3" y="5" width="18" height="16" rx="2" />
          <path d="M3 10h18M8 3v4M16 3v4" />
        </svg>
        <span className="controls__wide">{label}</span>
        {/* On a phone, the year once both days are in it, as the year shown first */}
        <span className="controls__narrow">{rangeLabel(first, last, first.slice(0, 4))}</span>
        <svg className="controls__icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>
      {popover.open && (
        <div className="controls__panel period-picker" {...popover.panel}>
          <div className="period-picker__presets">
            {PRESETS.map((preset) => (
              <button key={preset} type="button" className="period-picker__preset" aria-pressed={active === preset} onClick={() => pick(preset)}>
                {PRESET_NAMES[preset]}
              </button>
            ))}
          </div>
          <div className="period-picker__days">
            <label>
              <span className="date-filter__label">From</span>
              <input type="date" className="date-filter__input" value={range.start} min={minDate} max={maxDate}
                onChange={(e) => onChange({ ...range, start: e.target.value })} />
            </label>
            <label>
              <span className="date-filter__label">To</span>
              <input type="date" className="date-filter__input" value={range.end} min={minDate} max={maxDate}
                onChange={(e) => onChange({ ...range, end: e.target.value })} />
            </label>
          </div>
        </div>
      )}
    </div>
  )
}
