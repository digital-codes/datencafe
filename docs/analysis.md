# datencafe ecosystem — security & optimisation analysis

Prepared as input to the OpenSpec change `datencafe-modernization`.
Repos analysed (GitHub account `digital-codes`, originals only — forks excluded):

| Repo | Lang | Role |
|------|------|------|
| datencafe | Vue/TS | the app (Ionic 6, cytoscape, danfojs, tfjs, Capacitor 4) |
| dfLib | TS | in-house DataFrame (0 runtime deps) |
| dfConverters | TS | DataFrame <-> tf.Tensor / image |
| xlsxReader | TS | .xlsx parser (jszip only) |
| dataPipes | TS | canvas graph/drawing lib |
| simpleDraw | Vue/TS | reference app for dataPipes |
| mpyctlapp | Vue/TS | reference app for the target stack |
| klimaDashboard | Vue/TS | reference: vue-echarts + Leaflet + Vuestic, config-driven i18n'd tiles |
| rag_demo | Vue/TS | reference: chat pane + PHP JWT proxy to OpenAI-compatible endpoints |
| ragExample | Python | reference: OpenAI tool-calling (`toolMgr`) + data-analyst tools |
| riski | Python | reference: OpenAI-compatible remote use |

The repo the user had forgotten / not listed is **`dataPipes`** — an original
(non-fork) TypeScript library, referenced by `simpleDraw`, and the intended
replacement for cytoscape. (`bleSensor` is also referenced by `mpyctlapp` but is
unrelated to this work.)

## 1. Security findings

### S1 — JWT signature not verified on the exec proxy (auth bypass) — HIGH
`datencafe/server/corsProxyExec.php` `checkToken()` validates only the `jti`
claim and the time window. It never verifies the token signature. The `jti` is a
hardcoded string committed in the repo, so any forged token with that `jti` is
accepted. The `public/php/corsProxyExec.php` variant *does* verify
(`SignedWith(...,$publicKey)`), so the two copies disagree.

### S2 — SSRF in the proxy — HIGH
The proxy cURLs any client-supplied URL. Only `FILTER_VALIDATE_URL` is applied;
there is no allow-list and no block on loopback / private / link-local addresses
(`127.0.0.1`, `169.254.169.254`, RFC1918, `file://`), so it can reach internal
services and cloud metadata.

### S3 — Forced localhost login bypass — MEDIUM/HIGH
`corsProxyLogin.php` issues a valid token for the fixed user `LOCALHOST` when
`SERVER_NAME === 'localhost'` or `REMOTE_ADDR === '127.0.0.1'`, with **no**
credentials. Behind a same-host reverse proxy this becomes an auth bypass.

### S4 — Committed secrets / deployment paths — MEDIUM
- `datencafe/server/users.csv` — committed user + bcrypt hash.
- Hardcoded absolute paths `/home/akugel/files/datencafe/{users.csv,public.pem,private.pem}`.
- Hardcoded `jti_claim` in both proxy scripts and in `public/php/jw.php`.
- `public/php/mkPwd.php` prints a password hash; `mkKey.php`/`jw.php` print
  private key material to output.

### S5 — Token leakage via URL — MEDIUM
`public/php/tileProxy.php` reads the token from `$_GET["token"]`; tokens in
query strings leak into logs, referrers and history.

### S6 — Deprecated auth API — MEDIUM (breaks on PHP 8.1+)
`corsProxyLogin.php` uses `FILTER_SANITIZE_STRING`, removed in PHP 8.1, so the
login path errors on modern PHP.

### S7 — Permissive CORS on authenticated endpoints — LOW/MEDIUM
`Access-Control-Allow-Origin: *` plus `Access-Control-Allow-Headers: *` on
proxy endpoints. Lower risk here (Bearer tokens, not cookies) but should be
tightened to the app origin.

### S8 — Misc proxy bugs — LOW
- `corsProxyExec.php` sets a `Content-type` header, then overwrites it; the
  `xls` branch references `$mime_type` before it is assigned.
- Temp files created in the process CWD then unlinked.
- Client stores the JWT + public key in `localStorage` (`UserStore.setToken`),
  which is XSS-exposed.

## 2. Optimisation / dependency findings (datencafe)

Heavy or outdated dependencies and their intended replacements:

- **Ionic 6 (`@ionic/vue`, `@ionic/vue-router`)** + Vue CLI/webpack -> Vite +
  Vuestic UI (as proven in `mpyctlapp`).
