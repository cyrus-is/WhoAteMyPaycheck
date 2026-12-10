import type { FileSummary } from '../lib/fileSummary'
import { fileNotes } from '../lib/fileSummary'
import { rangeLabel } from '../lib/dateRange'

interface FileRowProps {
  file: FileSummary
  /** The year the menu's heading names: the file's days leave it out when they're in it */
  knownYear?: string
  /** Takes the file away; none for the example's, which is put away whole */
  onRemove?: () => void
  /** Files are being read, or Claude is at work on them: none can be taken away until it's done */
  busy: boolean
}

/** One file in the files menu: its name, rows and days, what there is to say of it, and Remove */
export function FileRow({ file, knownYear, onRemove, busy }: FileRowProps) {
  const rows = `${file.count} ${file.count === 1 ? 'transaction' : 'transactions'}`
  return (
    <li className="file-row">
      <div className="file-row__text">
        <span className="file-row__name">{file.name}</span>
        {file.failed === undefined && (
          <span className="file-row__meta">
            {rows}{file.first && file.last && `, ${rangeLabel(file.first, file.last, knownYear)}`}
          </span>
        )}
        {fileNotes(file).map((note) => (
          <span key={note.text} className={note.problem ? 'file-row__note file-row__note--problem' : 'file-row__note'}>{note.text}</span>
        ))}
      </div>
      {onRemove && (
        <button type="button" className="file-row__remove" onClick={onRemove} disabled={busy} aria-label={`Remove ${file.name}`}>
          Remove
        </button>
      )}
    </li>
  )
}
