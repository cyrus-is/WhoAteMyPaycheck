import type { ReactNode, RefObject } from 'react'
import type { FileSummary } from '../lib/fileSummary'
import { hasProblem } from '../lib/fileSummary'
import { usePopover } from '../hooks/usePopover'
import { FilePickerButton } from './FilePickerButton'
import type { BarStatus } from './saveStatus'
import { NOT_SAVED } from './saveStatus'

interface TopBarProps {
  files: FileSummary[]
  /** Cards the files pay whose own files aren't loaded (lib/fileCoverage.ts): each one to check */
  unloadedCards: number
  status: BarStatus
  /** Files are being read, or Claude is at work: none can be added until it's done */
  busy: boolean
  onAdd: (files: File[]) => void
  onHowItWorks: () => void
  /** The files button's ref: the focus goes to it once the files load (useFocusOnArrival) */
  filesButton: RefObject<HTMLButtonElement | null>
  /** The files menu, opened from the files button */
  menu: ReactNode
}

const SAYS: Record<BarStatus, string> = { saved: 'Saved in this browser only', example: 'Example, not saved', ...NOT_SAVED }

const plural = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`

/**
 * Across the top once files are loaded: the files button and its menu, Add files, whether the
 * visit is kept, and How it works. On a narrow screen, some words go (top-bar__wide), and the
 * status shows only when it's a warning or the example, on a line of its own
 */
export function TopBar({ files, unloadedCards, status, busy, onAdd, onHowItWorks, filesButton, menu }: TopBarProps) {
  const popover = usePopover(filesButton)
  // Rows counted once are counted once here too
  const transactions = files.reduce((n, f) => n + f.count - f.duplicates, 0)
  const toCheck = files.filter(hasProblem).length + unloadedCards
  const warn = status !== 'saved' && status !== 'example'

  return (
    <header className="top-bar">
      <div className="top-bar__brand">
        <img className="top-bar__logo" src="/favicon.svg" alt="" width={28} height={28} />
        <h1 className="top-bar__name">WhoAteMyPaycheck</h1>
      </div>

      <div className="top-bar__files">
        <button type="button" className="top-bar__files-btn" {...popover.button}>
          <svg className="top-bar__icon top-bar__wide" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor"
            strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
            <path d="M14 3v5h5" />
          </svg>
          <span>
            {plural(files.length, 'file')}
            <span className="top-bar__wide">, {plural(transactions, 'transaction')}</span>
          </span>
          {toCheck > 0 && <span className="top-bar__check">{toCheck} to check</span>}
          <svg className="top-bar__icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor"
            strokeWidth="2" aria-hidden="true">
            <path d="m6 9 6 6 6-6" />
          </svg>
        </button>
        {popover.open && <div className="files-menu" {...popover.panel}>{menu}</div>}
      </div>

      <FilePickerButton className="top-bar__add" onFiles={onAdd} disabled={busy} label="Add files">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"
          aria-hidden="true">
          <path d="M12 5v14M5 12h14" />
        </svg>
        Add<span className="top-bar__wide"> files</span>
      </FilePickerButton>

      <span className={`top-bar__status top-bar__status--${warn ? 'warn' : status}`} role="status">{SAYS[status]}</span>
      <button type="button" className="top-bar__hiw" onClick={onHowItWorks}>How it works</button>
    </header>
  )
}
