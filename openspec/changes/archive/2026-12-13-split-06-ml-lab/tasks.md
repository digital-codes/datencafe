# Tasks

## 1. App: TensorFlow removal (datencafe: `src/components/popovers/`, `src/components/WorkFlow.vue`, `src/views/InfoPage.vue`, `src/classes/WebCam.ts`, `src/assets/nodes/nodeTypes.json`, `package.json`, `package-lock.json`, `.gitignore`)

- [x] 1.1 Re-scan for imports before removal: `rg -l "dfconverters|@tensorflow" src tests` — verify only `CamPop.vue`/`SketchPop.vue`/`InfoPage.vue` reference them (record the scan output; if any other file appears, stop and surface it)
- [x] 1.2 Delete `src/components/popovers/CamPop.vue` + `src/components/popovers/SketchPop.vue`; strip their toolbar buttons (both toolbars), `sketchOpen`/`camOpen` state, dismiss/close handlers, template slots and component imports from `src/components/WorkFlow.vue` — verify: `rg -n "CamPop|SketchPop|sketchOpen|camOpen" src/components/WorkFlow.vue` returns nothing
- [x] 1.3 Delete the commented tf + StringUtils scratch block in `src/views/InfoPage.vue` (StringUtils stays as a service if used elsewhere — check before) — verify: `rg -n "tensorflow" src/views/InfoPage.vue` empty, `npx vue-tsc --noEmit` clean
- [x] 1.4 Remove the `sketch`/`webcam` placeholder entries (incl. `expert` flags) from `src/assets/nodes/nodeTypes.json`, delete `src/classes/WebCam.ts`, remove the factory sketch case (`rg -n "Invalid class type" src` for context) — verify: node class list test (`npm test -- src/classes/classData.json`-driven path or the node selection test) stays green
- [x] 1.5 `package.json`: drop `@tensorflow/tfjs`, the `dfconverters` github dependency, the `@tensorflow/tfjs-node@4.22.0` allowScripts line, and the dfConverters allowScripts entry if now unused; `.gitignore`: drop the deprecated `!vendor/xlsx-0.19.3.tgz` line; `npm install` — verify: lockfile refreshed, `npm ls @tensorflow/tfjs dfconverters` resolves to nothing, `rg -rn "@tensorflow|dfconverters" src` empty
- [x] 1.6 Audit + size record: run `npm audit --omit=dev` BEFORE the install (from the pre-change tree) and after — record production finding count (expect 7 → 0, honest numbers only); record the bundle delta from `npm run bundle` before/after output
- [x] 1.7 Gate: full offline suite `npx vitest run --exclude tests/realProvider.test.ts --exclude tests/agentModelSession.test.ts 2>&1 | tee /tmp/opencode/vitest-last.log` + `npm run typecheck` — verify: all green with the retained log referenced in the record

## 2. Legacy record (datencafe: `docs/ml-tensorflow-legacy.md`)

- [x] 2.1 Write `docs/ml-tensorflow-legacy.md` BEFORE deleting `info/ml/`: the CamPop/SketchPop data flow (fromPixels/webcam → tfConverters helpers → component-internal state; what a node-bound revival would need: popovers bound to node ids, `providers.update(<nodeId>)` + `UPD-<nodeId>`), `dfconverters` 0.2.3 helper semantics (`resizeNormalized`, `tensorToImageData`), the `tfImage` demo shape (16x16 conv net, two-class softmax), the convnetjs CIFAR-10 reference URL, and the ml-lab requirement headings from the retired change/umbrella spec — verify: document exists, cites the pre-removal commit hash for rehydration (`git show 7dea777:<path>` sanity-checked for one file)
- [x] 2.2 Verify each legacy doc path via `git log --oneline -1 <removed-file>` rows in the doc's rehydration table — verify: at least CamPop.vue, SketchPop.vue, WebCam.ts, info/ml/tfImage listed with their last commit

## 3. info/ curation (datencafe: `info/`, `docs/info-oer-index.md`)

