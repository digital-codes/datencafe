# Design — add-text-nlp-nodes

## Context

The node system is a fixed 5-touchpoint pattern (per the explore report and the
`add-aggvalues-node` precedent): class in `src/classes/`, catalog entry in
`src/assets/nodes/nodeTypes.json`, factory case in `src/services/NodeFactory.ts`,
`INPUT_PORTS` map in `src/components/WorkFlow.vue`, plus texts/tests/docs.
Data flows through the provider store as row-object JSON with
`meta.storagetype`; nodes coordinate via `UPD-<id>` signals on the mitt bus.
All IO runs on in-house dflib via `DcNode.dfd`. Both new icons
(`BagOfWords.png`, `WordCloud.png`) and a suitable loader icon (`File.png`)
already exist in `public/img/widgets/`. wordcloud2.js (gh-pages branch,
1243-line single file) is MIT licensed — header: *"Copyright 2011 - 2019 Tim
Guan-tin Chien and contributors. Released under the MIT license"*.

## Goals / Non-Goals

- Goals: three working nodes forming the teaching pipeline loadtext →
  bagofwords → wordcloud; umlaut-safe text decoding; rectangular cloud in the
  standard display pane with PNG export; zero new npm dependencies.
- Non-Goals: stopwords/stemming/n-grams, user-facing encoding selector, cloud
  shape masks (image contours), DOM/cloud interactivity (hover/click), word
  rotation, a new picker group, changes to edge typing (the one extra text
  node category is not a new port kind — text data travels as a normal
  `dataframe` edge).

## Decisions

1. **Class templates.** `LoadText` copies the `LoadCsv` pattern (URL via
   `DcNode.fetchFile` + `upload()` override, root provider node, meta
   storagetype). `BagOfWords` follows `AggValues`/`RenameCols` (specs-driven
   select options, `specsChanged`/`restoreCurrents` contract, publishes with
   `meta.storagetype = DATAFRAME` then emits `UPD-<id>`). `WordCloud` follows
   `TablePlot`: `NodeSpec.CHART`, `_display = true`, **no config popover** —
   it renders whatever word/count data arrives (the source node already
   carries the configuration), guards on missing `DFPLOT-` element and empty
   frame, and overrides `getImage()` with `canvas.toDataURL("image/png")`.

