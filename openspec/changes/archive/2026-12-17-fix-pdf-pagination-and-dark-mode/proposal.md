# Proposal

## Why

Two user-visible defects reported from a live session (evidence: `tmp/datencafe-story.json` + `tmp/datencafe-story.pdf`, 2026-12-17):

1. The generated story PDF has exactly **one page** — everything after the
   "Resource Information" section (Workflow overview, every Display node) is
   silently clipped, because the print CSS never resets the fixed-height shell
   panes (`.main-pane` 100vh / `.page-host` overflow) and the browser paginates
   only the first viewport page. The printed metadata also shows raw garbage
   (`Category: [object Object]`): the story stores the Vuestic VaSelect option
   objects instead of their scalar values, and assistant replies are printed as
   raw markdown (`**bold**` markers, bullet dashes).
2. Dark mode is unusable in the workspace: large panes stay white
   (display pane containers, flow canvas, mobile flow pane) and charts are
   unreadable — the ECharts theme adapter already produces light-on-dark chart
   text, but the surrounding wrappers are painted with hardcoded light
   backgrounds (`#fff`, `#cfc`, `#ccf`) and hardcoded `#000` text, so themed
   chart content lands on light surfaces. The user explicitly allows dialogs
   and popovers to stay light when dark support is complicated, but **every
   element visible without interaction** must adapt.

## What Changes

- Print pagination: `@media print` resets all fixed-height/overflow shell
  ancestors (App shell panes, page host, `#app`), so the browser paginates the
  full document into multiple A4 pages — story + protocol + resource
  information, **Workflow** section and every **Display** section all print.
- Print metadata correctness: story category/tags render as plain strings
  (no `[object Object]`), empty values print as nothing or a dash, never
  `undefined`.
- Protocol rendering: assistant markdown replies are rendered as formatted
  text in the PDF (headings/bold/bullets), not raw markdown syntax. Uses the
  pinned `marked` dependency already in use for md content views.
- Dark mode, workspace panes: display pane containers (`DanfoPlot.vue`),
  flow canvas container and small-screen toolbar (`WorkFlow.vue`), work-page
  headlines and mobile flow pane (`WorkPage.vue`), info-card image backgrounds
  (`InfoPage.vue`), and the data table styles switch from hardcoded
  white/pastel/black to `--dc-*` theme tokens.
- Dark mode, flow canvas: the dataPipes canvas instance is re-themed on mode
  flips (label/edge text colour, selection colour; node cards keep their kind
  colours) via a small internal theming helper with a defensive runtime guard
  for the pinned dataPipes version; PNG exports (print + screenshot) always
  re-apply the light palette first so printed documents stay light.
- Mobile toolbar fit (amendment 2026-12-17): the small-screen canvas toolbar
  is clipped on narrow devices — icon size, button padding and inter-icon
  gaps are scaled down so all tool icons fit the available width (down to
  ~320 px viewports); a redundant empty icon group is dropped. The new
  dark-mode token styling explicitly applies to the mobile toolbar variant
  and mobile flow pane as well.
- Dark mode, charts/tables: chart wrappers and the `.dcDataTable` styles become
  token-based; the existing ECharts theme presets/tokens stay as the single
  chart-theming source (verified sufficient; explicit settings added only where
  a preset gap is found).
- Dialogs and popovers are deliberately out of scope for dark restyling
  (owner instruction 2026-12-17) — they may keep their current light styling.

## Capabilities

### New Capabilities

(None — the behaviors extend existing capabilities.)

### Modified Capabilities

- `app-shell`: print requirements extended — the story PDF SHALL paginate the
  full document (all sections), never clip after page one, and SHALL render
  story metadata as clean text and protocol replies as formatted text; dark
  mode requirement extended — all always-visible workspace panes (flow canvas,
  display pane, tables, headlines, info cards) SHALL adopt the active theme,
  while the print view stays light; new requirement — the canvas toolbar SHALL
  fit every viewport width, with icon size/padding/gaps scaling down on
  narrow screens so no icon is clipped (mobile amendment 2026-12-17).
- `visualization`: the "follow the app theme" requirement is extended to the
  display containers and the data table view — chart/map/table wrapper panes
  and table styles SHALL use theme tokens so charts are legible in dark mode;
  image export behaviour (light print output) is fixed explicitly.
- `design-exchange`: story metadata round trip — category and tags SHALL be
  stored as scalar strings in the design JSON (VaSelect option objects are
  normalised on save), so exports stay clean documents.

## Impact

- `src/components/WorkFlow.vue` (print HTML builder, flow canvas theming,
  `.flow`/`.toolbar-sm` styles), `src/views/PrintPage.vue` + `src/App.vue`
  (print CSS resets), `src/components/DanfoPlot.vue` (pane/table tokens),
  `src/views/WorkPage.vue` (headlines, mobile pane), `src/views/InfoPage.vue`
  (card image bg), `src/components/popovers/StoryPopover.vue`
  (scalar normalisation), `src/theme/*` (token usage only, no new tokens
  expected), `src/assets/print/html.json` (print inline style strings if
  markdown/markup rendering changes them).
- dataPipes (pinned `~0.2.2`) stays unpinned-changed: theming uses the
  instance's runtime color fields behind a shape guard; a proper upstream
  `setTheme()` API is registered as a follow-up item instead.
- No new dependencies; `marked` is already pinned and used for md content.
- Tests: unit tests for scalar normalisation, the flow-canvas palette mapper,
  and print HTML content (protocol pairs, metadata strings, markdown
  rendering); verification gate stays `vue-tsc --noEmit` + `vitest run`.
