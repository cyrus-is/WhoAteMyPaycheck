/**
 * Bundle-size gate, run in CI (.github/workflows/ci.yml). It began as the shipped merchant
 * dictionary's acceptance check (docs/classification-improvement-fable.md §4 PR-7):
 *
 *   - the merchantDict.generated.json chunk must be <= 90 KB gzipped
 *   - the Anthropic SDK must not ship in the entry chunk: it loads with the first Claude call
 *   - the initial (entry) bundle may grow by at most a small epsilon over the recorded
 *     baseline. The baseline is a ratchet: a change that means to grow the first-load bundle
 *     raises BASELINE_ENTRY_GZIP_BYTES in the same commit and says why
 *
 * Runs a real production build via Vite's JS API (no new dependency — vite is already a
 * devDependency) and inspects the Rollup output directly, rather than pattern-matching
 * filenames, so chunk identification survives hash/naming changes.
 *
 *   npx vite-node scripts/check-bundle-size.ts
 */
import { build } from 'vite'
import { gzipSync } from 'node:zlib'
import type { Rolldown } from 'vite'

const MAX_DICT_CHUNK_GZIP_BYTES = 90 * 1024

// Measured by this script in CI (ubuntu-latest, Node 22) on main at c09d41d (2026-12-09), via
// the exact same zlib.gzipSync(...) call it uses below — not Vite's own CLI-reported "kB" figure,
// which rounds and uses decimal (1000-byte) kilobytes, not binary bytes. CI is the gate, so take
// the figure from a CI run: the same chunk gzips about 340 B smaller on macOS. (The first
// baseline, 130455, was measured before PR-7; features since grew the entry past its epsilon
// while the gate wasn't run in CI.) The epsilon absorbs small changes, so not every commit has
// to touch this number. Raised from 133174 for saving between visits (#43): lib/savedVisit.ts,
// hooks/useSaveVisit.ts, lib/ids.ts and the Forget note load with the page, since the visit is
// read before the first render. Raised from 135672 for React 19.3.1, whose runtime adds about
// 8.7 KB gzipped to the entry (measured by building with React 19.2.8 and 19.3.1, nothing else
// changed). Lowered from 144765 for Vite 8: Rolldown's output gzips about 5 KB smaller. Raised
// from 139580 for the chart's phone layout: hooks/useElementWidth.ts, lib/sankeyColumns.ts and
// components/sankeyLabels.ts draw the chart, which loads with the page, adding about 0.8 KB; the
// other 1.4 KB came from changes since that each stayed within the epsilon. Raised from 141827
// for the welcome screen: components/Welcome.tsx and WelcomeSteps.tsx are the first thing the
// page shows, so they load with it, adding about 1.2 KB; the other 1.4 KB came from changes since
// that each stayed within the epsilon. 144818 is CI's measurement of that change (#86). Raised
// from 144818 for opening a category in the chart: the subcategory list (lib/taxonomy.ts) loads
// with the chart that opens a category into it, with the chart's code to open and close one,
// adding about 1.2 KB. Measured on macOS on top of #86 (145718 B), plus the 340 B above. Raised
// from 146058 for the files menu's checks and Delete my data: lib/fileCoverage.ts (the months an
// account misses, the cards it pays that aren't loaded) counts toward the files button's "N to
// check", and hooks/useDeleteData.ts listens in every tab for another tab deleting, so both load
// with the page, adding about 1 KB. Measured on macOS on top of #89 (148275 B), plus the 340 B
// above. Raised from 148615 for the files menu, which loads with the page again rather than on its
// first click: in a tab left open across a deploy, a lazy chunk is gone from the server, and the
// menu holds Remove, Forget this visit, Forget my key and Delete my data, which must always work.
// With it, the welcome screen's Delete my data and the menu's Whose. Measured on macOS (150514 B),
// plus the 340 B above. Raised from 150854 for the transactions table as drawn and the phone's list:
// lib/tableRows.ts and the table's row components, and lib/categoryRows.ts with the list
// (CategoryList.tsx, ResultsView.tsx) that a phone shows in the chart's place, load with the page,
// adding about 1.7 KB. Measured on macOS (152683 B), plus 259 B: main at ce17414 measured
// 150938 B on macOS and 151197 B in CI.
const BASELINE_ENTRY_GZIP_BYTES = 152942
const MAX_ENTRY_GZIP_GROWTH_BYTES = 2048