- [x] 3.1 Extract PDF text BEFORE deletion into `docs/info-oer-index.md`: per PDF — title, source URL (recover from the saved `.htm` copies), byte size, `pdftotext <pdf> -` extract (bounded excerpts; note honestly if a PDF has no text layer) — verify: the index covers all four PDFs
- [x] 3.2 Delete `info/oer/` (PDFs, `.htm` saves, `Crashkurs …-Dateien/` assets, the Zürich `.htm`), `info/ml/` (tfImage incl. its `package-lock.json`, tf+brain, machine-learning-with-js, knn, unsupervised, ideas.md), `info/plotly/`, `info/viz/`, `info/relDb/`, `info/geoAnon/`, `info/menu.md`, `info/dynamicHtml.md`, `info/dynamicHtml.html`, `info/ml.md`, `info/ml-brain.md`, `info/ml-tf.md`, and the duplicate `info/data/ckanApi/table.html` (`.md` stays) — verify: `du -sh info` drops from ~17.3 MB to well under 1 MB; kept list intact (`info/data`, `info/echarts`, the mentioned `.md` notes)
- [x] 3.3 README link check: `rg -rn "info/" README.md docs/*.md src 2>/dev/null` — verify no doc references a deleted path (fix links that do)

## 4. Umbrella ml-lab retirement (datencafe: `openspec/changes/datencafe-modernization/`)

- [x] 4.1 Delete `openspec/changes/datencafe-modernization/specs/ml-lab/` and remove task group 8 (`8.1`–`8.7`) from its `tasks.md`; add a dated retirement note to the umbrella's `tasks.md` ("ML lab retired — owner decision 2026-12-13, split-06; see docs/ml-tensorflow-legacy.md") — verify: `openspec status --change datencafe-modernization --json` still parses; `rg -rn "ml-lab" openspec/changes/datencafe-modernization` only matches the retirement note
- [x] 4.2 Re-count the umbrella's open tasks for the hand-over (the 73 → the new number) — verify: number recorded in this change's archive review note
  - recorded: 66 open tasks (was 73; the 7 ml-lab tasks retired)

## 5. Final gate (datencafe: repo root)

- [x] 5.1 Full offline suite + typecheck + web bundle (`npx vitest run --exclude tests/realProvider.test.ts --exclude tests/agentModelSession.test.ts | tee /tmp/opencode/vitest-last.log`, `npm run typecheck`, `npm run bundle`) — verify: suite green per the retained log; bundle archive fresh with the reduced size recorded
- [x] 5.2 Reconcile the change artifacts with what was actually removed (proposal "What Changes" vs reality — anything discovered mid-apply becomes an artifact edit, not just docs) — verify: `openspec validate split-06-ml-lab` reports 0 errors
  - reconciliation notes (2026-12-13): (1) the WorkFlow toolbar had NO active sketch/cam buttons — the popovers were fully unreachable code (removed accordingly); (2) `StringUtils` service stays (in-house, not ML-related) though its only consumer was the deleted scratch; (3) `info/data/ckanApi/table.html` duplicate removed alongside the specced deletions; (4) found during umbrella retirement: the datencafe-modernization change carries THREE deltas that now collide with merged main specs (agent-assistant, data-engine, node-graph-editor ADDED duplicates) — pre-existing bookkeeping drift (handover item 7: umbrella reconcile), NOT part of this change; surfaced to the owner for the umbrella decision (rescope/archive).
  - owner decision 2026-12-13: the umbrella is SUPERSEDED by the shipped state and was
    archive-moved as 2026-12-13-datencafe-modernization (skip_specs + supersession note;
    remaining 66 tasks closed by supersession); plotly retired by echarts (info/plotly already deleted in 3.2).

## Workflow follow-up

- Archive after owner review: `openspec validate split-06-ml-lab && openspec archive split-06-ml-lab --yes` (skip_specs change — no main-spec merge).
- Note the audit/bundle numbers and the retirement in the next hand-over doc.
