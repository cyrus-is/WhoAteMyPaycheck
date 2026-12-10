import { ApiKeyPrivacy } from './ApiKeyPrivacy'

const CONSOLE = 'https://platform.claude.com'

/** A page on making a Claude API key for the app, and keeping what it sends out of training. */
export function ApiKeyGuide() {
  return (
    <div className="app">
      <header className="app-header">
        <a href="/" className="app-header__logo" aria-label="WhoAteMyPaycheck">
          <img src="/favicon.svg" alt="" width={56} height={56} />
        </a>
        <div className="app-header__text">
          <h1>Get a Claude API key</h1>
          <p className="tagline">A few minutes in Anthropic&apos;s console, and how to check your data isn&apos;t used for training.</p>
        </div>
        <a className="app-header__hiw-btn" href="/">Back to the app</a>
      </header>

      <main className="guide">
        <section className="hiw-section">
          <p>
            WhoAteMyPaycheck sorts most transactions by itself. If you like, it can ask Claude,
            Anthropic&apos;s AI model, to sort the rest into categories and to find tax deductions.
            Your browser sends each request straight to Anthropic with your own API key,
            which is how Anthropic knows who is asking and whom to bill. There&apos;s no
            WhoAteMyPaycheck server in between, and we never see the key.
          </p>
          <p>
            A request holds each transaction&apos;s description, its amount, and whether money came in
            or went out. Never account numbers, balances or your files.
          </p>
          <p>
            <strong>Anthropic doesn&apos;t train its models on what you send with an API key</strong>,
            unless you choose to share it. <a className="hiw-link" href="#training">Here&apos;s how
            to make sure.</a>
          </p>
        </section>

        <section className="hiw-section">
          <h2 className="hiw-title">Make an account and add credits</h2>
          <ol className="hiw-steps">
            <li>
              Go to <a className="hiw-link" href={CONSOLE}>platform.claude.com</a>, Anthropic&apos;s
              console for developers, and sign in or create an account.
            </li>
            <li>
              Open <a className="hiw-link" href={`${CONSOLE}/settings/billing`}>Billing</a> and
              choose <strong>Buy credits</strong>. A small amount goes a long way: categorizing costs
              roughly $0.30 to $0.40 per 1,000 transactions. Credits expire a year after you buy them
              and aren&apos;t refundable.
            </li>
          </ol>
        </section>

        <section className="hiw-section">
          <h2 className="hiw-title">Set a spend limit</h2>
          <p>Optional, but it means a mistake can never run up a bill.</p>
          <ol className="hiw-steps">
            <li>Open <a className="hiw-link" href={`${CONSOLE}/spending/spend-limits`}>Spend limits</a>.</li>
            <li>
              Next to <strong>Monthly spend limit</strong>, choose <strong>Set limit</strong> and
              enter an amount, such as $5. Once you reach it, Anthropic turns further requests away.
            </li>
          </ol>
        </section>

        <section className="hiw-section">
          <h2 className="hiw-title">Create the key</h2>
          <ol className="hiw-steps">
            <li>
              Open <a className="hiw-link" href={`${CONSOLE}/keys/api-keys`}>API keys</a> and
              choose <strong>Create key</strong>. If you&apos;re asked where you&apos;ll use it,
              choose <strong>Somewhere else</strong>.
            </li>
            <li>Name it WhoAteMyPaycheck, so you&apos;ll recognize it later.</li>
            <li>
              Under <strong>Expires</strong>, choose how long it should work. 30 days is plenty for a
              look at your spending, and you can always make another.
            </li>
            <li>Copy the key, which starts with <code>sk-ant-</code>. The console shows it only once.</li>
            <li>
              In <a className="hiw-link" href="/">WhoAteMyPaycheck</a>, once your files are added,
              choose <strong>Sort them</strong>, then <strong>I have a key</strong>. Paste the key and
              choose <strong>Save key</strong>. <strong>Tax deductions</strong> asks for it the same way.
              It&apos;s kept in that tab until you close it, or in your browser until you clear it if
              you tick <strong>Remember my key</strong>.
            </li>
          </ol>
        </section>

        <ApiKeyPrivacy />

        <section className="hiw-section">
          <h2 className="hiw-title">When you&apos;re done</h2>
          <ol className="hiw-steps">
            <li>
              In WhoAteMyPaycheck, choose <strong>Forget my key</strong> on Claude&apos;s card, on the Sort
              screen or in <strong>Tax deductions</strong>. Clearing this site&apos;s data in your browser removes it too.
            </li>
            <li>
              On the console&apos;s <a className="hiw-link" href={`${CONSOLE}/keys/api-keys`}>API keys</a>{' '}
              page, <strong>Disable</strong> the key, which you can turn back on later,
              or <strong>Delete</strong> it for good.
            </li>
          </ol>
        </section>
      </main>
    </div>
  )
}
