# Design

## Context

Print path: `WorkFlow.vue` `htmlDocs()` builds one HTML string (styles from
`src/assets/print/html.json`), pushes it through `PrintStore`, routes to
`PrintPage.vue`, which renders it via `v-html` and calls `print()`. The shell
structure is `#app` → `.shell` → `.main-pane` (`height: 100vh`) →
`.page-host` (`overflow-y: auto`) → `.print-page`. The `@media print` rules in
`PrintPage.vue` reset the print page itself but not the ancestor chain, and
`Firefox`/Chromium clip paginated output inside a fixed-height scroll
container — that is the 1-page PDF root cause. Print must stay a light
document regardless of app theme (existing `body.dark` print override in
`PrintPage.vue` already forces light tokens).

Dark mode: `applyDark()` (`src/services/theme.ts`) toggles `body.dark` and
applies the Vuestic preset. The ECharts adapter (`src/services/echarts.ts`)
already supplies light/dark chart themes from `themePresets.json` + live
`--dc-*` tokens and rethemes on `body.dark` mutation. What fights it: display
pane wrappers and table styles in `DanfoPlot.vue` (hardcoded `#fff`, `#cfc`,
`#ccf`, `#000`, `#f0f0f0`, black borders), `WorkFlow.vue` `.flow`/`.toolbar-sm`
(`#fff`), `WorkPage.vue` headlines/mobile pane (`#000`, `#fff`), and
`InfoPage.vue` `.dc-card .image` (`#ddd`, the attribution already has a dark
rule). The workflow canvas is a dataPipes canvas whose instance draws with
fixed defaults (verified in `datapipes@0.2.2` dist: `textColor "black"`,
`bgColor "white"`, `borderColor "red"`, `selectColor "yellow"` — created with
`defineProperty(..., {writable: true, configurable: true})`; per-node
`borderColor` carries the node-kind colours, icons are dark SVGs on white
cards, labels and edges use `textColor`).

Story metadata: `StoryPopover.vue` binds VaSelect `v-model`s directly and
stores the option objects (`{text, value}`) — confirmed in
`tmp/datencafe-story.json` (`category`, `tags`); the print concatenates them.

## Goals / Non-Goals

**Goals:**
- Print output paginates the full repair-free document (all sections) on
  Firefox and Chromium.
- Clean metadata + formatted protocol in the PDF (no `[object Object]`, no
  raw markdown).
- Dark mode: no large always-visible light panes; charts/tables legible.
- Export documents (story PDF, screenshot) always render in the light palette.
- Single theming source stays the existing `--dc-*` tokens + ECharts presets.

**Non-Goals:**
- Dark restyling of dialogs/popovers (owner allows light there).
- Changing dataPipes upstream (no dependency bump; follow-up registered).
- Retheming raster map tiles (the base map stays its dataset look; overlays
  and point styles are unchanged data styling).
- Redesigning the print document layout (page breaks stay section-based).

## Decisions

1. **Print pagination via print-media resets on the shell chain.**
   In `PrintPage.vue`'s print block add overrides for the ancestor chain
   (`.shell`, `.main-pane`, `.page-host`, `#app`): `height: auto`,
   `min-height: 0`, `overflow: visible`, `position: static`. Keep all existing
   `.print-page` behaviour. Rationale: fixes clipping at the exact structural
   cause with max ~10 lines of CSS; no layout change on screen (scoping: these
   selectors are stable shell classes, the print block is global CSS).
   Alternative considered: render the print content into an isolated `<iframe>`
   with its own document. Rejected: bigger rewrite of the print path, and
   iframe printing has its own cross-browser quirks.

