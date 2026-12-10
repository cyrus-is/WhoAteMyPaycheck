import { useRef } from 'react'
import type { ChangeEvent } from 'react'
import { BANK_FILES_GUIDE_PATH } from '../lib/pages'

interface DropZoneProps {
  /** The files chosen, all of them: the page sorts out which load, as it does for a drop (lib/droppedFiles.ts) */
  onFiles: (files: File[]) => void
  /** Files are being dragged over the page, which takes a drop anywhere (usePageDrop) */
  dragging: boolean
  disabled?: boolean
}

export function DropZone({ onFiles, dragging, disabled }: DropZoneProps) {
  const inputRef = useRef<HTMLInputElement>(null)

  function handleInputChange(e: ChangeEvent<HTMLInputElement>) {
    onFiles(Array.from(e.target.files ?? []))
    // reset so same file can be re-added
    if (inputRef.current) inputRef.current.value = ''
  }

  return (
    <div>
      <div
        className={`drop-zone ${dragging ? 'drop-zone--dragging' : ''} ${disabled ? 'drop-zone--disabled' : ''}`}
        onClick={() => !disabled && inputRef.current?.click()}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => e.key === 'Enter' && !disabled && inputRef.current?.click()}
        aria-label="Drop CSV files here or click to browse"
      >
        <input
          ref={inputRef}
          type="file"
          accept=".csv,.tsv,.txt,text/*"
          multiple
          style={{ display: 'none' }}
          onChange={handleInputChange}
        />
        <div className="drop-zone__icon">📂</div>
        <p className="drop-zone__title">Drop your bank CSVs here</p>
        <p className="drop-zone__subtitle">
          Chase, BofA, Amex, Ally — any bank CSV works. Multiple files at once.
        </p>
        <button className="drop-zone__btn" tabIndex={-1} disabled={disabled}>
          Browse files
        </button>
      </div>
      {/* Under the zone, not in it: a link inside its button would open the file picker too */}
      <a className="hiw-link drop-zone__guide" href={BANK_FILES_GUIDE_PATH} target="_blank" rel="noopener">
        How to download these files from your bank
      </a>
    </div>
  )
}
