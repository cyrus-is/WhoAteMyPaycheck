import { useCallback, useRef, useState } from 'react'
import type { DragEvent, ChangeEvent } from 'react'

interface DropZoneProps {
  onFiles: (files: File[]) => void
  /** Called with a message naming the files that aren't CSV files, after onFiles has the rest */
  onRejected: (message: string) => void
  disabled?: boolean
}

function isCsv(file: File): boolean {
  return /\.csv$/i.test(file.name) || file.type === 'text/csv'
}

function notCsvMessage(names: string[]): string {
  const list = names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
  const verb = names.length === 1 ? "isn't a CSV file" : "aren't CSV files"
  return `${list} ${verb}. On your bank's website, look for Download or Export and choose CSV.`
}

export function DropZone({ onFiles, onRejected, disabled }: DropZoneProps) {
  const [dragging, setDragging] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  // The CSV files load and the rest are named: after the load starts, as it clears the last message
  const take = useCallback(
    (all: File[]) => {
      const files = all.filter(isCsv)
      const rejected = all.filter((f) => !isCsv(f))
      if (files.length > 0) onFiles(files)
      if (rejected.length > 0) onRejected(notCsvMessage(rejected.map((f) => f.name)))
    },
    [onFiles, onRejected],
  )

  const handleDrop = useCallback(
    (e: DragEvent<HTMLDivElement>) => {
      e.preventDefault()
      setDragging(false)
      if (disabled) return
      take(Array.from(e.dataTransfer.files))
    },
    [take, disabled],
  )

  const handleDragOver = useCallback((e: DragEvent<HTMLDivElement>) => {
    e.preventDefault()
    setDragging(true)
  }, [])

  const handleDragLeave = useCallback(() => {
    setDragging(false)
  }, [])

  const handleInputChange = useCallback(
    (e: ChangeEvent<HTMLInputElement>) => {
      take(Array.from(e.target.files ?? []))
      // reset so same file can be re-added
      if (inputRef.current) inputRef.current.value = ''
    },
    [take],
  )

  return (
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
        accept=".csv,text/csv"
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
  )
}
