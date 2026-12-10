const STEPS = [
  {
    title: 'Download',
    text: 'On each bank and card website, find Download or Export on the activity page and choose CSV.',
  },
  {
    title: 'Add them here',
    text: 'All of them at once. Checking, savings and cards together show the whole picture.',
  },
  {
    title: 'See where it went',
    text: "Your spending by category. Fix anything sorted wrong and it's remembered next time.",
  },
]

/** The welcome's three steps, from the bank's website to the chart */
export function WelcomeSteps() {
  return (
    <ol className="welcome__steps">
      {STEPS.map((step, i) => (
        <li key={step.title} className="welcome__step">
          {/* The list numbers them for screen readers */}
          <span className="welcome__step-number" aria-hidden="true">{i + 1}</span>
          <div className="welcome__step-text">
            <p className="welcome__step-title">{step.title}</p>
            <p className="welcome__step-desc">{step.text}</p>
          </div>
        </li>
      ))}
    </ol>
  )
}
