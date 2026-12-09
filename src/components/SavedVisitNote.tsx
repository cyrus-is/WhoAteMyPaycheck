import type { SaveStatus } from '../hooks/useSaveVisit'

interface SavedVisitNoteProps {
  status: SaveStatus
  onForget: () => void
}

const SAYS: Record<SaveStatus, string> = {
  saved: 'Saved in this browser for your next visit',
  failed: "This browser couldn't save it: it's gone when the page closes",
  off: "Not saved: this browser can't keep it",
}

/** Whether the visit is kept for the next one, and the way to forget it: part of the file summary */
export function SavedVisitNote({ status, onForget }: SavedVisitNoteProps) {
  const forget = () => {
    if (
      window.confirm(
        'Forget this visit? Its files, names and tax picks are cleared from this page and this browser. ' +
          'Your corrections and budget stay.',
      )
    ) onForget()
  }
  return (
    <>
      <span className="file-summary__sep">·</span>
      <span className={status === 'saved' ? undefined : 'file-summary__warn'}>{SAYS[status]}</span>
      <button type="button" className="file-summary__forget" onClick={forget}>
        Forget this visit
      </button>
    </>
  )
}