2. **Scalar normalisation in StoryPopover `close()` + defensive print
   normalisation.** Map option objects to their `value` (fallback `text`) when
   building the store payload; the print builder additionally flattens any
   non-string to a readable string (object → `value`/`text` member, else
   `JSON.stringify`) and prints empty values as a dash. Rationale: fixes the
   document at the source while keeping old, already-exported documents
   printable. Import side: `WorkFlow.vue`'s story import (line ~1534) and
   `UserStore.setCategory/setTags` normalise the same way — legacy design
   JSONs display correctly.
   Alternative considered: `value-by`/`text-by` props on the VaSelects only.
   The props are the cleaner fix but leave legacy documents broken; do both
   (props optional — normalisation is the load-bearing change).

3. **Protocol markdown via the pinned `marked`.** In `agentProtocolHtml`
   (`designOps.ts`) run each reply through `marked.parse()` before embedding
   (`types` already rendered elsewhere in the app the same way); escape task
   lines (plain text). Rationale: no new dependency, consistent rendering with
   the md content views; markdown here is model output already length-bounded.

4. **Flow canvas theming behind a guarded escape hatch.** New small helper
   (e.g. `src/services/flowTheme.ts`): pure palette mapper
   (`flowPalette(dark) → {textColor, selectColor}`) + an applier that writes
   the instance's runtime color fields through a `Record<string, unknown>`
   cast **after checking the field shape at runtime** (typeof/instance guard,
   verified against the pinned `~0.2.2` dist). Node cards and kind borders
   keep their colours (they are legible on the dark canvas and exported
   images keep the light card look); only label/edge text (`textColor`) and
   selection colour flip. Re-render trigger: the existing noop
   `modifyNodeStyle(id, {})` loop over nodes. Wired from `WorkFlow.vue` where
   the pipeline handle lives (watch on theme + re-apply after story load /
   import restore / `flowInit`, and on KeepAlive `onActivated`).
   Alternative considered: keep `.flow` white (canvas content fixes itself at
   the next dataPipes release). Rejected — the white canvas is the biggest
   pane and the explicit complaint; the guard degrades to the current look if
   dataPipes internals change. (Implementation note: the re-render uses ONE
   no-match sentinel `modifyNodeStyle` call — dataPipes' `modifyNodeStyle`
   always triggers a full `render()`, so the sentinel is a pure redraw,
   cheaper than the planned node loop.) Canvas pane background (owner check
   2026-12-17): `render()` repaints the lib's wrapper div with the instance
   `bgColor` (inline style) on every render, so theming `bgColor` would leak
   into node-card fills and break the dark `#333` icons on white cards.
   Decision: leave `bgColor` untouched and force the themed pane with a
   stylesheet override — `.flow > div { background: var(--dc-bg-alt)
   !important; }` (stylesheet `!important` beats inline). The exported PNG
   fills its own background from `options.bg` and is unaffected.

5. **Light-palette exports.** `htmlDocs()` and `screenShot()` re-apply
   `flowPalette(false)` to the pipeline before `pipe.png({bg:"#ffffff"})` and
   re-apply the live palette afterwards (flip the theme back on re-render).
   Rationale: print/screenshot must be dark-text-on-white; the PNG call
   itself stays unchanged. Chart display images keep the adapter's default
   (dark background image in dark mode, already legible on the white page).

