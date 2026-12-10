import { useEffect, useState } from 'react'
import { API_KEY_GUIDE_PATH } from '../lib/pages'

/** Screenshots of the example, each with what it shows for those who can't see it */
const SLIDES = [
  {
    src: '/images/auto-categorize.png',
    alt: 'What came in, went out and is left over, over a chart of income flowing into spending categories, with Housing opened into its parts',
    title: 'See where your money flows',
    desc: 'A Sankey diagram turns your CSV exports into an instant picture of income sources vs. spending categories.',
  },
  {
    src: '/images/imported-transactions.png',
    alt: 'The transactions: each with its date, store, category and amount',
    title: 'Auto-categorize in seconds',
    desc: 'Most transactions sort themselves as your files load. Pick a category for a store once, or let Claude sort the rest.',
  },
  {
    src: '/images/auto-budget.png',
    alt: 'A budget compared with what was spent, by income source and spending category',
    title: 'Build a budget from reality',
    desc: 'Generate a monthly budget from your actual spending patterns, then track against it next month.',
  },
  {
    src: '/images/us-tax-view.png',
    alt: 'Spending by tax area, with the deductible total and Export for CPA',
    title: 'Tax deductions',
    desc: 'Switch to Tax deductions to spot deductible expenses and export a CPA-ready CSV in one click.',
  },
  {
    src: '/images/essentials-view.png',
    alt: 'Spending as fixed essentials, variable essentials, easy cuts and discretionary, with Easy Cut opened',
    title: 'Needs and wants',
    desc: 'Needs and wants separates fixed commitments from variable and discretionary spending.',
  },
]

interface HowItWorksModalProps {
  open: boolean
  onClose: () => void
}

