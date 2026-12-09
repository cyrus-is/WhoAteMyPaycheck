const PRIVACY = 'https://privacy.claude.com/en/articles'

/** The API key guide's part on training: what Anthropic's policy says, how to check it, and why it matters. */
export function ApiKeyPrivacy() {
  return (
    <>
      <section className="hiw-section guide__key-point" id="training">
        <h2 className="hiw-title">Make sure your data isn&apos;t used for training</h2>
        <p>
          <strong>With an API key, training is off already.</strong> Anthropic&apos;s policy for its
          API and its other commercial products reads: &ldquo;By default, we will not use your inputs
          or outputs from our commercial products &hellip; to train our models.&rdquo; There&apos;s no
          setting to change.
        </p>
        <p>Three things can still put your data into training, and each is your choice:</p>
        <ul className="hiw-list">
          <li>
            <strong>Joining the Development Partner Program.</strong> It&apos;s the opt-in on the
            console&apos;s Privacy page, and you&apos;re only in it if an admin of your organization
            joined. It
            shares Claude Code sessions, not the requests WhoAteMyPaycheck makes, but there&apos;s no
            reason to join it for this. To check, open{' '}
            <a className="hiw-link" href="https://platform.claude.com/settings/privacy">Privacy</a> in the
            console&apos;s settings and look under <strong>Usage data and feedback</strong>:
            a <strong>Join</strong> button means you&apos;re not in it.
          </li>
          <li>
            <strong>Sending feedback.</strong> If you report feedback or a bug to Anthropic, it may
            train on the conversation the report is about. WhoAteMyPaycheck never sends feedback.
          </li>
          <li>
            <strong>Using the Claude app.</strong> Chats on claude.ai and in the Claude apps follow
            different rules from the API. If you ever paste statements or transactions into a chat,
            open <a className="hiw-link" href="https://claude.ai/settings/data-privacy-controls">Privacy</a>{' '}
            in the app&apos;s settings and turn off <strong>Help Improve our AI models</strong>. It
            covers chats from then on, not ones already used.
          </li>
        </ul>
        <p>
          Anthropic deletes API requests and replies within 30 days. A request flagged as breaking
          its usage policy can be kept for up to 2 years.
        </p>
      </section>

      <section className="hiw-section">
        <h2 className="hiw-title">Why it matters</h2>
        <p>
          One transaction looks harmless: a merchant and an amount. A year of them is a portrait of
          your life. They show where you live and shop, which doctors and pharmacies you see, where
          you worship, the causes you give to, and who you send money to.
        </p>
        <p>
          Data used to train a model can&apos;t be taken back out of it: turning sharing off later
          leaves it in the models already trained. And models can sometimes repeat what they were
          trained on. Shared data is also kept a long time: feedback for up to
          5 years, and data from the Development Partner Program for up to 2 years after you leave
          it.
        </p>
        <p>
          Anthropic&apos;s defaults for the API protect you, and checking them takes a minute. It&apos;s
          worth knowing rather than assuming.
        </p>
        <p className="hiw-note">
          Checked against Anthropic&apos;s pages on December 9, 2026:{' '}
          <a className="hiw-link" href={`${PRIVACY}/7996868-is-my-data-used-for-model-training`}>model training</a>,{' '}
          <a className="hiw-link" href={`${PRIVACY}/7996866-how-long-do-you-store-my-organization-s-data`}>how long data is kept</a>,{' '}
          <a className="hiw-link" href="https://support.claude.com/en/articles/11174108-about-the-development-partner-program">the Development Partner Program</a>{' '}
          and <a className="hiw-link" href={`${PRIVACY}/12109829-how-do-i-change-my-model-improvement-privacy-settings`}>the Claude app&apos;s setting</a>.
          Policies change, so these pages have the final word.
        </p>
      </section>
    </>
  )
}
