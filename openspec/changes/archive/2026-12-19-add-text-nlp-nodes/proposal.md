# Proposal

## Why

datencafe teaches fundamental data science, but the pipeline has no text path:
a plain text file cannot be loaded as data, word frequencies cannot be computed,
and there is no word cloud visualisation. The first "sample nltk"-style teaching
pipeline — load text → bag of words → word cloud — closes this gap. All three
node icons (BagOfWords, WordCloud, File) already exist in the widget asset set,
so these are the first implemented members of that planned family.

## What Changes

- **New input node `loadtext`** (`LoadText` class, icon `TextFile.png`): loads a
  plain-text file (`.txt`) via URL (existing 3-step fetch strategy) or local
  upload and publishes a one-column DataFrame — one row per non-empty line,
  string column `line` (empty/whitespace-only lines discarded). Decoding is
  robust: the bytes are first decoded as UTF-8; when that
  fails (latin-1 / windows-1252 files with European umlauts), the loader falls
  back to windows-1252 decoding so umlauts appear as correct characters.
- **New processing node `bagofwords`** (`BagOfWords` class, icon
  `BagOfWords.png`): reads the input DataFrame, joins all cell values of the
  selected text column (default: first column) into **one corpus string**, then
  tokenizes (lowercase, split on non-letter characters, umlaut-aware) and counts
  occurrences. An **optional second input (port B)** supplies stopwords — a
  column with one stopword per line; matching tokens are removed from the bag
  (case-insensitive, same tokenization rules). Without port B the full bag is
  published. Output is a DataFrame with columns `word` and `count`
  (`int32`), sorted by descending count. Emphasis: one corpus for the whole
  input — no per-line counting.
- **New display node `wordcloud`** (`WordCloud` class, icon `WordCloud.png`):
  renders a word/count DataFrame as a word cloud in the `DFPLOT-` display pane,
  drawn on a canvas filling the rectangular pane area like every other display
  node. Rendering uses code adapted from **timdream/wordcloud2.js (MIT
  license)** — license check passed: MIT permits vendoring code with
  attribution. The adapted single-file module is vendored (no new npm
  dependency, per the project's dependency-minimisation constraint) and used in
  its rectangular/default layout mode only (no shape masks, no HTML renderer).
- Catalog entries (`source`/`processing`/`display` groups, de/en labels +
  tooltips), factory cases, port wiring, and headless tests follow the
  established node-registration pattern; README node list and related docs are
  synced.

## Capabilities

### New Capabilities

None — both new behaviours land inside existing capabilities.

### Modified Capabilities

- `data-engine`: two new requirements — text file loader node producing a
  one-row-per-line DataFrame with encoding-robust decoding (UTF-8 with
  latin-1/windows-1252 fallback), and the bag-of-words node (single corpus →
  word/count DataFrame).
- `visualization`: one new requirement — word cloud display node rendering a
  word/count DataFrame on a canvas in the rectangular display pane, with raster
  image export, using the licensed upstream wordcloud code.

## Impact

- **New files**: `src/classes/LoadText.ts`, `src/classes/BagOfWords.ts`, `src/classes/WordCloud.ts`, `src/vendor/wordcloud2.ts` (adapted copy with MIT
  license header), `tests/loadText.test.ts`, `tests/bagOfWords.test.ts`.
- **Modified**: `src/assets/nodes/nodeTypes.json` (3 entries), `src/services/NodeFactory.ts` (3 cases), `src/components/WorkFlow.vue`
  (`INPUT_PORTS` map), `src/services/TestFetch.ts` (a bytes-returning type so
  URL loads carry raw bytes for re-decoding), README node-types section,
  docs/agent-assistant.md + docs/pipeline-dag.md where the node contract is
  enumerated.
- **Dependencies**: none added; MIT attribution for wordcloud2.js lives in the
  vendored file header and the README (Icons/licenses section).
- **Out of scope**: stemming/lemmatisation, n-grams, any
  further text nodes (TextPreprocess/Keywords/TopicModeling/WordNGrams catalog
  stubs stay unimplemented), cloud shape masks / image-shaped clouds, wordcloud
  hover-tooltip features, a new "text" picker group (nodes join the existing
  source/processing/display groups), multi-encoding user selection UI (auto
  UTF-8 → windows-1252 only), server-side processing, a curated stopword list
  shipped with the app (stopwords come from user-supplied data via port B).
