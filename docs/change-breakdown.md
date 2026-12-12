# Change breakdown — from one umbrella change to a sequence

`datencafe-modernization` is the **plan of record** (target-state specs +
design). Applying it in one go is too big, so it is executed as a sequence of
**8 smaller OpenSpec changes**, played one after another (owner decision:
coarser cut). The umbrella stays as the spec source; each phase below is a
separate change in this repo.

## Working model (agreed)

- **Separate repo, stay here for now** (`~/projects/datencafe-upgrade`); the change
  is not moved into the datencafe repo yet.
- **Local forks** (originally commit-only; since 2026-12-11 the work also
  goes **back to GitHub**):
  - `~/repos/datencafe` (target) and `~/repos/{dfLib,dfConverters,xlsxReader,dataPipes}`
  - remotes: `origin` = GitHub, `fork` = local bare mirror at
    `~/repos/remotes/<repo>.git` (pushable locally).
  - During migration: `origin` was treated read-only and the "never push
    origin" rule prevented intermediate pushes; phase work accumulated on
    local phase branches (`split-0X-…`). After phase 07 the branches were
    fast-forwarded into `main` and pushed to GitHub (owner decision — the
    fork mirrors remain the backup; the phase branches stay for review).
- **Companion-lib changes are imported locally** (workspace `file:` dependency or
  `npm link`), since they cannot be pushed.
- **Config via templates.** Provider/model settings and the dataset catalogue
  ship as committed templates (`config.ini.example`, `datasets.template.json`);
  real values are git-ignored.

## Modelling rule

Each capability's requirements are **added by exactly one** phase change (so
archiving them merges cleanly). **Cross-cutting work** (strict TS + tests + CI)
is not its own change — it happens **inside every phase** (owner folded group 11
into the others); its spec requirements are added once, in phase 01.

## The 8 phases

| # | Change | Delivers | Capability added | Depends on |
|---|---|---|---|---|
| 01 | `split-01-shell-and-mobile` | Vue CLI→Vite, Ionic→Vuestic, router/layout/i18n, strict-TS+vitest base, **Capacitor 4→8** | app-shell, mobile-shell, typescript-quality | — |
| 02 | `split-02-data-engine-dflib` | danfojs→dflib/dfConverters, node repointing, dflib gaps, `RealTime`→dflib, tfjs out of preprocessing | data-engine | 01 |
| 03 | `split-03-viz-echarts-leaflet` | Plotly→ECharts (canvas/export), TablePlot, danfo `.plot()` demos, PointMap→Leaflet, tile templates | visualization | 01, 02 |
| 04 | `split-04-graph-datapipes` | cytoscape→dataPipes, `PipelineCanvas`, edge creation/hit-testing (spike) | node-graph-editor | 01 |
| 05 | `split-05-dataset-io-and-proxy` | xlsxReader, 3-step CORS strategy, `datencafe-<nodeId>-<name>` bridge, WebSocket source docs, **proxy hardening** (JWT/SSRF/secrets) | dataset-io | 01, 02 |
| 06 | `split-06-ml-lab` | drop tfjs, in-house ML demos, WebGPU→WASM, per-step timing | ml-lab | 01, 02 |
| 07 | `split-07-design-exchange` | schema serialisation, dependency-ordered init, choice preservation | design-exchange | 01, 02, 04 |
| 08 | `split-08-agent-assistant` | chat panel, proxy/tiers, graph read/write, history | agent-assistant | 01, 02, 04, 05 |

Play order: 01 → 02 → 03 → 04 → 05 → 06 → 07 → 08.

### Notes
- **04 is the riskiest** (dataPipes as a cytoscape replacement) — kept separate
  so its spike can fail without blocking the rest.
- **08** is independent of 03/05/06 and could be played earlier if the assistant
  demo is wanted sooner.
- Each phase change is **self-contained**: its own proposal, the spec delta for
  the capability it adds (copied from the umbrella), and tasks scoped to its
  slice. When all 8 are archived, the accumulated specs equal the umbrella, and
  the umbrella change can then be archived/removed.
- **xlsxReader was pulled forward into phase 01** (task group 4 there: replace
  the direct `xlsx` dependency and port `LoadExcel`). Phase 05 keeps the
  remaining dataset-IO work: 3-step CORS strategy, the
  `datencafe-<nodeId>-<name>` upload bridge, WebSocket source docs and proxy
  hardening. danfojs keeps a transitive SheetJS dep until phase 02 drops danfojs.
- **Outcomes and hand-over notes from phase 01 are collected in
  `docs/phase-01-notes.md`** — SheetJS cleanup, danfojs shims to delete, dfLib
  testability, companion-lib tarball consumption, CSS debt, mobile leftovers,
  and the bundle-size guard metric. Read it before proposing or applying a
  later phase.
- Prior 11-phase draft (for reference) captured: `split-01-shell-vite-vuestic`,
  `split-06-harden-proxy` (now in 05), `split-10-capacitor` (now in 01),
  `split-11-typescript-quality` (now folded into all).