- **cytoscape + cytoscape-edgehandles (+@types)** -> in-house `dataPipes`
  (canvas; provides nodes, edges, shapes, icons, pan/zoom/select/event callback).
- **danfojs** (imported from `danfojs/dist/danfojs-browser/src`, i.e. an
  unminified browser build) -> `dflib`. `dflib`'s current API already covers
  most node operations (select/add/drop/rename rows+cols, join, fillNA,
  count/valueCount/mean/min/max, unique, transpose, toJSON/toArray, plot); the
  gaps are `join` modes outer/right and dtype surfacing.
- **@tensorflow/tfjs (+tfjs-node)** -> **dropped entirely**. The ML teaching
  demos (`info/ml/*`: kNN, regression, k-means, the `tfImage` shape classifier)
  are kept and reimplemented over `dflib`/`dfConverters`; `SketchPop`/`CamPop`
  image pre-processing moves to Canvas. Compute backend (WebGPU/WGSL vs JS) to
  be chosen by a spike (see the `ml-lab` capability).
- **xlsx (SheetJS)** -> `xlsxReader` (`getWorksheetNames`,
  `readWorksheetByName`, `fetchExcelFile`).
- **Capacitor 4** -> Capacitor 8.
- **Plotly (plotly.js-dist-min)** -> **Apache ECharts** (decision confirmed);
  use the canvas renderer so chart image export (`getDataURL()`) is retained.
- **Map node (`PointMap`)** uses Plotly `scattermapbox` with OSM/BKG raster tiles
  via `tileProxy.php`. ECharts core has no raster-tile basemap, so the map node
  moves to **Leaflet** (`@types/leaflet` and a `NodeSpec.LEAFLET` enum already
  exist). Map image export is composited client-side.
- **Reusable visualisation**: `klimaDashboard` already has the target stack
  (tree-shaken `vue-echarts` + `toolbox.saveAsImage`, Leaflet tiles, a
  `dflib`-based `EchartsUtils` options builder, and config-driven i18n'd tiles
  via `card.json` + `lang.json`/`*.md`) — reuse this pattern.
- 4 separate `@fortawesome/*` packages — could collapse to
  `@fortawesome/fontawesome-free` or `@material-symbols/svg-400`.

## 3. Functional defects to fix (per user)

### F1 — Design import does not re-configure nodes correctly — HIGH
`WorkFlow.vue initFlow()` restores the graph (`cy.json(design.flow)`), creates
node instances and re-attaches signals, but:
- `DcNode.json()` serialises only `{id,name,classname,config,sigs}` — **not**
  `_specs` (port/columns/types). So schema-dependent nodes come back with an
  empty schema.
- `RenameCols.updated()` / `JoinData.updated()` rebuild their `config.options`
  from the input columns when `specs` is empty (`oldSpecs.length == 0 ||
  specsChanged(...)`), which **resets the user's saved choices** (join keys,
  renames) to defaults.
- Initialisation is order/race dependent — nodes are updated after a fixed
  `DelayTimer(1000)` and per-root `UPDPREFIX` emits; a proc node that runs before
  its input has data clears its options (`this.config.options = []`).

Fix direction (design-exchange spec): carry `specs` in the serialised node,
re-initialise nodes in topological order, defer configuration of
schema-dependent nodes until inputs are ready, and re-apply saved choices after
the rebuild instead of defaulting.

### F2 — Manual download/upload bridge is a stub — MEDIUM
`DcNode.fetchFile()` falls back to emitting the `IFRAME` (`URLOADPREFIX`) signal
with the raw URL; `openIframe()` just clicks an `<a download href=url>`. The
upload side (`handleDataUpload` -> `dataFileTarget.value.upload(files)`) calls a
no-op `DcNode.upload()`. There is no id/filename convention to route an uploaded
file back to the requesting node.

Fix direction (dataset-io spec): tag downloads with the requesting node id and,
on upload, match the filename to that id to deliver the blob to the right node
and resume loading.

## 4. What is already fine

- `xlsxReader` is sufficient for reading Excel (jszip only) — no change needed
  beyond repointing datencafe at it.
- `dflib`/`dfConverters`/`xlsxReader`/`dataPipes` are dependency-light and
  TypeScript with vitest suites.
- The save/export JSON shape (`{version, flow, nodes, data, next, story}`,
  guarded by version check) is a sound basis; it needs the schema/ordering fixes
  above, not a redesign.