2. **Bytes everywhere + decode helper.** The loader reads `ArrayBuffer` on
   both paths (upload: `file[0].arrayBuffer()`; URL: new
   `case "text"` in `TestFetch` returning `r.arrayBuffer()`), then a small
   pure helper `decodeText(bytes: Uint8Array): string` (place:
   `src/services/textDecode.ts`) does the decoding contract:
   `new TextDecoder("utf-8", { fatal: true })`, on throw fall back to
   `new TextDecoder("windows-1252")`. Node and jsdom both support the
   windows-1252 label, so the helper is headless-testable. Line splitting on
   `/\r\n|\r|\n/`, dropping the phantom empty tail element after a trailing
   newline; lines with no visible content (empty or whitespace-only) are
   discarded — mirroring the `LoadCsv` strip semantics (`csvFrame` drops
   rows whose cells all trim to empty) — column named `line`. Alternatives
   rejected: a charset-detection library (new dep, overkill for the teaching
   use case), a user encoding selector (spec'd as auto-only).

3. **Catalog keys.** `loadtext` (`source`, thumb `TextFile.png`, `exturl: true`,
   like the other loaders), `bagofwords` (`processing`, thumb
   `BagOfWords.png`, `in: {A: dataframe}`, out `dataframe`), `wordcloud`
   (`display`, thumb `WordCloud.png`, `in: {A: dataframe}`); de/en labels +
   tooltips written per the binding-info contract (≤ 240 chars). Port kind
   stays `dataframe` throughout — no `PortKind` extension.

4. **Bag-of-words computation.** Corpus = selected column values joined with
   `\n` (single corpus before counting, per the owner's emphasis). Tokenizer:
   `String.toLowerCase().match(/[\p{L}\p{N}]+/gu)` — unicode-letter aware so
   umlauts survive, punctuation/commas split, digits stay inside letter runs.
   Counting: `Map<string, number>`, output rows sorted by descending count
   (ties keep first-appearance order, from the Map iteration order). Frame
   built via the dflib column-object constructor
   `new DcNode.dfd.DataFrame({ word: [...], count: [...] })` (count column
   infers as `int32`). Column selection reuses the select-option idiom;
   default = first input column. Empty/no-text input → empty `{word, count}`
   frame published (loud-empty like AggValues).
   **Optional stopword input (port B, owner request mid-implementation):**
   ports `['A','B']` like JoinData; the class resolves the sources port-wise
   (`signals.find(s => s.port == 'A'/'B')`) and gates on A only — B stays
   optional and its absence publishes the full bag. B's first column yields
   the stopword list: values are normalized with the SAME tokenizer
   (lowercase, unicode letters) before membership checking, applied by
   deleting matches from the count Map after counting. A republish from
   either port triggers `updated()` (the standard signal cascade); B sources
   without a published item yet are skipped via `providers.exists()`.

5. **wordcloud2.js vendored, adapted minimally.** Copy the upstream single
   file to `src/vendor/wordcloud2.ts` keeping the original MIT header,
   append an adaptation note; make it an ES module (`export default
   WordCloud`) with `// @ts-nocheck` (frame-faithful port, no global
   `allowJs`). Canvas mode only: node creates a
   `<canvas>` sized to the `DFPLOT-` div (client size × devicePixelRatio,
   ctx-scaled) and calls `WordCloud(canvas, options)`; DOM/HTML mode, mask,
   hover/click features stay in the file but are unused (removing them would
   risk transcription errors in the pixel-measurement algorithm — not worth
   it until this file needs maintenance). Rectangular fill: upstream has no
   `rectangle` preset but `shape` accepts a polar-equation callback — the
   node passes a closure computing the polar equation of the canvas box
   (`rx(θ) = min(ax/|cosθ|, ay/|sinθ|)/maxRadius`, mirroring the internal
   `ngx/ngy/maxRadius` grid math with `ellipticity: 1`), so the layout
   visits the whole rectangle and no vendor patch is needed (an
   `() => Infinity` probe was discarded: `rx` multiplies every ring, so all
   points would land outside the grid). Implementation-note: the initial
   design idea of an unbounded shape callback was corrected during
   implementation; nothing in the spec depends on the mechanism. Other options: `list` as
   `[word, countFactor]` pairs, `weightFactor` normalised to the largest
   count (≈ 2/3 of canvas height for the max), `minSize` guard,
   `rotateRatio: 0` + equal min/max rotation (horizontal text, consistent
   with other display nodes), `abortThreshold` to keep the main thread
   responsive, `clearCanvas`/`backgroundColor` filled from the active theme
   token colours (read via `getComputedStyle` CSS vars — same tokens the
   themed table/chart containers use) so light/dark and PNG export look
   right. Word colours: cycled per-word theme palette (--dc-text, -primary,
   -accent, -secondary; one call per PLACED word, so neighbours differ —
   owner gap/contrast round), matching the app's look. Input mapping
   tolerant: prefer columns named `word`/`count`, else first string + first numeric column.
   Alternatives rejected: npm `wordcloud` dependency (violates
   dependency-minimisation; brings build/config overhead), echarts-wordcloud
   (extra plugin dep; the licence-approved vendored code was requested).

6. **Test strategy.** Headless vitest (jsdom) for: `decodeText` (UTF-8 pass,
   windows-1252 byte fixture with `0xE4`-style umlauts producing `ä`, round
   of the mojibake check), `LoadText.loadBytes` seam (frame shape one row per
   line, blank lines, trailing-newline artifact) and upload extension guard;
   `BagOfWords` end-to-end in the `aggValues.test.ts` pattern (pinia
   activation → seed upstream → `msgOn` → `updated` → `configure` → assert
   published rows incl. umlaut token, corpus-wide counting, sort order,
   empty-input). `WordCloud`: jsdom's canvas has no 2D context, so tests
   cover the data path only (word/count extraction, empty-frame guard,
   getImage fallback without canvas); the actual render + export is verified
   as a live CDP smoke (established project practice, evidence PNG under
   `/tmp/opencode/`). Gates: `npx vue-tsc --noEmit`, `npx vitest run`.

## Risks / Trade-offs

- [wordcloud2 needs real canvas bitmaps for layout measurement] → no rendering
  in vitest by design; CDP smoke run during apply; unconfigured/empty states
  never reach the renderer.
- [PHP proxy may reject the new `text` type string] → verify on the dev proxy
  during apply; safe fallback is fetching with the existing `xls` type (bytes
  either way) — behaviour identical, note in the change if used.
- [windows-1252 fallback decodes *anything*, so a truly non-UTF8/non-1252
  file yields C1 noise instead of an error] → accepted for the teaching scope
  (documented limitation; UTF-8-strict-first prevents the common mojibake
  case).
- [Async multi-pass rendering on rapid upstream updates] → upstream stops the
  previous render when a new run starts (wordcloudstart contract); node
  additionally guards with an instance token.
- [Transparent canvas would export ugly PNGs in dark mode] → fill background
   from theme tokens before painting; getImage therefore matches the on-screen
   cloud.
- [Cloud frozen on theme flip / pane resize] → a body-class MutationObserver
  re-draws live clouds with freshly resolved `--dc-*` tokens (echarts-service
  pattern), and a debounced ResizeObserver re-layouts on pane size change.
  Keep-alive round trip (PDF/print route): the deactivated WorkPage keeps its
  DOM detached, so re-draws are skipped while disconnected (never
  unregistered) and the WorkPage `onActivated` announcement re-draws with
  fresh tokens on return (headless-verified both flip orders).

## Migration Plan

Purely additive registration (catalog + factory + INPUT_PORTS + classes);
no store-format, edge-typing or design-JSON changes. Rollback = remove the
three catalog entries/factory cases. Design files created with the new nodes
round-trip like any other node (config saved per node id).

## Open Questions

None — the deferred details (Infinity-shape vs patched rectangle keyword,
proxy type string) are explicitly routed as decisions-with-fallbacks above.
