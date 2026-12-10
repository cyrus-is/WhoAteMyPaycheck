import { useRef } from 'react'
import type { ChangeEvent, ReactNode } from 'react'

interface FilePickerButtonProps {
  /** The files chosen, all of them: the page sorts out which load, as it does for a drop (lib/droppedFiles.ts) */
  onFiles: (files: File[]) => void
  disabled: boolean
  className: string
  /** Its name, when the words it shows don't say it whole (one word of it on a phone) */
  label?: string
  children: ReactNode
}

/** A button that opens the browser's file picker, for bank and card files */
export function FilePickerButton({ onFiles, disabled, className, label, children }: FilePickerButtonProps) {
  const input = useRef<HTMLInputElement>(null)

  function handleChosen(e: ChangeEvent<HTMLInputElement>) {
    onFiles(Array.from(e.target.files ?? []))
    // Emptied, so the same file can be chosen again
    e.target.value = ''
  }

  return (
    <>
      <button type="button" className={className} onClick={() => input.current?.click()} disabled={disabled} aria-label={label}>
        {children}
      </button>
      <input ref={input} type="file" accept=".csv,.tsv,.txt,text/*" multiple hidden onChange={handleChosen} />
    </>
  )
}
