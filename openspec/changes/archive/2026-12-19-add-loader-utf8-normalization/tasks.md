# Tasks

## 1. Decoder core

- [x] 1.1 Extend `src/services/textDecode.ts`: strip a UTF-8 BOM on the
      strict path; keep exported signature `decodeText(bytes): string`
      (LoadText-compatible).
- [x] 1.2 Unit tests: valid UTF-8 passthrough (BOM and BOM-less), latin-1 /
      windows-1252 umlaut bytes fall back correctly, mixed newline content.

## 2. TestFetch byte contract

- [x] 2.1 `src/services/TestFetch.ts`: switch the `csv` and `json` cases to
      raw bytes (`arrayBuffer`), aligning with the existing `text` case and
      its documentation comment.
- [x] 2.2 Update/extend tests asserting the byte contract for `csv`/`json`
      (`tests` fetch-type expectations).

## 3. Loader integration

- [x] 3.1 `LoadCsv`: URL path decodes `fetchResult.data` with `decodeText`
      (string data tolerated); upload path reads `arrayBuffer` +
      `decodeText`.
- [x] 3.2 `LoadJson`: URL path decodes bytes then `JSON.parse` (same frame
      builder as before); upload path `arrayBuffer` + `decodeText` + parse.
- [x] 3.3 `LoadGeo`: URL path decodes json-type bytes + parse (keep the
      FeatureCollection validity check unchanged); upload path switches
      `readAsText` to `readAsArrayBuffer` + `decodeText`.
- [x] 3.4 `LoadExcel`: no behavior change; keep byte stream + xlsxreader.

## 4. Fixtures and loader tests

- [x] 4.1 Add `public/data/sampleLatin1.csv` (windows-1252 bytes, umlaut
      column names + values) and a small windows-1252 JSON fixture; document
      the byte encoding in the file header comment (simple.csv pattern).
- [x] 4.2 Tests: LoadCsv URL + upload produce umlaut columns/cells from the
      latin-1 fixture; LoadJson parses latin-1 bytes; LoadGeo accepts a
      windows-1252 FeatureCollection; LoadExcel workbook with umlaut headers
      yields clean strings.
- [x] 4.3 Regression: valid UTF-8 fixtures produce identical frames to
      before (existing loader tests stay green unchanged).

## 5. Docs and agent surface sync

- [x] 5.1 `nodeTypes.json`: loadcsv/loadjson/loadgeo info texts (de/en) +
      `function` texts mention the automatic umlaut-safe normalization.
- [x] 5.2 `docs/agent-assistant.md` capability table + loader notes; README
      data-loading section; recipes unchanged unless they name the encoding.
- [x] 5.3 Run gates: `npx vue-tsc --noEmit` clean, full `npx vitest run`
      green, `npm audit` unchanged.
