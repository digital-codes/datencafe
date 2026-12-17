# Tasks

## 1. Print pagination (app-shell)

- [x] 1.1 Add print-media resets for the shell ancestor chain in
  `PrintPage.vue`'s global print block (`.shell`, `.main-pane`, `.page-host`,
  `#app`: `height: auto !important; min-height: 0 !important; overflow:
  visible !important; position: static !important;` as applicable). Keep the
  light-page token overrides.
- [x] 1.2 Manual print check with a long story (use `tmp/datencafe-story.json` (Owner verified 2026-12-17 together with 6.3.)
  content as the live story): Firefox and Chromium produce ≥3 pages and
  contain the sections Story + protocol, Resource Information, Workflow, and
  one section per display node (no content ends after page one).

## 2. Story metadata + protocol rendering (design-exchange)

- [x] 2.1 Normalise category/tags to scalars in `StoryPopover.vue` `close()`
  (option object → `value`, fallback `text`); optionally add
  `value-by`/`text-by` on the two selects.
- [x] 2.2 Normalise on import/print path as well (`UserStore.setCategory`
  / `setTags` accepting legacy object shapes; story import in `WorkFlow.vue`
  line ~1534 stays correct).
- [x] 2.3 In `agentProtocolHtml` (`designOps.ts`), render assistant replies
  with `marked.parse()`; keep task lines as escaped plain text.
- [x] 2.4 Harden the print builder (`WorkFlow.vue` `htmlDocs()`): metadata
  values flattened to readable strings, empty → dash; no raw object
  concatenation anywhere.
- [x] 2.5 Unit tests: scalar normalisation (both directions), print builder
  output (metadata strings, protocol pairs, formatted reply markup present,
  no `[object Object]`).

## 3. Dark-mode workspace surfaces (app-shell / visualization)

- [x] 3.1 `DanfoPlot.vue`: `.container`, `.focus1`, `.dfchart`, `.dfmap`,
  `.dftable`, `h3`, `.dcDataTable` (`th/td`) switch to `--dc-*` tokens
  (surface/background/text/border/bg-alt).
- [x] 3.2 `WorkPage.vue`: `.headline h3` → `var(--dc-text)`; mobile
  `.flowArea` background/colour → tokens (keeps the canvas pane consistent).
- [x] 3.3 `WorkFlow.vue`: `.toolbar-sm` (+ child `div`) → tokens; `.flow`
  canvas pane → `--dc-bg-alt` (behind the dark-aware canvas).
- [x] 3.4 `InfoPage.vue`: `.dc-card .image` gets a dark-mode rule like the
  existing `.attribution` one.
- [x] 3.5 Sweep for any remaining always-visible hardcoded light surfaces in
  workspace/shell views (grep `#fff|#cfc|#ccf|#000` in `src/components`,
  `src/views`, excluding popovers/dialogs by design) and tokenise.

## 4. Mobile toolbar fit (amendment 2026-12-17)

- [x] 4.1 `.toolbar-sm` scoped CSS: shrink icon size (`svg` font-size under
  `.toolbar-sm`), reduce the toolbar's button padding, tighten the
  `tb-actions` gap and `question_sm` margin so all 9 icon groups fit a 320 px
  viewport without clipping or wrap.
- [x] 4.2 Remove the empty trailing `<div class="tb-actions end">` group in
  the `toolbar-sm` markup.
- [ ] 4.3 Manual checks at 320 px and 360 px widths: all icons visible,
  tappable targets not collapsed, in light AND dark mode (mobile toolbar uses
  the new token styling).

## 5. Flow canvas theming (dataPipes instance)

- [x] 5.1 Add `src/services/flowTheme.ts`: `flowPalette(dark)` pure mapper
  (light: black text / default selection; dark: `--dc-text`-equivalent light
  text / visible selection) + guarded applier writing `textColor`/`selectColor`
  on the pipeline instance (shape-checked, typed via `Record<string,
  unknown>` cast) and re-rendering by noop `modifyNodeStyle` loop.
- [x] 5.2 Wire into `WorkFlow.vue`: apply on mount/`flowInit`, on theme switch
  (watch), after story load/import restore, and on `onActivated` (KeepAlive).
- [x] 5.3 Light-palette export: in `htmlDocs()` and `screenShot()`, apply
  `flowPalette(false)` before `pipe.png({bg:"#ffffff"})` and restore the live
  palette afterwards; canvas ends in the live theme on screen.
- [x] 5.4 Unit tests for `flowPalette` mapping + applier guard behaviour
  (missing/mis-shaped fields → no throw, fallback).
- [x] 5.5 Canvas pane background (owner check 2026-12-17: labels/edges
  flipped but the pane stayed white — dataPipes render() repaints its
  wrapper div with the instance bgColor, inline, on every render): force
  the themed pane via `.flow > div` stylesheet !important override; node
  cards stay white (bgColor doubles as card fill, dark cards would hide
  the #333 icons).
- [x] 5.6 Agent pane filter chips (owner check 2026-12-17: unreadable in
  dark — `--dc-surface-light`/`--dc-accent` were undefined tokens, light
  fallbacks persisted in dark): define both tokens in theme.css for both
  modes (dark raised surface + AA white-text accent); `#a33` accents in
  the pane use `--dc-danger`. Follow-up (owner: text ok, borders
  invisible): dark `--dc-border` lifted `#2a2a2c` → `#44474d` so chip
  hairlines (and all dark panes/tables) are visible; chart gridlines
  brighten one subtle notch via the adapter token.

## 6. Verification

- [x] 6.1 `npx vue-tsc --noEmit` and `npx vitest run` green.
- [x] 6.2 Dark-mode visual pass (story session callback): flow canvas, display
  chart/table/map panes, toolbars and info cards legible — desktop and mobile
  viewport; popovers may stay light. (Owner verified 2026-12-17 across three
  review rounds: charts/map ok, canvas pane fixed, filter chips fixed.)
- [x] 6.3 Print pass in Firefox + Chromium: multi-page PDF, all sections, (Owner verified 2026-12-17.)
  light palette, clean metadata (compare against `tmp/datencafe-story.pdf`).
- [x] 6.4 Sync `docs/todo.md` (strike/close items touched here; add the
  dataPipes `setTheme()` upstream follow-up) before reporting ready.
