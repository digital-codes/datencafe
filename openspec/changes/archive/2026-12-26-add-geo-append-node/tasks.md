# Tasks: add-geo-append-node

## 1. Node implementation

- [x] 1.1 `src/classes/GeoAppend.ts`: ports A/B (featureset in), mixed
      pop with no options, `updated()` publishes
      `{...A, features: [...A.features, ...B.features]}` with the family
      providers/signals pattern; honest port diagnostics on wrong
      payloads; `configured = true` on success (verified: vitest class
      test — two stub providers publish, stacked order, properties kept)
- [x] 1.2 Feature cap: combined set truncated at
      DATASET_LOADGEO_FEATURE_MAX with the explicit truncation note
      (verified: vitest pin with >cap fixtures)

## 2. Registry + catalog

- [x] 2.1 nodeTypes.json entry (expert, group processing, out
      featureset, icon MergeData.png, en/de function+info within the
      600/300 digest bounds), NodeFactory case, WorkFlow INPUT_PORTS
      `geoappend: ["A", "B"]` (verified: nodeTypes/registry tests + catalog
      digest bounds green)
- [x] 2.2 DAG interplay: stale until both inputs valid; no publish on
      one-sided input (verified: pipeline-dag test pin)

## 3. Surface + docs + gates

- [x] 3.1 CDP smoke: two loadwfs/loadgeo sources -> geoappend ->
      stacked FeatureCollection renders on pointmap; screenshot evidence
      (verified: session log)
- [x] 3.2 Docs: agent-assistant capability/port rows, README geo
      sentence (verified: docs crosscheck — no stale "no geo combine"
      claims)
- [x] 3.3 Full gates: vue-tsc clean, vitest green (verified: outputs)

## Workflow follow-up

- Owner review of artifacts before apply.
- Deploy = frontend rebuild only.
