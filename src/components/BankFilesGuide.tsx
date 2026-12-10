import { BANK_FILE_STEPS } from '../lib/bankFileSteps'

/** A page on downloading a CSV of each account and card from the bank's website, to drop into the app. */
export function BankFilesGuide() {
  return (
    <div className="app">
      <header className="app-header">
        <a href="/" className="app-header__logo" aria-label="WhoAteMyPaycheck">
          <img src="/favicon.svg" alt="" width={56} height={56} />
        </a>
        <div className="app-header__text">
          <h1>How to download your bank and card files</h1>
          <p className="tagline">A few minutes on your bank&apos;s website for each account and card.</p>
        </div>
        <a className="app-header__hiw-btn" href="/">Back to the app</a>
      </header>

      <main className="guide">
        <section className="hiw-section">
          <h2 className="hiw-title">What you need</h2>
          <p>
            A <strong>CSV file</strong> from each account and card you use: checking, savings, and
            every credit card.
          </p>
          <p>
            <strong>Not the PDF statement.</strong> A CSV file opens as a spreadsheet, one transaction
            to a row. The PDF looks like the paper statement, and WhoAteMyPaycheck can&apos;t read it.
          </p>
          <p>
            Choose the last 3 months to start, or a year for the full picture. Choose the same dates
            for every account and card. If one of them keeps less history (some cards only go back 90
            days), use its dates for all of them.
          </p>
        </section>

        <section className="hiw-section">
          <h2 className="hiw-title">The steps, at almost any bank</h2>
          <ol className="hiw-steps">
            <li>
              Sign in on your bank&apos;s website, on a computer. Most banking apps on phones
              can&apos;t download these files.
            </li>
            <li>Open the account.</li>
            <li>
              Near the list of transactions, look for <strong>Download</strong>,{' '}
              <strong>Export</strong>, or a download icon.
            </li>
            <li>
              Choose <strong>CSV</strong>. It&apos;s sometimes called <strong>Spreadsheet</strong> or{' '}
              <strong>Excel (CSV)</strong>. Not QFX, QBO, OFX or PDF.
            </li>
            <li>Choose the dates.</li>
            <li>Download the file.</li>
            <li>Do the same for each account and card.</li>
          </ol>
        </section>

        <section className="hiw-section">
          <h2 className="hiw-title">At a few large banks and card issuers</h2>
          <ul className="hiw-list">
            {BANK_FILE_STEPS.map((bank) => (
              <li key={bank.name}>
                <strong>{bank.name}.</strong> {bank.steps}
              </li>
            ))}
          </ul>
          <p className="hiw-note">
            Bank websites change. If a label is different, look for Download or Export.
          </p>
        </section>

        <section className="hiw-section">
          <h2 className="hiw-title">If you can&apos;t find it</h2>
          <p>
            Search your bank&apos;s help pages for &ldquo;download transactions&rdquo;, or ask the bank.
            A few small banks only offer PDF or QFX files, and WhoAteMyPaycheck can&apos;t read those
            yet.
          </p>
        </section>

        <section className="hiw-section">
          <h2 className="hiw-title">Your files stay with you</h2>
          <p>The files stay on your computer. WhoAteMyPaycheck reads them in your browser.</p>
        </section>

        <section className="hiw-section">
          <p>
            Once you have your files, go back to the WhoAteMyPaycheck tab you came from and drop them
            in. If it&apos;s closed, <a className="hiw-link" href="/">open the app</a>.
          </p>
        </section>
      </main>
    </div>
  )
}
