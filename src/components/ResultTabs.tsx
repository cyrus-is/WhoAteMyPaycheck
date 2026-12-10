import { useId, useRef } from 'react'
import type { KeyboardEvent, ReactNode, Ref } from 'react'

export interface ResultTab<Id extends string> {
  id: Id
  label: string
  /** A shorter label for a phone, as "Bills" for "Bills and subscriptions" */
  short?: string
  panel: ReactNode
}

interface ResultTabsProps<Id extends string> {
  tabs: ResultTab<Id>[]
  active: Id
  onChange: (id: Id) => void
  /** The tabs as a whole, scrolled to when a click on the chart lists its rows (useChartClicks) */
  ref?: Ref<HTMLElement>
}

/**
 * Tabs under the chart, as the WAI-ARIA tabs pattern has them: the arrow keys, Home and End move
 * between the tabs and open the one they land on, and Tab goes on into its panel. Every panel stays
 * mounted, hidden while another is open, so each keeps what the user left in it.
 */
export function ResultTabs<Id extends string>({ tabs, active, onChange, ref }: ResultTabsProps<Id>) {
  const base = useId()
  const buttons = useRef(new Map<Id, HTMLButtonElement>())

  const onKeyDown = (event: KeyboardEvent, index: number) => {
    const last = tabs.length - 1
    const to = { ArrowRight: index === last ? 0 : index + 1, ArrowLeft: index === 0 ? last : index - 1, Home: 0, End: last }[event.key]
    if (to === undefined) return
    event.preventDefault()
    onChange(tabs[to].id)
    buttons.current.get(tabs[to].id)?.focus()
  }

  return (
    <section className="result-tabs" ref={ref}>
      <div className="result-tabs__list" role="tablist" aria-label="Results">
        {tabs.map((tab, index) => (
          <button
            key={tab.id}
            ref={(el) => { if (el) buttons.current.set(tab.id, el); else buttons.current.delete(tab.id) }}
            type="button"
            role="tab"
            id={`${base}tab-${tab.id}`}
            className="result-tabs__tab"
            aria-selected={tab.id === active}
            aria-controls={`${base}panel-${tab.id}`}
            // The full label, which holds the short one, whichever shows
            aria-label={tab.short && tab.label}
            tabIndex={tab.id === active ? 0 : -1}
            onClick={() => onChange(tab.id)}
            onKeyDown={(event) => onKeyDown(event, index)}
          >
            {tab.short ? (
              <>
                <span className="result-tabs__long">{tab.label}</span>
                <span className="result-tabs__short">{tab.short}</span>
              </>
            ) : tab.label}
          </button>
        ))}
      </div>
      {tabs.map((tab) => (
        <div key={tab.id} role="tabpanel" id={`${base}panel-${tab.id}`} aria-labelledby={`${base}tab-${tab.id}`}
          className="result-tabs__panel" hidden={tab.id !== active} tabIndex={0}>
          {tab.panel}
        </div>
      ))}
    </section>
  )
}
