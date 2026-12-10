import type { SaveStatus } from '../hooks/useSaveVisit'

/** What the top bar and the files menu say when the visit isn't kept for the next one as it should be */
export const NOT_SAVED: Record<Exclude<SaveStatus, 'saved'>, string> = {
  overtaken: "Another tab changed what's saved, so changes here aren't saved. Reload to see it",
  failed: "This browser couldn't save the latest changes, so your next visit won't have them",
  off: "Not saved: this browser can't keep it",
}

/** Whether what's shown is kept for next time (useSaveVisit), or is the example, which never is */
export type BarStatus = SaveStatus | 'example'
