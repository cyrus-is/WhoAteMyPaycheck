import { useRef } from 'react'
import type { FileSummary } from '../lib/fileSummary'
import { filesSpan } from '../lib/fileSummary'
import { rangeLabel } from '../lib/dateRange'
import { BANK_FILES_GUIDE_PATH } from '../lib/pages'
import type { CardGap } from '../lib/fileCoverage'
import { cardGapNote } from '../lib/fileCoverage'
import { FilePickerButton } from './FilePickerButton'
import { FileRow } from './FileRow'
import { FileWhose } from './FileWhose'
import type { Naming } from './FileWhose'
import { DeleteData } from './DeleteData'
import { ForgetKey } from './ForgetKey'
import type { KeptKey } from './ForgetKey'
import type { BarStatus } from './saveStatus'
import { NOT_SAVED } from './saveStatus'

interface FilesMenuProps {
  files: FileSummary[]
  /** Whether the files are kept for next time, or are the example, which is put away rather than forgotten */
  status: BarStatus
  /** Files are being read, or Claude is at work on them: none can be added or taken away until it's done */
  busy: boolean
  /** The names given the accounts and cards: whose each file is */
  naming: Naming
  /** Cards the files pay whose own files aren't loaded (lib/fileCoverage.ts) */
  gaps: CardGap[]
  onRemove: (id: string) => void
  onAdd: (files: File[]) => void
  onForget: () => void
  onPutAway: () => void
  /** The Claude API key kept in this browser, to forget on its own. Null with none */
  kept: KeptKey | null
  /** Delete my data: everything the app keeps in this browser (hooks/useDeleteData.ts) */
  onDelete: () => Promise<void>
}

/**
 * The files loaded, opened from the top bar's files button: each with its rows, days, what there
 * is to say of it, whose it is, and Remove. Then the cards they pay that aren't loaded, Add more
 * files and the guide to downloading them; Forget this visit, or for the example, Put the example
 * away; Forget my key, with one kept; and Delete my data
 */
export function FilesMenu({ files, status, busy, naming, gaps, onRemove, onAdd, onForget, onPutAway, kept, onDelete }: FilesMenuProps) {
  const heading = useRef<HTMLHeadingElement>(null)
  const example = status === 'example'
  const span = filesSpan(files)
  // Named once in the heading when all the files are in one year
  const year = span && span.first.slice(0, 4) === span.last.slice(0, 4) ? span.first.slice(0, 4) : undefined

  // The Remove pressed goes with its file: the focus stays in the menu, on its heading
  const remove = (id: string) => {
    onRemove(id)
    heading.current?.focus()
  }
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
      <div className="files-menu__head">
        <h2 className="files-menu__title" ref={heading} tabIndex={-1}>{example ? 'The example' : 'Your files'}</h2>
        {span && <span className="files-menu__span">{rangeLabel(span.first, span.last)}</span>}
      </div>

      <ul className="files-menu__list">
        {files.map((file) => (
          <FileRow key={file.id} file={file} knownYear={year} busy={busy} whose={<FileWhose file={file.name} naming={naming} />}
            onRemove={example ? undefined : () => remove(file.id)} />
        ))}
      </ul>

      <div className="files-menu__section">
        {gaps.map((gap) => (
          <p key={`${gap.fileId}:${gap.lastFour ?? gap.issuer ?? ''}`} className="files-menu__gap">
            {cardGapNote(gap, files.find((file) => file.id === gap.fileId)?.name ?? '')}
          </p>
        ))}
        <FilePickerButton className="files-menu__add" onFiles={onAdd} disabled={busy}>
          {example ? 'Add your own files' : 'Add more files'}
        </FilePickerButton>
        <p className="files-menu__hint">
          {example && <>They take the example&apos;s place. </>}Or drop them anywhere on the page.
        </p>
        <a className="hiw-link files-menu__guide" href={BANK_FILES_GUIDE_PATH} target="_blank" rel="noopener">
          How to download these files from your bank
        </a>
      </div>

      <div className="files-menu__section">
        {example ? (
          <>
            <p className="files-menu__keep">A made-up household, not your spending. It isn&apos;t saved.</p>
            <button type="button" className="files-menu__away" onClick={onPutAway}>Put the example away</button>
          </>
        ) : (
          <>
            <p className={status === 'saved' ? 'files-menu__keep' : 'files-menu__keep files-menu__keep--warn'}>
              {status === 'saved' ? 'Your files and fixes are saved in this browser for next time, and nowhere else.' : `${NOT_SAVED[status]}.`}
              {/* lib/savedVisit.ts keeps only the files read */}
              {status === 'saved' && files.some((f) => f.failed !== undefined) && " Files that couldn't be read aren't kept."}
            </p>
            <button type="button" className="files-menu__forget" onClick={forget}>Forget this visit</button>
          </>
        )}
        <ForgetKey kept={kept} />
        <DeleteData onDelete={onDelete} />
      </div>
    </>
  )
}
