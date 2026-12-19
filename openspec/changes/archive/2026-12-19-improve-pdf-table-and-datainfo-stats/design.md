# Design: improve-pdf-table-and-datainfo-stats

## Context

The story PDF is one HTML string (`WorkFlow.vue htmlDocs()`, lines ~667-801)
shown by `PrintPage.vue` via `v-html` and printed with the browser (Firefox;
A4 `@page` CSS in PrintPage.vue). Chart display nodes contribute PNG data-URLs
from the ECharts canvas (`getImage()` → `getDataURL`), so they print polished.
`TablePlot.getImage()` returns `""` by design, so `htmlDocs()` copies the live
`#DFPLOT-<id>` innerHTML (`<table class='dcDataTable'>`, clipped to 10 rows by
`clipTableRows()` in designOps.ts) into the document. All `.dcDataTable`
styling is scoped to `DanfoPlot.vue` (border-collapse, 1px borders, 8px
padding, header background), so the copied markup prints unstyled — the
squeezed text dump of node N3 in `tmp/Daten.Cafe.pdf`.

`DataInfo.updated()` (src/classes/DataInfo.ts:70-121) builds the describe
DataFrame with labels `["count","mean","std","min","25%","50%","75%","max"]`
and a module-local numpy-style `quantile()` helper (linear interpolation on a
sorted numeric array, DataInfo.ts:9-16). The `50%` row is the median; deciles
are missing. Non-numeric columns already emit a NaN row per label
(statLabels.map(() => NaN)).

## Goals / Non-Goals

- Goals: table display sections print styled (borders, header, padding,
  alignment, light palette); DataInfo description shows labeled `median`,
  `bottom10%`, `top10%`.
- Non-Goals: no PNG/canvas rendering of tables (kept HTML text, vector-sharp);
  no full-table printing (10-row clip rule from 2026-12-13 stays); no pandas
  parity beyond the label convention; no change to on-screen table styling or
  chart display behavior.

## Decisions

1. **Style the print document with CSS instead of rendering tables to images.**
   The copied markup keeps `class='dcDataTable'`; PrintPage.vue gains print
   stylesheet rules for that table (collapse, 1px solid borders, header
   background, 6-8px cell padding, left-aligned cells; fixed light palette
   values instead of `--dc-*` tokens because the print page must stay light in
   dark mode — same rationale as the 2026-12-17 light-palette exports).
   - Alternative considered: render the table to a PNG like charts (visual
     parity with the image pipeline) — rejected: pixelated text, extra
     offscreen-canvas machinery, and pagination gets worse (a tall 10-row
     table as one `img` with `page-break-inside: avoid` vs. rows that can
     flow). Owner confirmed CSS-styled table (2026-12-19).
2. **Styling lives in PrintPage.vue, not inline styles from htmlDocs().**
   The wrapper `<div>` keeps its existing inline style; adding per-cell inline
   styles onto baked markup would fight `clipTableRows()`'s string surgery and
   duplicate the on-screen look in two places. One print-side rule set is the
   single point that can be tuned later; PrintPage is exactly the print
   context, and the rules cannot leak into the app shell (they are component-
   scoped styles of the print route; scope them to the `.content` article
   area). The `app-shell` spec scenario keeps this boundary testable.
3. **DataInfo labels: rename `50%` → `median`, add `10%` / `90%`, reorder
   rows.** Row order per owner decision (2026-12-19): count, mean, std,
   median, min, max, 10%, 25%, 75%, 90% (summary rows first, then range,
   then the percentile ladder). The existing `quantile()` helper computes
   0.1 / 0.5 / 0.25 / 0.75 / 0.9; no dflib percentile API exists, so the
   helper stays. The NaN fallback needs no code change (it maps over
   statLabels). Confirmed labels are pandas-style percent names (`10%`,
   `90%`), not `bottom10%`/`top10%`.
4. **No DataInfo structural change.** The change is confined to `statLabels`
   and the `addColumn` value array (DataInfo.ts:88-103); the providers update,
   meta, signals and the `fillna` option stay untouched. Existing fixtures
   that assert table row counts (agent sessions, recipes) are unaffected —
   they pin node pairing, not statistic rows.
5. **HMR workspace reset via a full-reload boundary, not selective teardown.**
   Vue SFCs self-accept by default, so hot updates of workspace modules
   swapped WorkFlow.vue in place (new, empty node list) while WorkPage kept
   its mounted state — orphaned display-pane visuals — and module-scope
   singletons (providers netlist, journal) survived regardless. Attempting
   per-store selective teardown cannot cover every singleton and every
   importer path. Instead both workspace roots (WorkFlow.vue, WorkPage.vue)
   declare `import.meta.hot.accept(() => window.location.reload())`: any
   workspace-subtree update bubbles to the first accepting boundary, and both
   roots together cover the whole subtree. A full reload re-executes every
   module, so the netlist and both panes start clean. Vite strips
   `import.meta.hot` from production builds. Alternative considered:
   `hot.invalidate()` (same user effect, equivalent); custom
   persist-and-restore teardown — rejected as complexity without a
   cosmetic-motivated payoff (owner asked for a clean reset, not state
   preservation, across HMR).

## Risks / Trade-offs

- [Print CSS regresses other tables in the print doc] → Scope rules to
  `.content .dcDataTable` only; the protocol/story sections render prose, not
  `dcDataTable` markup (verified: generated story uses `p/span/h2/h3/img`).
- [Dark-mode PDF regression] → Print rules hardcode the light palette
  (dark text on white), independent of theme tokens; matches "print stays
  light" requirement already in app-shell.
- [Renamed `median` row breaks consumers of `50%`] → The describe DataFrame
  feeds table displays and further processing only; no code reads literal
  `50%` labels (grep verified). Agent recipes reference the pairing, not row
  labels; tests updated in this change pin the new labels.- [Firefox print rendering differences] → The specimen was produced with
  Firefox/Skia; borders-collapse tables print reliably there; verify with the
  headless chromium print-replica flow plus one owner Firefox print pass.

## Migration Plan

Pure frontend change; no data migration. Deploy as usual (app bundle).
Rollback = revert the two files (PrintPage.vue CSS, DataInfo.ts labels).

## Verification

- `npx vue-tsc --noEmit` clean; `npx vitest run` green.
- New/updated unit tests: describe-stats row labels/values (incl. bottom10%/
  median/top10% on a known fixture, NaN rows for string columns);
  `clipTableRows` note unchanged.
- Headless print replica (the `/tmp/opencode/print-replica/` chromium flow
  from `fix-pdf-pagination-and-dark-mode`) re-run with a table display: assert
  borders/header rendered; compare against the owner's specimen layout.

## Open Questions

None — label set and styling approach confirmed by the owner (2026-12-19).
