import { TAX_AREAS } from './types'
import type { TaxArea } from './types'

const AREA_NAMES = Object.fromEntries(TAX_AREAS.map((a) => [a.id, a.label])) as Record<TaxArea, string>

/** A tax area's name, as the chart shows it: "Business Expenses" for schedule-c */
export function taxAreaName(area: TaxArea): string {
  return AREA_NAMES[area]
}
