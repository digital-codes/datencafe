# Design: split-06 (drop unused ML/tensorflow, curate info/)

## Context

The sole TensorFlow consumers are `SketchPop.vue`/`CamPop.vue` (dead-end
toolbar demos — frames never reach `/providers`), the commented scratch in
`InfoPage.vue`, and the `dfconverters` dependency whose tf/tfjs-node chain
carries the root manifest's only production audit findings. The repo-root
`info/` directory is runtime-independent (nothing in `src/` references it;
the InfoPage renders from `src/assets/info/*.md`). Third-party deps
removed by this change: `@tensorflow/tfjs` (root), `dfconverters` (github
dep); transitively `@tensorflow/tfjs-node` + `tar` + `@mapbox/node-pre-gyp`
+ `adm-zip` + `glob`/`rimraf` advisory chain. None added.

## Goals / Non-Goals

**Goals:** empty the production npm-audit list; delete the Dependabot
noise manifests; shrink the repo (−17 MB of binaries) and the bundle; keep
an honest retrieval path for every removed idea.

**Non-Goals:** see proposal's out-of-scope list.

## Decisions

1. **Delete, not rewrite, the popovers.** Their frames never entered the
   pipeline and the owner decided full removal. A revivable sketch/webcam
   source node belongs to the legacy document's "how to revive" section
   (bind popovers to node ids, `providers.update` + `UPD-<id>`), not to
   this repo today. *Alternative considered:* canvas-native rewrite —
   rejected: maintains two dead-end demos for no kept feature.
2. **`skip_specs: true`.** No capability spec governs the removed
   surfaces (predates OpenSpec, unreachable placeholders); behavior
   visible to users does not change. `openspec validate` accepts the
   zero-delta change with the marker.
3. **Legacy doc over git-only memory.** `docs/ml-tensorflow-legacy.md`
   records: the popover data flow, the exact `dfconverters` helper
   semantics (`resizeNormalized`, `tensorToImageData` — from the 0.2.3
   tree), the tfImage demo shape, the convnetjs reference URL, and the
   ml-lab requirement set (headings) — plus the pre-removal commit hash
   where full source still exists. Rehydration = `git checkout <hash> --
   <paths>`.
4. **PDFs leave the repo; index + extracts stay.** `pdftotext` (present in
   the environment) extracts per-PDF text into `docs/info-oer-index.md`;
   source URLs are recovered from the saved `.htm` copies before deletion.
   *Alternative:* git-lfs or a separate assets repo — rejected: the
   documents are externally published (URLs exist); 16.6 MB of binaries in
   a source repo was the exception, not the rule.
5. **info/ keep-list is feature-anchored.** Keep exactly the notes that
   document kept app surfaces (CKAN/data APIs, echarts, jwt/i18n/auth,
   realtime/ws, dataLiteracy/sustain/labels/stories teaching notes).
   Remove chat-era dumps, dropped tech (plotly, ionic router/menu),
   duplicate formats (`dynamicHtml.html`, ckanApi `.html` next to `.md`,
   tfImage `main.ts`_ vs `main.js`). Git history retains everything.
6. **Umbrella reconciliation is part of this change** (not deferred
   bookkeeping): delete `openspec/changes/datencafe-modernization/specs/
   ml-lab/` and task group 8 entries there, with a one-line retirement
   note dated 2026-12-13 — otherwise a future umbrella archive would
   merge an ml-lab capability nobody will build.

## Risks / Trade-offs

- [The app imports something from `dfconverters` that I did not find]
  → the apply tasks re-scan `src/` for `dfconverters` imports before
  removing the dependency; any unexpected import surfaces there, before
  the lockfile changes.
- [tfjs is accidentally load-bearing in a kept path (e.g. type-only
  imports)] → full-suite offline run + `vue-tsc` + bundle build gate the
  removal; `mkClassList`/build errors would name the file.
- [PDF text extraction quality varies (scanned pages)]
  → the index records extraction status per file honestly; if a PDF has
  no text layer, the index says so and lists the source URL instead.
- [Removing nodeTypes entries breaks saved designs containing the
  placeholder nodes] → sketch/webcam were `implemented: false`
  placeholders never creatable through the factory (it throws); no real
  design can carry them.

## Migration order

1. App removal + lockfile (npm install) → suite/typecheck/bundle gates.
2. Legacy + OER-index documents (extract BEFORE deleting binaries).
3. info/ deletions.
4. Umbrella ml-lab retirement.
5. Records: audit numbers before/after, bundle size before/after, suite
   log reference.

## Third-party dependencies

- Removed (root manifest): `@tensorflow/tfjs@4.22.0`, `dfconverters`
  (github digital-codes/dfConverters#semver:~0.2.3).
- Transitive removals: `@tensorflow/tfjs-node` chain (`tar`,
  `@mapbox/node-pre-gyp`, `adm-zip`), dfconverters helpers.
- Added: none.

## Open Questions

None — scope decisions taken with the owner (delete popovers, curate
info/, PDFs out with index + extracts).
