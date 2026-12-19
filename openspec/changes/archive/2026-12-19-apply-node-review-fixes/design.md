# Design

## Context

The owner's Solutions live in `docs/node-function-review.md` (observations
1–10; 7 = no-op). All touched code was fact-sheeted during
`add-node-function-descriptions` (per-class verification against
implementation + popovers), so every fix below has a precise anchor. Full
motivation: proposal.md.

## Goals / Non-Goals

**Goals:** behavior matches the review document; failures become visible;
the bridge works end-to-end; dead stubs gone.

**Non-Goals:** RealTime internals (decided no-op), any new node features,
fn-text rewording beyond the five named classes, bridge upload-routing
changes (already specced and working).

## Decisions

1. **Info texts are content fixes, no spec delta** — they align the texts
   with the existing agent-assistant "catalog fidelity" requirement. Five
   texts change: randomgen, kmeanscluster, histoplot (en+de info), datainfo
   (en+de info "pass-through" wording → "statistics frame") and the datainfo
   `function` text (fill-value semantics). de texts mirror the en wording.
2. **Bridge fix anchors** — remove the duplicate emits in
   LoadCsv.ts:112-114, LoadJson.ts:88-92, LoadText.ts:109-111,
   LoadGeo.ts:100-102 (fetchFile step 3 owns the signal); `openIframe`
   guard `if (url == "")` → `if (!url)` so the undefined-payload case
   ignores instead of clicking a garbage href (a unit-testable extraction:
   move the guard decision into `dataBridge.ts` as an exported pure helper
   `bridgePayloadOk(payload)` so the handler stays thin and the fix is
   testable without the canvas); the hint renders as an `alert()` naming
   node + `bridgeName(nodeId, url)` — consistent with the loaders' alert
   style (no toast system exists).
3. **DataInfo fill semantics with the value-pop contract kept** — CfgValue
   popover seeds from `.value` and `configure` writes `.value` (DataInfo's
   configure override); the agent seam (`mapCurrents`) writes `.current`.
   Fix: configure + compute read from a normalized accessor
   (`current ?? value`), write to BOTH fields so state, agent seam and
   export agree; min/max clamps removed; the `Alert` catch message ("Try to
   set 'FILL' option") reworded; `df.fillNA(fillValue)` with fillValue =
   the configured number; `0` = off (documented in fn + recipe:
   `{fillna: 4}` fills 4 — the recipe previously taught `{fillna: 1} → 0`).
4. **LoadGeo guard mirrors LoadJson** — `has type && type == FC && features
   array` → else alert + node warning (meta.warning, like loadjson writes)
   + return; inverted-check comment (review obs. 4) resolved; keep
   truncation/CRS untouched. The upload path shares saveContent, so both
   paths gain the guard.
5. **Stub deletion after reachability proof** — grep imports/tests/NodeFactory
   for ScalarMath/SelCell/SelCols/SetValue (plus SelCellByFeature/
   SelCellByIndex, same 29-line stub shape); delete only orphan files and
   any dangling references in `mkClassList.py`/`generateClassList.mjs`.
   Tags nothing in specs (dead code).
6. **Tests** — jsdom alert spy pattern from the existing loader tests;
   DataInfo fill via a small frame with NA cells (assert count/mean after
   fill=4 vs 0); onerror via a mocked FileReader guarding; LoadJson
   extension refusal via upload(file) with `.geojson` name; LoadGeo guard
   via saveContent with the three malformed payloads; bridge helper pure
   tests. Suite + vue-tsc remain the gate.

## Risks / Trade-offs

- [Alerts annoy in test runs] → existing tests already stub alert.
- [DataInfo double-write drift] → single accessor + both-fields write
  documented in the class comment; the schema test (fn text) keeps the
  contract visible.
- [Stub deletion reaches the classlist scripts] → reachability grep first;
  scripts reference classnames, not files — update if they import the files.

## Migration Plan

Pure behavior fixes; no stored-design migration (fill option default 0 is
preserved). Rollback = revert.

## Open Questions

(none — owner Solutions are recorded verbatim in the review document.)
