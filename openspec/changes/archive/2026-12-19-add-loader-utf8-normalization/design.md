# Design

## Context

The loader family already has the correct pattern in production: LoadText
fetches with the `text` TestFetch type, receives raw bytes, and decodes with
`decodeText` (`src/services/textDecode.ts`: strict UTF-8 via
`TextDecoder('utf-8', { fatal: true })`, windows-1252 fallback). The other
loaders predate that discipline: TestFetch forces UTF-8 strings for `csv`
(`r.text()`) and parsed objects for `json` (`r.json()`), and the upload
paths use `file.text()` / `readAsText`. The cors proxy
(`corsProxyExec2.php`) streams the ORIGINAL bytes, so all server plumbing
already is byte-exact; only the client boundary mangles encodings.

## Goals / Non-Goals

- Goals: one decode discipline for every byte-to-text boundary of the file
  loaders; column names and cell values mojibake-free; agent-visible state
  consistent; no server changes; no new dependencies.
- Non-Goals: charset detection libraries, repairing double-encoded strings
  inside binary formats, BOM generation, proxy changes (see proposal).

## Decisions

### D1: Single decoder, extended, reused — not per-loader copies

`decodeText` stays the only decoder. Extend it minimally: strip a UTF-8 BOM
(strict path), and treat the windows-1252 fallback as the document for
latin-1 content (cp1252 covers the printable latin-1 range). Loaders import
it; no copy-paste into class code.

- Alternative rejected: decode inside TestFetch (it would need the same
  decoder anyway and duplicate the fallback at two layers).

### D2: TestFetch returns bytes for text-ish types

`csv`, `json`, `text`, `xls` all return `arrayBuffer`-derived bytes;
`LoadCsv.load` already handles both string and bytes and keeps its
differential, but callers adopt `decodeText(fetchResult.data)` uniformly.
`json` stops returning a parsed object — loaders own `JSON.parse` after
decoding (LoadJson already parses uploads; the URL path switches to the same
text-parse route).

- Consequence: LoadGeo (URL geojson via the json type) and LoadJson share
  the same byte→decode→parse sequence.

### D3: Upload paths read bytes

`LoadCsv.upload` / `LoadJson.upload` switch `file[0].text()` to
`arrayBuffer()` + `decodeText`; `LoadGeo.upload` switches
`reader.readAsText` to `readAsArrayBuffer`. LoadExcel keeps
`readAsArrayBuffer` + xlsxreader (unchanged).

### D4: LoadExcel asserted, not rewritten

xlsx cells are UTF-8 XML inside the zip; xlsxreader yields strings. The
change only pins a regression test that a workbook with umlaut headers
produces clean column names (no rewrite, no heuristic repair).

## Risks / Trade-offs

- windows-1252 false positives: bytes that are invalid UTF-8 but meaningful
  in some other single-byte charset decode slightly wrong. Accepted — this
  is the LoadText behavior the owner already validated for umlaut corpora.
- Performance: one extra strict decode pass for already-UTF-8 files; the
  decoder short-circuits on valid UTF-8 (no observable cost at file scale).
- Empty-map round-trip: not affected (noJSON payload carries objects; only
  strings cross the decode boundary).

## Migration Plan

1. Extend `decodeText` (BOM strip), keep the exported signature compatible
   (LoadText untouched).
2. TestFetch byte contract for `csv`/`json`.
3. Loader-side decode integration (LoadCsv, LoadJson, LoadGeo) URL + upload.
4. Fixtures: latin-1 CSV/JSON with umlaut header + values (committed as
   utf-8 sample files plus a windows-1252 byte fixture like the existing
   `sampleText-1252.txt`).
5. Tests per loader (URL bytes + upload), LoadExcel assert test.
6. Docs sync: nodeTypes info/function texts (de/en), agent-assistant
   capability table, README loader section.

## Open Questions

- None; owner framing ("all file loaders, column names + cells, automatic")
  is covered by D1-D4.
