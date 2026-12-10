import { useRef } from 'react'
import type { ChangeEvent, ReactNode, RefObject } from 'react'
import { BANK_FILES_GUIDE_PATH } from '../lib/pages'
import { WelcomeSteps } from './WelcomeSteps'
import { DeleteData } from './DeleteData'

interface WelcomeProps {
  /** The files chosen, all of them: the page sorts out which load, as it does for a drop (lib/droppedFiles.ts) */
  onFiles: (files: File[]) => void
  /** Loads the sample data */
  onExample: () => void
  /** Whether to offer the example: not while a file is loaded, as putting the example away would remove it */
  offerExample: boolean
  exampleLoading: boolean
  /** Files are being dragged over the page, which takes a drop anywhere (usePageDrop) */
  dragging: boolean
  /** Files are being read: none can be added until they are */
  busy: boolean
  onHowItWorks: () => void
  /** Given the Choose button the screen shows, of the two, for the focus to go to (useFocusOnArrival) */
  chooseRef: RefObject<HTMLButtonElement | null>
  /** What came of the files added, under the box: a message, or a file that couldn't be read */
  children?: ReactNode
  /** Delete my data, offered while this browser keeps something from an earlier visit (a forgotten
   *  visit's corrections, budget, hidden categories or key): false if nothing could be deleted */
  onDelete?: () => Promise<boolean>
}

/**
 * The page before any files are added: what the app does, the box to add them, and the example.
 * Both versions of some words are in the page, and the stylesheet shows one: welcome__wide or
 * welcome__narrow by the screen's width, and welcome__computer or welcome__phone on a phone, a
 * narrow screen with a touch screen. A narrow window on a computer gets the narrow layout and the
 * computer's words
 */
export function Welcome({
  onFiles, onExample, offerExample, exampleLoading, dragging, busy, onHowItWorks, chooseRef, children, onDelete,
}: WelcomeProps) {
  const inputRef = useRef<HTMLInputElement>(null)
  const choose = () => inputRef.current?.click()
  // The stylesheet hides one of the two by the screen's width
  const shown = (button: HTMLButtonElement | null) => {
    if (button && getComputedStyle(button).display !== 'none') chooseRef.current = button
  }

  function handleChosen(e: ChangeEvent<HTMLInputElement>) {
    onFiles(Array.from(e.target.files ?? []))
    // Emptied, so the same file can be chosen again
    e.target.value = ''
  }

  return (
    <>
      <header className="welcome__bar">
        <span className="welcome__brand">
          <img className="welcome__logo" src="/favicon.svg" alt="" width={36} height={36} />
          WhoAteMyPaycheck
        </span>
        <button className="welcome__hiw" onClick={onHowItWorks}>How it works</button>
      </header>

      <main className="welcome">
        <div className="welcome__hero">
          <h1>See where your paycheck went</h1>
          <p>
            Add the spending files you download from your bank and card websites.{' '}
            <span className="welcome__computer">They&apos;re read right here in your browser: they aren&apos;t uploaded, and there&apos;s no account to make.</span>
            <span className="welcome__phone">They&apos;re read right here on your phone: they aren&apos;t uploaded, and there&apos;s no account.</span>
          </p>
        </div>

        <div className="welcome__add">
          <div className={`welcome__box${dragging ? ' welcome__box--dragging' : ''}`}>
            <svg className="welcome__icon" width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="currentColor"
              strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
              <path d="M14 3v5h5" />
              <path d="M12 17v-6" />
              <path d="M9.5 13.5 12 11l2.5 2.5" />
            </svg>
            <p className="welcome__box-title welcome__wide">Drop your bank and card files here</p>
            <button className="welcome__choose welcome__narrow" ref={shown} onClick={choose} disabled={busy}>Choose your bank files</button>
            <p className="welcome__box-note welcome__wide">The CSV files, not the PDF statements. Any bank or card; add several at once.</p>
            <p className="welcome__box-note welcome__narrow">The CSV files, not the PDF statements. Pick several at once.</p>
            <button className="welcome__choose welcome__wide" ref={shown} onClick={choose} disabled={busy}>Choose files</button>
            <input ref={inputRef} type="file" accept=".csv,.tsv,.txt,text/*" multiple hidden onChange={handleChosen} />
          </div>

          <div className="welcome__more">
            {offerExample && (
              <button className="welcome__example" onClick={onExample} disabled={busy}>
                {exampleLoading ? 'Loading the example…' : 'Show me an example first'}
              </button>
            )}
            <a className="hiw-link welcome__guide" href={BANK_FILES_GUIDE_PATH} target="_blank" rel="noopener">
              How to download these files from your bank
            </a>
          </div>
        </div>

        {/* Empty, it takes no room: the rules hide it */}
        <div className="welcome__notices">{children}</div>

        <WelcomeSteps />

        <div className="welcome__privacy">
          <svg className="welcome__lock" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor"
            strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <rect x="4" y="11" width="16" height="10" rx="2" />
            <path d="M8 11V7a4 4 0 0 1 8 0v4" />
          </svg>
          <div className="welcome__privacy-text">
            {/* True to what lib/categorize.ts and lib/lenses/tax-us.ts send Claude, and only when asked */}
            <p>
              <strong>
                Your files stay on this <span className="welcome__computer">computer</span><span className="welcome__phone">phone</span>.
              </strong>{' '}
              <span className="welcome__wide">
                WhoAteMyPaycheck runs entirely in your browser. There&apos;s no account and no tracking, and your files are never uploaded.{' '}
              </span>
              <span className="welcome__narrow">No account and no tracking. </span>
              If you ask Claude to sort your spending, it sees only each store&apos;s name, the amount, and whether
              money went in or out. The code is public, so anyone can check.
              <span className="welcome__wide">
                {' '}<button className="welcome__link" onClick={onHowItWorks}>How it works</button>
              </span>
            </p>
            {onDelete && <DeleteData onDelete={onDelete} buttonClass="welcome__link welcome__delete" />}
          </div>
        </div>
      </main>
    </>
  )
}
