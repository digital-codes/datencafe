# Tasks: improve-pdf-table-and-datainfo-stats

## 1. DataInfo describe statistics

- [x] 1.1 In `src/classes/DataInfo.ts` (~ lines 88-103): change `statLabels` to
  `["count", "mean", "std", "median", "min", "max", "10%", "25%", "75%", "90%"]`
  and reorder/extend the per-column value array to
  `count, mean, std, quantile(sorted, 0.5), min, max, quantile(sorted, 0.1),
  quantile(sorted, 0.25), quantile(sorted, 0.75), quantile(sorted, 0.9)` in
  matching order.
  Verify: existing DataInfo-flow unit test green with new labels; non-numeric
  columns show NaN rows via the existing statLabels fallback (no extra code).
  → Verified: new tests/dataInfo.test.ts (2 tests: numeric fixture values,
  string NaN rows) green.

## 2. Print table styling

- [x] 2.1 In `src/views/PrintPage.vue`, add print-document styles scoped to the
  story content for copied table markup: `.content .dcDataTable`
  (border-collapse, width), `th`/`td` (1px solid light border, ~6-8px padding,
  left-aligned text), distinct header row (background fill similar to
  DanfoPlot.vue's light look, bold) — hardcoded light-palette values, no
  `--dc-*` tokens. Verify: headless print replica of a story with a table
  display shows bordered/header'd table in the print DOM screenshot.
  → Verified: specimen run (task 4.2) — after-6.png shows the bordered,
  header-shaded table in the printed PDF.

- [x] 2.2 Keep the existing 10-row clip and note behavior unchanged in
  `WorkFlow.vue htmlDocs()` (no expected change; confirm `clipTableRows` test
  suite `tests/edgePeek.test.ts` still passes).
  → Verified: tests/edgePeek.test.ts green (clip semantics untouched).

## 3. Tests

- [x] 3.1 Update/extend the describe-stats test (tests/data-engine.test.ts or a
  focused DataInfo test): assert row labels `count, mean, std, median, min,
  max, 10%, 25%, 75%, 90%` and values on a small numeric fixture (median =
  old 50% value; 10%/90% match linear-interpolation quantile of the
  sorted values); string-column rows all NaN.
  Verify: `npx vitest run` for that file.
  → Done: tests/dataInfo.test.ts instantiates DataInfo, asserts label order and
  interpolated values on [5,1,3,2].

- [x] 3.2 Add/extend a print-replica or unit check that the print context
  renders the table with header row styling (e.g. a small component test on
  PrintPage.vue that the print stylesheet scopes `.dcDataTable` under
  `.content` only). Verify: test green; no on-screen table CSS regression
  (DanfoPlot scoped styles untouched).
  → Done: 3 new tests in tests/storyPrint.test.ts (print-block scope, no
  --dc-token in table rules, DanfoPlot on-screen contract untouched).

## 4. Verification sweep

- [x] 4.1 Full quality gate: `npx vue-tsc --noEmit` clean and
  `npx vitest run` fully green (record pass counts).
  → Verified: vue-tsc clean; 434 passed / 6 skipped.

- [x] 4.2 Manual/headless specimen: export the workflow from the owner's
  specimen (N1→N2→N3/N4 table+scatter story) to PDF and compare the
  printed N3 table against the chart display look (borders, header, padding);
  verify median/10%/90% rows appear. Evidence screenshot/PDF in
  /tmp/opencode/pdf-proposal/ (specimen.mjs, after.pdf, after-*.png);
  owner Firefox print pass sanity on next live session.
  → Verified: real-app CDP run (loadcsv→datainfo→tableplot / scatterplot):
  printed N3 table carries full borders + shaded header + bold label column,
  rows in owner order (median/10%/25%/75%/90%), NaN rows for the string
  column; N4 chart image unchanged. Residuals (pre-existing, out of scope):
  chromium print shows shell scroll arrows and one trailing blank page.

## Workflow follow-up

- Update `docs/todo.md` at completion (strike/adjust; no current item covers
  this change — add owners' PDF live-print confirmation if the headless
  replica leaves gaps).
- On archive: run the documentation consistency crosscheck (grep for stale
  `50%` describe labels in docs/recipes; sync the data-engine/node docs Notes
  if describe stats are listed anywhere).

## 5. Dev HMR workspace reset (added 2026-12-19, owner request)

- [x] 5.1 Add a dev-only full-reload HMR boundary to the two workspace roots:
  in `src/components/WorkFlow.vue` and `src/views/WorkPage.vue`, inside
  script setup, add
  `if (import.meta.hot) { import.meta.hot.accept(() => { window.location.reload(); }); }`
  with a brief comment (netlist singletons + orphaned display visuals).
  Verify: vue-tsc clean; both files contain the boundary.
  → Verified: vue-tsc clean; tests/hmrReset.test.ts green.

- [x] 5.2 Guard test + live check: add a source-scope test asserting both SFCs
  carry the `import.meta.hot.accept` reload boundary (readFileSync pattern);
  live-check during the 4.2 specimen session: touch `src/classes/DataInfo.ts`
  while the dev server runs and confirm the page performs a full reload
  instead of an in-place patch.
  Verify: test green; reload observed via CDP (page navigated, netlist empty).
  → Verified: tests/hmrReset.test.ts 3 green; live CDP probe
  `{"marker":"gone","navType":"reload"}` after touching DataInfo.ts (file
  content restored; git diff = only the intended task 1.1 change).
