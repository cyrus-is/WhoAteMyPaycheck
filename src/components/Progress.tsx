export interface ProgressProps {
  /** What's being done: "Sorting", "Looking for deductions" */
  label: string
  done: number
  total: number
  onCancel: () => void
  /** The Cancel button's name, for what it stops */
  cancelName: string
  /** The tax lens's color, rather than sorting's */
  tone?: 'tax'
}

/** How far a run of Claude has got, with a button to stop it */
export function Progress({ label, done, total, onCancel, cancelName, tone }: ProgressProps) {
  const percent = total > 0 ? Math.round((done / total) * 100) : 0
  return (
    <div className="progress-bar-wrap">
      <div className={`progress-bar${tone === 'tax' ? ' progress-bar--tax' : ''}`} style={{ width: `${percent}%` }} />
      <span className="progress-label" role="status">
        {label}… {done}/{total}
      </span>
      <button className="progress-cancel" onClick={onCancel} aria-label={cancelName}>
        Cancel
      </button>
    </div>
  )
}
