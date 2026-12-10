import { useEffect, useId, useRef, useState } from 'react'

interface DeleteDataProps {
  /** Deletes everything the app keeps in this browser, and reloads the page (hooks/useDeleteData.ts) */
  onDelete: () => Promise<void>
}

/**
 * Delete my data, at the foot of the files menu: one confirmation that says everything it deletes,
 * then the page reloads with nothing. Forget this visit, beside it, clears only the visit.
 */
export function DeleteData({ onDelete }: DeleteDataProps) {
  const [asking, setAsking] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const title = useId()
  const heading = useRef<HTMLHeadingElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  // The focus goes to the question when it's asked, and back to the button when it's put away
  const asked = useRef(false)
  useEffect(() => {
    if (asking) heading.current?.focus()
    else if (asked.current) button.current?.focus()
    asked.current = asking
  }, [asking])

  const confirm = async () => {
    setDeleting(true)
    await onDelete()
    // Only when the browser refused: the page reloads otherwise
    setDeleting(false)
  }

  if (!asking) {
    return (
      <button type="button" ref={button} className="files-menu__forget" onClick={() => setAsking(true)}>
        Delete my data
      </button>
    )
  }
  return (
    <div className="delete-data" role="group" aria-labelledby={title}>
      <h3 className="delete-data__title" id={title} ref={heading} tabIndex={-1}>Delete my data?</h3>
      <p>Everything this app keeps in this browser is deleted:</p>
      <ul className="delete-data__list">
        <li>your files, with the names and tax picks you gave them</li>
        <li>your category corrections</li>
        <li>your budget</li>
        <li>the categories you hid from the chart</li>
        <li>the answers Claude gave, kept until you close the tab</li>
        <li>your Claude API key, whether remembered or for this tab only</li>
      </ul>
      <p>Other tabs open on this app reload empty. This can&apos;t be undone.</p>
      <div className="delete-data__actions">
        <button type="button" className="delete-data__yes" onClick={confirm} disabled={deleting}>
          {deleting ? 'Deleting…' : 'Delete everything'}
        </button>
        <button type="button" className="files-menu__away" onClick={() => setAsking(false)} disabled={deleting}>
          Cancel
        </button>
      </div>
    </div>
  )
}
