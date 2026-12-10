import { TAX_AREAS } from './types'
import type { TaxArea } from './types'

const AREA_NAMES: Partial<Record<string, string>> = Object.fromEntries(TAX_AREAS.map((a) => [a.id, a.label]))

/**
 * A tax area's name, as the chart shows it: "Business Expenses" for schedule-c. An area it
 * doesn't know, as a saved visit could hold, keeps its id, so its rows still get a node of their own
 */
export function taxAreaName(area: TaxArea): string {
  return AREA_NAMES[area] ?? area
}
