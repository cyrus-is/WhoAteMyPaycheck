import { useCallback, useRef, useState } from 'react'
import type { DragEvent, ChangeEvent } from 'react'
import { BANK_FILES_GUIDE_PATH } from '../lib/pages'

interface DropZoneProps {
  onFiles: (files: File[]) => void
  /** Called with a message naming the files that aren't CSV files, after onFiles has the rest */
  onRejected: (message: string) => void
  disabled?: boolean
}

/** A text file may be a bank's export under another name; one that isn't fails as such when parsed */
function isText(file: File): boolean {
  return /\.(csv|tsv|txt)$/i.test(file.name) || file.type.startsWith('text/')
}

const NAMES_SHOWN = 3

function notCsvMessage(names: string[]): string {
  const unique = [...new Set(names)]
  const others = unique.length - NAMES_SHOWN
  const parts = others > 0 ? [...unique.slice(0, NAMES_SHOWN), `${others} other${others === 1 ? '' : 's'}`] : unique
  const list = parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`
  const verb = unique.length === 1 ? "isn't a CSV file" : "aren't CSV files"
  return `${list} ${verb}. On your bank's website, look for Download or Export and choose CSV.`
}

export function DropZone({ onFiles, onRejected, disabled }: DropZoneProps) {
  const [dragging, setDragging] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  // The text files load and the rest are named: after the load starts, as it clears the last message
  function take(all: File[]) {
    const files = all.filter(isText)
    const rejected = all.filter((f) => !isText(f))
    if (files.length > 0) onFiles(files)
    if (rejected.length > 0) onRejected(notCsvMessage(rejected.map((f) => f.name)))
  }

  function handleDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault()
    setDragging(false)
    if (disabled) return
    take(Array.from(e.dataTransfer.files))
  }

  const handleDragOver = useCallback((e: DragEvent<HTMLDivElement>) => {
    e.preventDefault()
    setDragging(true)
  }, [])

  const handleDragLeave = useCallback(() => {
    setDragging(false)
  }, [])

  function handleInputChange(e: ChangeEvent<HTMLInputElement>) {
    take(Array.from(e.target.files ?? []))
    // reset so same file can be re-added
    if (inputRef.current) inputRef.current.value = ''
  }

  return (
    <div>
      <div
        className={`drop-zone ${dragging ? 'drop-zone--dragging' : ''} ${disabled ? 'drop-zone--disabled' : ''}`}
        onDrop={handleDrop}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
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
