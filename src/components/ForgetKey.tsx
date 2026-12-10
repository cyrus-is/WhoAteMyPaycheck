import { useEffect, useRef, useState } from 'react'

/** The Claude API key kept in this browser (lib/apiKey.ts), as the files menu offers to forget it */
export interface KeptKey {
  /** Kept in localStorage for later visits ("Remember my key"), not only for this tab */
  remembered: boolean
  forget: () => void
}

interface ForgetKeyProps {
  /** The key kept, or null with none */
  kept: KeptKey | null
}

/**
 * Forget my key, at the foot of the files menu: whether the key is kept for this tab or remembered
 * in this browser, and the button that forgets it, and only it. Once it's forgotten, it says so in
 * the button's place, and the focus goes there
 */
export function ForgetKey({ kept }: ForgetKeyProps) {
  const [forgotten, setForgotten] = useState(false)
  // A key given again after there was none, on Claude's card, is offered again
  const [had, setHad] = useState(kept !== null)
  if ((kept !== null) !== had) {
    setHad(kept !== null)
    if (kept !== null) setForgotten(false)
  }
  const said = useRef<HTMLParagraphElement>(null)
  useEffect(() => {
    if (forgotten) said.current?.focus()
  }, [forgotten])

  if (forgotten) {
    return <p className="files-menu__keep files-menu__key" role="status" ref={said} tabIndex={-1}>Your Claude key is forgotten.</p>
  }
  if (!kept) return null
  return (
    <>
      <p className="files-menu__keep files-menu__key">
        {kept.remembered ? 'Your Claude key is kept in this browser.' : 'Your Claude key is kept in this browser for this tab.'}
      </p>
      <button type="button" className="files-menu__away" onClick={() => { kept.forget(); setForgotten(true) }}>Forget my key</button>
    </>
  )
}
