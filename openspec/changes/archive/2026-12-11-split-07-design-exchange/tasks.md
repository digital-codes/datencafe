# Tasks

## 1. Serialisation module (`~/repos/datencafe/src/services/designDoc.ts`)

- [x] 1.1 Create `src/services/designDoc.ts`: 0.8 document types (flow nodes as `{id, position, visuals, classname}`, edges as `{id, from, to, toPort?, label?}`), `DESIGN_VERSION = "0.8"` and supported-versions map; verify `npm run typecheck` passes
- [x] 1.2 Implement `validateDesign(design, classInfo)` returning per-section issues (sections present, version known, unique node ids, edges reference declared nodes, `toPort` declared by class ports, classname known, `data` entry shape, `story` object) and add `tests/designDoc.test.ts` covering happy path and each refusal; verify `npx vitest run tests/designDoc.test.ts` passes
- [x] 1.3 Implement `migrateV07toV08(design)` reading the legacy cytoscape `elements` shape (array and grouped form; visuals from `data.type`, classname from `data.typeName`, edges from `source/target/port`, occupancy dropped) and test it against a 0.7 fixture asserting the migrated document validates and equals the direct 0.8 build; verify via the designDoc test suite
- [x] 1.4 Implement `topoOrder(nodes, edges)` (stable Kahn, document-order tie-break, cycle-safe) and `buildFlowSection(...)` (deterministic, id-sorted, positions rounded) and test shuffled-order and cycle fixtures plus byte-stable round trip (build → validate → build stays identical); verify via the designDoc test suite

## 2. Import/export rewrite (`~/repos/datencafe/src/components/WorkFlow.vue`)

- [x] 2.1 Bump `src/services/GlobalDefs.ts` `Version` to `"0.8"` and rewrite `initFlow` to validate (refuse with per-section messages before any mutation), migrate 0.7 input, then set story/next, build the canvas graph and run `providers.init`; verify typecheck and the vitest suite stay green
- [x] 2.2 Instantiate nodes in `designDoc.topoOrder` sequence (visuals/styles + `portsMap` occupancy, config restore, `configured` flag, generator auto-run check skipping realtime per the split-05 guard, `msgOn`), restoring `specs` per node, and drop the `DelayTimer(1000)` race keeping the per-root settle delays; verify typecheck and the vitest suite stay green
- [x] 2.3 Rewrite `generateFlowUrl` to export the `designDoc.buildFlowSection` flow section with `version: Version` (0.8), keeping per-node entries in `nodes` and the full/lightweight data behaviour; verify typecheck and the vitest suite stay green

## 3. Choice preservation (`~/repos/datencafe/src/classes`)

- [x] 3.1 In `DcNode.ts`: include `specs` in `json()` and extend `restoreCurrents` with the free-form (non-select) option rule (restore stored `current` when the option id still exists); verify `npm run typecheck` passes
- [x] 3.2 In `JoinData.ts`, `RenameCols.ts`, `GrpItems.ts`, `AddCols.ts`: capture stored options before the specs-driven option rebuild and merge them back via `restoreCurrents`, and defer (keep options) instead of clearing them when inputs are missing; verify `npm run typecheck` passes and run the affected vitest tests, deliberately updating any assertion that demanded the old wipe behaviour
- [x] 3.3 Add `tests/designRoundTrip.test.ts`: fixture design with joindata + renamecols + grpitems + viz + realtime nodes and providers store — assert join keys, rename maps and group-by choices survive a shuffled-order import (specs restore + rebuild merge), lightweight import defers without clearing, realtime never auto-connects, and export→import reproduces graph, configs and story; verify `npx vitest run tests/designRoundTrip.test.ts` passes

## 4. Documentation and integration check (`~/repos/datencafe/docs`)

- [x] 4.1 Write `docs/design-json.md` documenting the 0.8 format (sections, flow shape, deterministic ordering, validation errors, 0.7→0.8 one-shot migration, choice-preservation limits) and link it from the README; verify the documented paths/commands exist as written
- [x] 4.2 Run the full suite `npm test` and `npm run typecheck` in `~/repos/datencafe` and record the round-trip result plus the settled owner decision (version break 0.8, story metadata untouched) in phase notes in `~/projects/datencafe-upgrade/docs`; verify both commands exit 0
