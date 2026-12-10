/**
 * Fetches the shipped sample dataset (docs/product-review-fable.md §5 PR-3) as a File so
 * it can flow through the exact same handleFiles pipeline as a user-dropped CSV — no
 * parallel parsing path — with the answers that come with it (lib/exampleAnswers.ts).
 */
const SAMPLE_FOLDER = `${import.meta.env.BASE_URL}samples/sfbay-mid-career-tech-couple`
export const DEMO_SAMPLE_PATH = `${SAMPLE_FOLDER}/checking.csv`
export const DEMO_ANSWERS_PATH = `${SAMPLE_FOLDER}/answers.json`
// Deliberately not "checking.csv", a common name for a user's own export, so the demo's file
// can't be mistaken for one.
const DEMO_SAMPLE_NAME = 'sample-sfbay-tech-couple-checking.csv'

/** The example's file, and its answers as the JSON holds them: both, or it throws */
export async function fetchExample(): Promise<{ file: File; answers: unknown }> {
  const [csv, json] = await Promise.all([fetchText(DEMO_SAMPLE_PATH), fetchText(DEMO_ANSWERS_PATH)])
  let answers: unknown
  try {
    answers = JSON.parse(json)
  } catch {
    throw new Error('Failed to load sample data (unexpected response)')
  }
  return { file: new File([csv], DEMO_SAMPLE_NAME, { type: 'text/csv' }), answers }
}

async function fetchText(path: string): Promise<string> {
  const res = await fetch(path)
  if (!res.ok) {
    throw new Error(`Failed to load sample data (${res.status})`)
  }
  const contentType = res.headers.get('content-type') ?? ''
  const text = await res.text()
  // Guards against a static-host SPA fallback returning 200 + index.html for a missing
  // sample path — res.ok would otherwise pass and hand HTML to the CSV parser.
  if (contentType.includes('text/html') || text.trimStart().startsWith('<')) {
    throw new Error('Failed to load sample data (unexpected response)')
  }
  return text
}
