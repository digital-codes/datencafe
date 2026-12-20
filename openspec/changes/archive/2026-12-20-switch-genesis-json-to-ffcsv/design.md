# Design

## Context

- Live-probe evidence, 2026-12-20 (deployment credential path,
  `genesisWS/rest/2020`, logged probes in `/tmp/opencode/genesis-ffcsv/`):
  - `format=datencsv` (current bridge format) returns the wide "pres"
    layout — unlabeled repeated columns; 63911-0005 loses the Geschlecht
    labels to instance suffixes. This is the label bug the change fixes.
  - `format=ffcsv` returns a ZIP with one CSV: stable token header
    (`statistics_code … value_variable_label`), one row per value, labels
    verbatim, German values (decimal comma; NA markers `... - / x`),
    UTF-8 BOM present, always zipped regardless of `compress`.
  - The ~40,000-value dialog limit (destatis PDF, Stand 24.03.2025) is
    empirically confirmed: 61111-0006 + `classifyingvariable1=CC13Z1`
    (10-Steller) — un-split 2020+ (~57k values) answered Status-98 JSON
    ("Die Tabelle ist zu gross … job=true"; one probe ALSO returned a
    ~16k-row truncated ZIP first, i.e. oversized requests are
    nondeterministic — never trust an un-split large answer), 2020..2023
    (32,976 rows) and 2024+ (24,732 rows) answer normally in seconds.
  - Year windows share the identical ffcsv header → plain row
    concatenation is valid (the PDF's own Pandas recipe).

## Goals / Non-Goals

- Goals: byte-truthful category labels; predictable (never silently
  truncated) downloads; no client loader changes; deterministic payload
  order; one PHP file touched for the bridge behaviour.
- Non-Goals: job=true/resultfile queue (async, out of scope); splitting
  along classifier axes; changes to find/meta/data preview services; PHP
  unit-test framework.

## Decisions

1. **ffcsv as the single loader format.** `?service=json` requests
   `data/tablefile` with `format=ffcsv` (keep `transpose=false`,
   `contents=false`, `quality=upToDate`; drop the `datencsv` format +
   `compress` dance). The ffcsv header row replaces the entire
   `genesisParseFlatfile` head heuristics for this path: strip BOM,
   split header/data at line 2, parse rows with `str_getcsv(..., ';')`.
2. **Column model: pass-through tokens.** The record keys are the ffcsv
   tokens verbatim (documented in the spec). Optionally shrink the
   payload by dropping variable groups that are EMPTY in every row
   (tables with fewer classifiers pad unused `N_variable_*` slots);
   drop-or-keep is decided per-table data-driven so wide tables stay
   wide. Codes stay included next to labels (teaching value: code +
   label pairs are exactly what the agent should learn from destatis).
3. **Status-98 detection.** A `tablefile` answer that is JSON
   (`Content-Type: application/json`) with
   `Status.Code === 98` (message "zu gross") is expected on oversized
   windows; the existing `genesisStatusCheck` envelope rule ("Type:
   ERROR") does NOT fire on it because the 98 envelope arrives with
   HTTP 200 — the bridge inspects the body: JSON with numeric
   `Status.Code > 0` → refusal (split path); other Status errors → the
   mapped German error as today. ZIP → data.
4. **Time-window split.** Initial request without year bounds. On
   refusal: bisect the year range found via `metadata/time` … — simpler
   and sufficient: derive the table's year span from `data/table`
   metadata? NO — probe-free approach: split the DEFAULT span at the
   current year, then recursive bisection of ([startYear, endYear]) on
   each refusal, minimal window 1 year. Seed bounds: `startYear = 1991`
   (destatis earliest standard), `endYear = current calendar year`;
   windows only clamp when refused, so small tables still perform ONE
   request exactly as today. Cache the discovered failure bounds
   per-request only (no disk cache per existing contract).
5. **Concatenation + order.** All windows concatenated post-header, then a
   single `usort` by (`time`, each `N_variable_attribute_code`
   column in header order) → order independent of window geometry.
   57k rows sort in PHP well under a second. Memory: strings only,
   streaming into the JSON answer; the script raises `memory_limit` to
   1024M and a hard record cap (250,000 rows) aborts oversized tables
   with the explicit German error (live-confirmed need: 45212-0002
   exhausted 128M before its first single-year leaf refused; pathological
   multi-million-value tables are outside the teaching scope and the
   answer stays explicit instead of crashing — recorded in the spec
   delta as its own scenario). Oversized/broken downloads (invalid zip
   delivered, a single window CSV over the cap, Code 104 on the primary
   request, or a PHP fatal such as memory exhaustion) are FLAGGED to the
   user verbosely (owner requirement: no special handling, but named
   diagnostics): the ZIP extractor names bytes/ctype/head bytes + open
   reason, a pre-parse line guard fails loud, the primary 104 keeps the
   mapped reason (only split windows treat it as empty), and a shutdown
   handler turns a fatal abort into the verbose failure JSON — a
   pattern live-verified under `memory_limit=4M`.
6. **Single-year overflow.** If a one-year window still refuses, answer
   ` genesisError('Tabelle <code>: auch ein einziges Jahr übersteigt
   die Wertgrenze (~40.000). Job-Verarbeitung (job=true) ist hier nicht
   implementiert — eine kleinere Tabelle wählen.')` — honest, per spec.
7. **Preview service untouched.** `?service=data` keeps `data/table`
   (Object.Content) — the preview shape stays the wide text; only the
   loader URL's payload format changes. `loaderUrl` stays
   `?service=json&name=…&language=…` so provenance seeding and
   configureNode keep working byte-for-byte.
8. **Prompts/docs alignment.** `get_genesis_data` description (en) +
   prompt text (en/de) gain the ffcsv column vocabulary; the "bare
   record array" contract text stays. `docs/agent-assistant.md`
   capability note names the long format + grouping guidance; recipes
   teaching wide GENESIS columns (e.g. the 82111-0010 wide-Merkmal demo)
   switch to `N_variable_attribute_label` grouping.

## Migration Order

1. PHP: ffcsv parse + Status-98 refusal handling + window splitter +
   concatenation/sort in `genesisData.php` (single file).
2. Client text: `src/services/agentTools.ts` description, prompts en/de.
3. Docs: `docs/agent-assistant.md`, README GENESIS note.
4. Recipes: update GENESIS-wide column teachings (en/de) — separate
   task; agent-assistant spec untouched (tool list unchanged).
5. Live smokes: (a) 63911-0005 verbatim labels; (b) 82111-0010
   (wide-Merkmal, small); (c) 61241-0001 (regression single window);
   (d) 61111-0006 10-Steller split merge (count + label spot checks);
   (e) static-deployment 503 path unchanged.
6. Spec delta sync at apply time (`openspec sync`-style delta merge
   into `openspec/specs/dataset-search/spec.md`).

Dependencies removed: none (the `datencsv` format usage is dropped, but
it is an API-side format string, not a package).

## Risks / Trade-offs

- Payload size: long format answers are larger than the old wide ones
  (widest tables ~21 tokens/row). Accepted: the loadJSON path turns them
  into a dflib frame the same way; agents group instead of reading
  100+ columns.
- Window count for very wide time spans: each window = 1 serialized
  API call; the flock deadline (20 s) applies per CALL, and the bridge
  request just takes longer — worst case is bounded by the number of
  single-year windows (annual tables: ~35). Acceptable for the
  teaching use case; document the latency.
- destatis serving inconsistencies (a truncated ZIP on an oversized
  request) are MET by never issuing oversized requests after the first
  refusal; the truncated answer can only occur once, before the split
  learns the table is big — mitigated by the deterministic split
  geometry (identical re-requests start at the same windows).
