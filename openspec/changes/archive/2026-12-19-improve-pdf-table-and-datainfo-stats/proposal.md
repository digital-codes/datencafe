# Proposal: improve-pdf-table-and-datainfo-stats

## Why

In the story PDF export the table display node prints as an unstyled, borderless
text dump (columns squeezed together, no header distinction), while chart
displays render as polished ECharts images — see the owner's specimen
`tmp/Daten.Cafe.pdf`, table node N3 vs chart node N4. The root cause: the live
table markup is copied into the print document without any table CSS
(DanfoPlot.vue's scoped styles do not travel). Independently, the DataInfo
node's describe output stops at the classic quartile set; the owner wants the
median surfaced by name plus the 10th/90th percentile (bottom/top 10%).

## What Changes

- **Print: styled table display.** The print stylesheet (PrintPage.vue) gains
  rules for the copied table markup (`.dcDataTable` borders, header
  row/background, cell padding, alignment) so a table display node looks
  consistent with the other display sections — same visual language as the
  on-screen table and the chart images, printed in light palette.
- **DataInfo: richer describe statistics.** The describe-statistics table of
  the DataInfo node renames the `50%` row to `median` and adds two rows:
  `10%` (10th percentile) and `90%` (90th percentile), computed with the
  existing numpy-style linear-interpolation quantile helper. Row order becomes
  `count, mean, std, median, min, max, 10%, 25%, 75%, 90%` (owner decision
  2026-12-19). Non-numeric columns keep NaN rows for every label.
- **Dev-only: HMR resets the workspace.** Hot module replacement during
  development SHALL reset the design netlist and both workspace panes: the
  workspace components declare a full-reload boundary instead of the default
  in-place SFC patch, which cleared the work pane but left orphaned visuals
  in the display pane and stale netlist singletons (owner report
  2026-12-19). Dev tooling only — no shipped-behaviour change.

## Capabilities

- **New Capabilities:** none.
- **Modified Capabilities:**
  - `app-shell` — printable story: display sections of canvas-less display
    nodes (tables) SHALL be styled in the print document, not printed as
    unstyled markup.
  - `data-engine` — new requirement: the DataInfo describe-statistics table
    SHALL include median, 10% and 90% rows for numeric columns, ordered
    `count, mean, std, median, min, max, 10%, 25%, 75%, 90%`.

## Impact

- `src/views/PrintPage.vue` — add table print CSS (no JS changes).
- `src/classes/DataInfo.ts` — extend `statLabels` and the per-column value
  array (DataInfo.ts:88-103); NaN fallback rows follow automatically
  (statLabels.map(() => NaN)).
- `src/components/WorkFlow.vue` `htmlDocs()` — no structural change (the
  innerHTML-copy fallback stays; styling comes from the print page).
- `src/components/WorkFlow.vue` + `src/views/WorkPage.vue` — dev-only
  `import.meta.hot` full-reload boundary (stripped from production builds by
  Vite), so HMR clears the design netlist and both panes.
- Tests: describe-stats expectations (data-engine / table tests), print/story
  tests, HMR boundary guard; no dependency changes.