export function HowItWorksModal({ open, onClose }: HowItWorksModalProps) {
  const [slide, setSlide] = useState(0)

  // Close on Escape
  useEffect(() => {
    if (!open) return
    const handler = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [open, onClose])

  // Reset carousel when modal reopens
  const [shown, setShown] = useState(open)
  if (open !== shown) {
    setShown(open)
    if (open) setSlide(0)
  }

  if (!open) return null

  const prev = () => setSlide((s) => (s - 1 + SLIDES.length) % SLIDES.length)
  const next = () => setSlide((s) => (s + 1) % SLIDES.length)

  return (
    <div className="hiw-backdrop" onClick={onClose} role="dialog" aria-modal="true" aria-label="How WhoAteMyPaycheck works">
      <div className="hiw-modal" onClick={(e) => e.stopPropagation()}>
        <button className="hiw-close" onClick={onClose} aria-label="Close">✕</button>

        {/* Scrolls under the close button, which stays in the corner */}
        <div className="hiw-scroll">
          {/* Screenshot carousel */}
          <div className="hiw-carousel">
            <div className="hiw-carousel__img-wrap">
              <img
                key={slide}
                src={SLIDES[slide].src}
                alt={SLIDES[slide].alt}
                className="hiw-carousel__img"
              />
              <button className="hiw-carousel__arrow hiw-carousel__arrow--prev" onClick={prev} aria-label="Previous">‹</button>
              <button className="hiw-carousel__arrow hiw-carousel__arrow--next" onClick={next} aria-label="Next">›</button>
            </div>
            <div className="hiw-carousel__caption">
              <strong className="hiw-carousel__caption-title">{SLIDES[slide].title}</strong>
              <span className="hiw-carousel__caption-desc">{SLIDES[slide].desc}</span>
            </div>
            <div className="hiw-carousel__dots">
              {SLIDES.map((_, i) => (
                <button
                  key={i}
                  className={`hiw-carousel__dot${i === slide ? ' hiw-carousel__dot--active' : ''}`}
                  onClick={() => setSlide(i)}
                  aria-label={`Go to slide ${i + 1}`}
                />
              ))}
            </div>
          </div>

          <h2 className="hiw-title">We care about your privacy</h2>

          <section className="hiw-section">
            <h3 className="hiw-section-title">Your data never leaves your browser</h3>
            <p>
              This is a fully client-side app. Your CSV files are parsed locally in your browser — no
              upload, no server, no account. The only outbound request, made only when you ask for it,
              is to Anthropic's Claude API, and it sends only each store's name, the amount, and whether
              money went in or out (never account numbers, balances, or personal details). What you load is
              kept in this browser, on this device, for your next visit. In the files menu at the top,{' '}
              <strong>Forget this visit</strong> clears it, and keeps your corrections and budget;{' '}
              <strong>Forget my key</strong> forgets only your API key; <strong>Delete my data</strong>{' '}
              deletes everything the app keeps in this browser, your corrections, budget and API key
              included.
            </p>
          </section>

          <section className="hiw-section">
            <h3 className="hiw-section-title">Getting an Anthropic API key</h3>
            <p>
              You don&apos;t need one: the app sorts most transactions by itself, and you can pick a
              category for the rest. A key lets Claude sort them for you, and find tax deductions.
            </p>
            <ol className="hiw-steps">
              <li>
                Make one in Anthropic&apos;s console. <a className="hiw-link" href={API_KEY_GUIDE_PATH} target="_blank" rel="noopener">The step-by-step
                guide</a> also shows how to set a spend limit and check your data isn&apos;t used for training.
              </li>
              <li>Paste the key (it starts with <code>sk-ant-</code>) after <strong>I have a key</strong>: on the Sort screen, which <strong>Sort them</strong> opens, or in <strong>Tax deductions</strong>.</li>
              <li>The key is stored only in your browser: in session memory that disappears when you close the tab, or — if you check <strong>Remember my key</strong> — in this browser's local storage until you clear it.</li>
              <li>Save it somewhere you can find it later.</li>
            </ol>
            <p className="hiw-note">
              Categorizing a month of transactions typically costs a few cents. You only pay for what you use.
            </p>
          </section>

          <section className="hiw-section">
            <h3 className="hiw-section-title">How categorization works</h3>
            <p>
              The app sorts most transactions as your files load, from the store&apos;s name. What it
              can&apos;t shows as <em>Not sorted yet</em>. On the Sort screen, pick a category for each
              store, which applies to every purchase there, or choose <em>Sort the N with Claude</em>:
              the app sends batches of store names, amounts and whether money went in or out directly
              from your browser to Claude, which gives each transaction a category and subcategory.
              Claude&apos;s answers are cached for the tab, so anything already seen isn&apos;t sent again.
            </p>
          </section>

          <section className="hiw-section">
            <h3 className="hiw-section-title">What we don't do</h3>
            <ul className="hiw-list">
              <li>No analytics or tracking — there is no telemetry.</li>
              <li>No login or account required.</li>
              <li>No data stored on any server we control.</li>
              <li>No bank credentials — you export CSVs yourself.</li>
            </ul>
          </section>

          <section className="hiw-section">
            <h3 className="hiw-section-title">Public code &amp; self-hosting</h3>
            <p>
              WhoAteMyPaycheck&apos;s code is public, under the Business Source License 1.1, in the{' '}
              <a
                href="https://github.com/cyrus-is/WhoAteMyPaycheck"
                target="_blank"
                rel="noopener noreferrer"
                className="hiw-link"
              >
                cyrus-is/WhoAteMyPaycheck
              </a>{' '}
              repository on GitHub. You can use it and host it for yourself; a public hosted service
              needs the author&apos;s permission. Because it&apos;s a static site with no backend, you can
              self-host your own instance in minutes:
            </p>
            <ol className="hiw-steps">
              <li>Clone the repo and run <code>npm install && npm run build</code>.</li>
              <li>Deploy the <code>dist/</code> folder to any static host — S3, Vercel, Cloudflare Pages, etc.</li>
              <li>Your instance only ever calls the Anthropic API with the key you provide.</li>
            </ol>
          </section>

          <button className="hiw-cta" onClick={onClose}>Got it</button>
        </div>
      </div>
    </div>
  )
}
