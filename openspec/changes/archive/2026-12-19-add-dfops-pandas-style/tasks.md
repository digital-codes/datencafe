# Tasks

## 1. DfOps node (`src/classes/DfMath.ts`, `src/assets/nodes/nodeTypes.json`)

- [x] 1.1 Repurpose `DfMath.ts` as class `DfOps` (superclass ports
  `["A"]`, output `dataframe`, providers registration, signals contract
  mirroring AddCols), keep classname `dfmath`; update the `dfmath`
  de/en catalog labels to the derived-column wording and confirm
  `implemented: true`; verify `npm run build` passes and the class is
  registered in the built class list.
- [x] 1.2 Implement the option model (three line blocks with
  mode/columns/operator/scalar/conversion/target controls, idle default)
  and the schema-driven config rebuild with `restoreCurrents` semantics;
  verify via unit test that a rebuild keeps stored selections for
  options that still exist and resets mode-dependent controls on schema
  change (`tests/dfOps.test.ts`).
- [x] 1.3 Implement proposal defaults (two-col division prefills line 1,
  scalar proposal on line 2, parse/format proposal on line 3, sampled
  from up to 20 input rows) and the prefilled editable target names;
  unit-test the proposals against a mixed-type fixture
  (`tests/dfOps.test.ts`).
- [x] 1.4 Implement line evaluation in line order (numeric coercion via
  numOrNaN, division-by-zero → NaN, parse → NaN fallback,
  `to-year-string` integral format, in-place conversions, collision-
  suffixed appended names) and the downstream publish
  (`providers.update`, `StorageTypes.DATAFRAME`, NODEANIMATE + UPD
  emission); unit-test `df["ratio"] = a/b`, `<col> * 2`, parse and
  format lines including NaN cases (`tests/dfOps.test.ts`).
- [x] 1.5 Verify the config popover renders the three line blocks
  usable at 375px portrait (CDP check like the popover-fit rounds) —
  controls reachable, no clipping; adjust `pop`/option vocabulary only
  if the existing mixed popover rendering breaks.

## 2. AddCols merge-only cleanup (`src/classes/AddCols.ts`)

- [x] 2.1 Remove the Add/Sub/Mul/Div values from the rebuilt value list
  and delete the four arithmetic cases in `updated()`; unit-test that a
  rebuilt config offers Ignore/Only-A/Only-B/Append only for numeric
  common columns (`tests/` — extend the nearest AddCols/agg test file or
  a new block in `tests/dfOps.test.ts`).
- [x] 2.2 Pin the legacy fallback: import/configure a design whose
  stored addcols selection uses a removed operator value and assert the
  option lands on `Ignore` with the merge selections preserved
  (`tests/`).

## 3. Integration + gate

- [x] 3.1 CDP end-to-end on the dev server: place one source (LoadCsv
  with string numerals), wire DfOps (dfmath entry), run parse line then
  ratio line, confirm the derived column in the node peek and a
  downstream consumer; confirm AddCols on the same design merges without
  arithmetic values; screenshots in `/tmp/opencode/`.
- [x] 3.2 Full gate: `npm run build` (vue-tsc) + `npx vitest run`
  green; docs sync (`docs/analysis.md` if it catalogs nodes,
  `README.md` processing section if it lists df nodes) + todo.md DONE
  record per the AGENTS.md discipline.

## Workflow follow-up

- Archive the change after the project's review requirements are
  satisfied.
