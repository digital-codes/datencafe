# Proposal

> Draft prepared at the end of the split-05 session (2026-12-11) from the
> umbrella plan (`docs/change-breakdown.md` phase 07) and the state left by
> phases 02–05 (compat shim in `pipelineGraph.ts`, `restoreCurrents`,
> realtime no-autoconnect guard). The next session should refine this via
> the normal propose flow (specs/design/tasks) before applying.

## Why

Phase 07 of the datencafe modernization (design exchange): one JSON document
currently carries the whole design (`version, flow, nodes, data, next,
story`) — export via `generateFlowUrl`, import via `initFlow`. Four gaps make
designs fragile:

1. **Schema debt (phase 04 debt, owner decision pending):** the `flow`
   section is still the old cytoscape-flavoured `elements` shape, bridged by
   the dataPipes compat shim (`pipelineGraph.ts`). Phase 04 explicitly left
   the choice — compat shim vs strict break — to this phase.
2. **Document-order import:** `initFlow` instantiates nodes in document
   order; join/rename/group nodes need their INPUT schemas before their
   saved selections can be applied, so a design whose list order does not
   match the data flow misconfigures them (the umbrella's
   dependency-ordered re-init requirement). `restoreCurrents` (split-03)
   preserves currents per node, but there is no deferred-configuration for
   schema-dependent nodes.
3. **Validation:** `initFlow` checks only the presence of the six fields and
   the `version` string equality against the `Version` const ("0.7"); no
   schema-level validation, no clear per-section errors.
4. **Versioning:** `Version` is a bare string compared for equality — minor
   schema evolution (adding fields) cannot be tolerated and old exports
   cannot be migrated deliberately.

## What Changes (draft — refine in design)

- **New serialisation (resolves the phase-04 open question):** replace the
  cytoscape-shaped `flow` with the deterministic dataPipes graph shape
  (`pipelineGraph.ts` shim becomes the migration path): nodes as
  `{id, position, visuals, classname}` + edges as `{id, from, to, toPort,
  label}`; owners choice on version bump (`0.7 → 0.8`) with **one-shot
  migration** of old documents at import (read old → new shape); export
  writes only the new shape.
- **Schema validation:** a documented JSON schema (version, sections, node
  classnames known, graph integrity: edges reference declared nodes, ports
  declared) validated on import with actionable per-section errors; wrong
  version → refused with a migration hint.
- **Dependency-ordered import:** topological ordering of the node list from
  the graph before instantiation (join/rename/group rebuild options after
  their inputs exist; realtime keeps the split-05 no-autoconnect guard);
  document order becomes irrelevant.
- **Choice preservation:** generalise `restoreCurrents` beyond viz nodes so
  every schema-dependent node's saved selections are applied after its
  inputs are built (deferred apply, no silent defaults).
- **Round-trip tests:** export→import equivalence runs in the unit suite
  (fixture designs incl. join/rename/group + realtime + vis nodes) and the
  headless smoke.

## Capabilities

### New Capabilities
- `design-exchange`: requirements copied from umbrella
  `datencafe-modernization/specs/design-exchange/spec.md`.

### Modified Capabilities
<!-- None (dataset-io's "Complete design export" overlap is intentional:
     graph/node/schema ownership lives here, data lives there — the split-05
     main spec's export requirement is unaffected). -->

## Impact

- **datencafe**: `src/services/pipelineGraph.ts` (shim → new serialisation
  module), `src/services/GlobalDefs.ts` (`Version` → 0.8 + migration map),
  `src/components/WorkFlow.vue` (`initFlow`/`generateFlowUrl` re-write),
  `src/classes/DcNode.ts` (`restoreCurrents`/deferred config), ctx/popover
  exporters unchanged (htmlDocs/pdf flow reads the live store).
- **Docs**: format documentation (`docs/design-json.md`), README; phase
  notes record the owner decision on the version break.

## Owner decisions this phase owes

- Version break policy: strict `0.8` with one-shot migration vs
  continued `0.7` + optional fields (design decides; the phase-04 hand-over
  expected the owner to decide here).
- Whether the sealed-state direction (riski pattern, decided in phase 05)
  influences story metadata carrying — none expected (story stays plain).

## Out of scope

- ML lab (06, deferred — see phase notes), agent assistant (08),
  mobile/devops items, any visual changes to the workspace.