function kb(bytes: number): string {
  return `${(bytes / 1024).toFixed(2)} KB`
}

async function main(): Promise<void> {
  // vite-node's own dev-oriented runtime sets NODE_ENV=development before this script runs,
  // which Vite's define plugin honors over the `mode` build option below — without this,
  // React ships its dev build (extra warnings/checks), badly inflating the measured
  // entry-chunk size relative to a real `vite build` CLI run.
  process.env.NODE_ENV = 'production'
  // Measured in memory, not written: CI's dist/ is the build it deploys, made with its own SITE_URL
  const result = await build({ logLevel: 'silent', mode: 'production', build: { write: false } })
  const output = (Array.isArray(result) ? result[0] : result) as Rolldown.RolldownOutput
  const chunks = output.output.filter((o): o is Rolldown.OutputChunk => o.type === 'chunk')

  const dictChunk = chunks.find((c) => c.moduleIds.some((id) => id.includes('merchantDict.generated.json')))
  if (!dictChunk) {
    throw new Error(
      'merchant dictionary chunk not found in build output — check the dynamic import in src/lib/merchantDict.ts',
    )
  }
  const dictGzipBytes = gzipSync(Buffer.from(dictChunk.code, 'utf8')).length
  console.log(`merchant dictionary chunk (${dictChunk.fileName}): ${kb(dictGzipBytes)} gzipped`)
  if (dictGzipBytes > MAX_DICT_CHUNK_GZIP_BYTES) {
    throw new Error(
      `merchant dictionary chunk is ${kb(dictGzipBytes)} gzipped, exceeds the ${kb(MAX_DICT_CHUNK_GZIP_BYTES)} budget (docs/classification-improvement-fable.md §4 PR-7)`,
    )
  }

  const entryChunk = chunks.find((c) => c.isEntry)
  if (!entryChunk) {
    throw new Error('no entry chunk found in build output')
  }
  const sdkModules = entryChunk.moduleIds.filter((id) => id.includes('/node_modules/@anthropic-ai/sdk/'))
  if (sdkModules.length > 0) {
    throw new Error(
      `the entry chunk includes the Anthropic SDK (${sdkModules.length} modules): something imports it statically. It must load with the first Claude call (lib/categorize.ts, lib/lenses/tax-us.ts)`,
    )
  }

  const entryGzipBytes = gzipSync(Buffer.from(entryChunk.code, 'utf8')).length
  console.log(`entry chunk (${entryChunk.fileName}): ${kb(entryGzipBytes)} (${entryGzipBytes} B) gzipped (baseline ${kb(BASELINE_ENTRY_GZIP_BYTES)})`)
  const growth = entryGzipBytes - BASELINE_ENTRY_GZIP_BYTES
  if (growth > MAX_ENTRY_GZIP_GROWTH_BYTES) {
    throw new Error(
      `entry chunk grew by ${kb(growth)} (baseline ${kb(BASELINE_ENTRY_GZIP_BYTES)} -> ${kb(entryGzipBytes)}), exceeds the ${kb(MAX_ENTRY_GZIP_GROWTH_BYTES)} epsilon. If the growth is intended, raise BASELINE_ENTRY_GZIP_BYTES in scripts/check-bundle-size.ts in the same change and say why; otherwise find what moved into the first-load bundle (the merchant dictionary and the Anthropic SDK must stay lazy chunks)`,
    )
  }

  console.log('\nBundle-size gate passed: dictionary chunk within budget, SDK lazy, entry chunk within its allowance.')
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err)
  process.exit(1)
})