6. **Token migration for workspace surfaces.** Replace hardcoded colours only:
   `DanfoPlot` containers/`dfchart`/`dfmap`/`dftable` → `var(--dc-surface)` /
   `var(--dc-bg)`; table `th/td` borders/text/header → `--dc-border`,
   `--dc-text`, `--dc-bg-alt`; `h3`/headline colour → `var(--dc-text)`;
   `WorkFlow` `.flow` → dark-aware pane colour (`--dc-surface` with the canvas
   theming, avoiding a white hole behind node cards... node cards are white —
   the canvas pane itself gets `--dc-bg-alt`, matching the surrounding
   `.wrap`); mobile `.flowArea`/`.toolbar-sm` → tokens; `InfoPage` `.image` →
   token + dark rule like `.attribution`. No new tokens; ECharts preset gap
   check is part of verification (adapter covers axes/text/tooltip/legend).
   Alternative considered: introducing new dedicated tokens. Rejected — the
   existing 6-surface token set is sufficient and keeps the theme.css ladder
   stable. (Amendment, owner check 2026-12-17: the agent pane filter chips
   were unreadable — the chips reference `--dc-surface-light` and
   `--dc-accent`, which were NOT defined in theme.css, so both modes fell
   back to hardcoded light values: near-white chip strip behind inherited
   light text. theme.css gained both tokens for light AND dark; light values
   unchanged, dark: raised surface `#26262a`, accent `#1f7a4d` (white active-
   chip text ≈5.3:1). The agent pane's `#a33` fail/offline accents use
   `--dc-danger` now. Follow-up on the same chips (owner check 2026-12-17:
   text legible, borders invisible): dark `--dc-border` lifted `#2a2a2c` →
   `#44474d` — the token backs every dark hairline (chips, panes, tables,
   toolbars) plus the ECharts axis/splitLine colours via the adapter, so
   dark gridlines brighten one subtle notch with it; the text/accent
   contrast figures above are unaffected.)

7. **Mobile toolbar fit as toolbar-scoped CSS, not layout rework.**
   (`toolbar-sm`, amendment 2026-12-17.) One CSS control point inside the
   toolbar's style block: shrink the icon font size (`svg` under `.toolbar-sm`,
   keeping the existing `size="xs"` markup inert), reduce the Vuestic button
   padding for this toolbar (scoped padding override), tighten `tb-actions`
   gap and the `question_sm` margin, and drop the empty trailing group
   (tuple `<div class="tb-actions end">` with no content). Sized against a
   320 px worst case (10 icon groups) with `fitToContent` not involved — the
   toolbar is absolutely positioned over the canvas, so overflow clips icons
   today. Rationale: keeps the desktop toolbar untouched, no new component,
   no JS; both toolbar variants share the `.tb-actions` block so the gap
   change is scoped under `.toolbar-sm`. Dark-mode tokens (decision 6) apply
   to `.toolbar-sm` too — new styling reaches the mobile variant through the
   same class, and the verification pass exercises a narrow viewport in dark
   mode explicitly.
   Alternatives considered: horizontal scroll on overflow (slice()s icons out
   of reach without paging affordance) or an overflow/kebab menu (new popover
   interaction) — both rejected for a 10-icon fixed set where downsizing
   suffices.

## Risks / Trade-offs

- [dataPipes private field shape changes in a future bump] → runtime guard +
  graceful fallback to current light canvas; follow-up todo item proposes a
  proper `setTheme()` upstream API in dataPipes.
- [Theme flip mid-print-render] → the light re-apply happens synchronously
  before `png()`; the print document itself is static HTML on a light-forced
  page.
- [marked rendering of model output] → replies are plain-text extracted
  upstream (no tool envelopes); marked handles the escaping of raw HTML the
  same way as the existing md views. No sanitiser added (same trust level as
  today's md content pages).
- [Print selector coupling to shell class names] → the print block already
  targets the same chain (`.shell.print`); risk limited and covered by the
  Firefox/Chromium manual print check in tasks.
- [Mobile toolbar too dense after shrink at very small widths (<=320 px with
  future extra tools)] → icons shrink proportionally and the toolbar-scoped
  CSS gives one place to retune; if a tool is added, the same control point
  absorbs it or an overflow affordance becomes a follow-up.
- [VaSelect `value-by` interplay] → normalisation tolerates both shapes, so
  adding the props cannot regress storage.

## Migration Plan

No data migration: new story saves write scalars; old documents are
normalised on import/print. Rollback = revert the CSS/token/theme-helper
commits; stories saved after the change remain valid (scalars are the clean
subset of today's shape).

## Open Questions

(None blocking. Verification details: multi-page checklist to run manually in
Firefox (recorded producer of the 1-page PDF) and Chromium; automated tests
cover normalisation, palette mapper and print HTML content.)
