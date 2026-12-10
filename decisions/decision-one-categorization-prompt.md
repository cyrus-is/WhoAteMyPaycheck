---
title: One categorization prompt, and saved visits that outlive the modes
status: accepted
date: 2026-12-09
summary: Claude always sorts with the fixed subcategory list (what was Detailed mode). Simple mode is gone. Saved visits still write the old mode fields, as Detailed, so an older version can open them; a record with or without them opens.
---

## Context

Categorization had two modes. Simple let Claude make up its own subcategories, and Detailed
gave it a fixed list per category (`lib/taxonomy.ts`). The mode was a choice on the page, part
of the categorization cache key, and kept with the saved visit, with the mode the rows were last
sorted in, so the page could offer to sort them again after a switch.

Since the chart opens a category into its subcategories, only a fixed list draws a useful chart:
Simple's free-form names split one kind of spending across many parts ("Coffee", "Coffee Shop",
"Cafe"). The redesign removes the choice.

The saved visit is IndexedDB data on users' devices (`lib/savedVisit.ts`, FORMAT 1). Records
written by earlier versions hold `categorizationMode` and `lastCategorizedMode`, as `simple`,
`detailed` or `null`; very old ones hold neither.

## Decision

- Claude always gets one prompt, Detailed's, with the fixed subcategory list. Every answer is
  clamped to that list (`normalizeSubcategory`), whatever Claude replies.
- The categorization cache keeps the `detailed|` prefix it had, so answers already cached in the
  tab are reused. Entries under `simple|` are ignored.
- A saved visit's reader ignores the mode fields: a record with Simple, Detailed or no mode opens
  the same way, and its rows are not sent to Claude again.
- The writer still writes `categorizationMode: 'detailed'` and `lastCategorizedMode: null`, and
  FORMAT stays 1, so a tab still running an older version reads the record as it always did.
- Rows sorted in Simple mode keep their subcategories. The chart shows a subcategory not in the
  list as its category's own part.

## Rationale

Keeping FORMAT at 1 and the fields in place costs two constant fields per record. A new format
number would make every older tab, and any rollback, refuse visits written by the new version.
Ignoring the fields on read means no migration runs over users' data, and none can fail halfway.

Re-asking Claude about rows sorted in Simple mode would cost users money for a change they didn't
ask for, so their answers are kept as they are.

## Consequences

- The two mode fields stay in every record until a later format change drops them on purpose.
- Old Simple-mode subcategories show until those rows are sorted again (by a new file, or a
  correction). Nothing re-sorts them automatically.
- Tests: `savedVisit.test.ts` opens records in Simple, in Detailed and with no mode, and checks
  what is written; `useCategorization.test.ts` checks such visits aren't sent to Claude.
