# Design

## Context

See proposal.md "Why". The defect is isolated to worksheet-part resolution in
`~/repos/xlsxReader/src/XlsxReader.ts` (`readWorksheetByName` builds
`xl/worksheets/sheet${sheetId}.xml` from the workbook's `sheetId` attribute).
The OOXML-defined mapping runs over the package relationships: the sheet
element's `r:id` refers to a `Relationship` in `xl/_rels/workbook.xml.rels`
whose `Target` names the worksheet part. Confirmed real-world mismatches:

| File | Sheet | `sheetId` | `r:id` -> Target | Current behaviour |
|---|---|---|---|---|
| regiomoveport-poi-2023 (open data) | `POI Liste` | 3 | rId1 -> `sheet1.xml` | error: part "sheet3.xml" not found |
| datencafe `public/data/good.xlsx` | `alter-0-3 (2)` | 2 | rId1 -> `sheet1.xml` | silently reads `sheet2.xml` (other sheet, 1 garbage column) |
| datencafe `public/data/bad.xlsx` | `Kohlendioxid-Daten` | 17 | rId2 -> `sheet2.xml` | failure whenever that sheet is selected |

The library's public API (`getWorksheetNames`, `readWorksheetByName`) is
unaffected in shape; only name -> part resolution changes. datencafe consumes
the library from git (`github:digital-codes/xlsxReader#semver:~0.1.0`, locked
at `8fae2a4` = current `main`); the fix therefore ships as a patch release of
the companion repo, not as a datencafe code change (phase-01 rule: extend
xlsxReader itself, not the call sites).

## Goals / Non-Goals

**Goals:**
- Correct sheet name -> worksheet part resolution per the package
  relationships, covering relative targets (`worksheets/sheet1.xml`) and
  pack-absolute targets (`/xl/worksheets/sheet1.xml`).
- Graceful fallback to the legacy heuristic when relationships data is absent
  or unresolvable, so minimal/synthetic packages keep working.
- Regression coverage in the xlsxReader test suite for both observed failure
  modes (missing part, wrong part).
- Updated dependency pin in datencafe and verification against the three
  failing datasets.

**Non-Goals:**
- No dtype/date coercion changes, no new parsing features, no performance or
  streaming work, no API changes, no dependency additions in either repo.

## Decisions

**D1. Resolve via `xl/_rels/workbook.xml.rels`, keyed by sheet `r:id`.**
Parse the relationships part after `xl/workbook.xml`; for the matching sheet
take `Relationship[@Id = r:id]/@Target`. Alternatives considered:
- Scanning `xl/worksheets/*.xml` for a sheet-name attribute: the worksheet XML
  does not carry the sheet name; not viable.
- Renaming parts on read / rewriting the package: heavier, unnecessary.
Rels parsing costs one extra small XML parse per `readWorksheetByName` call.

**D2. Target normalisation.** The relationship `Target` is relative to the
relationship's base (`xl/`). Handle the observed writer variants: strip a
leading `/`, resolve `../` segments against `xl/`, accept both
`worksheets/sheet1.xml` and `/xl/worksheets/sheet1.xml` to the same part.

**D3. Fallback keeps today's behaviour.** If `xl/_rels/workbook.xml.rels` is
missing, or no relationship matches the sheet's `r:id`, fall back to
`xl/worksheets/sheet${sheetId}.xml` before throwing. Previous releases loaded
such packages by coincidence; the fallback preserves that without inventing a
new failure mode. (For single-sheet generated packages the legacy path is
usually correct.)

**D4. Fix lives in xlsxReader, consumed via semver-compatible patch.**
`package.json` pin `~0.1.0` already admits a `v0.1.1` tag; owner pushes and
tags (git-package-sources convention, see archived change
`2026-12-13-git-package-sources`). datencafe only re-locks the resolved
commit. No third-party dependency is added or removed by this change — jszip
remains the library's only runtime dependency and axios its only other
dependency (test tooling untouched).

**D5. Synthetic regression fixtures instead of committing third-party data.**
The existing harness stubs `fetch` against `test/assets/<filename>`. Fixtures
are generated minimal packages (2-3 sheets with deliberately mismatched
`sheetId`/file ordinals, one pack-absolute target, one rels-less package)
built with jszip in a small generation script committed next to them.
Rationale: the RegioMovePort export's license terms make blanket commit of
the real file inadvisable; synthetic fixtures isolate the behaviour. The real
datasets are covered during datencafe-side verification (`public/data/`
files are already in that repo; the open-data URL is checked manually).

**D6. Remove stray debug logging.** The parsing path currently emits
`Header:`, `#sheets:`, `Sheet ID:`, `Sheet Path:` via `console.log` on every
load (app-console noise in a teaching tool); those lines go away with the fix.

## Migration Plan

Order matters only for the tag/lockstep step:

1. Implement + test the fix in `~/repos/xlsxReader` (no datencafe change yet).
2. Owner reviews, pushes `main`, tags `v0.1.1`, pushes the tag.
3. datencafe: `npm install` / `npm update xlsxreader` so `package-lock.json`
   resolves the new commit; commit lock + package.json (pin string unchanged,
   `~0.1.0`).
4. Verify: run the xlsxReader vitest suite, then datencafe `npx vitest run`,
   then manually load the three datasets in the app (URL, good.xlsx, bad.xlsx
   incl. a non-first sheet).
5. Rollback: revert datencafe's lock-only commit; the tag itself can be
   retired by re-locking, no runtime migration or data migration involved.

## Risks / Trade-offs

- [Relationship `Target` casing or `../` variants not observed yet] →
  normalisation covers the documented variants; synthetic fixtures include a
  pack-absolute case; the legacy fallback still resolves plain names.
- [Lockstep gap: pin bumped before tag exists] → tasks gate the datencafe
  step on `git ls-remote --tags origin` showing `v0.1.1`.
- [Rels parsing adds a DOMParser pass per sheet read] → negligible
  (relationships are tiny); part of the same zip already in memory.
- [jsdom/browser vitest flakiness in xlsxReader repo] → no harness changes;
  new tests follow the existing stubbed-fetch pattern.
