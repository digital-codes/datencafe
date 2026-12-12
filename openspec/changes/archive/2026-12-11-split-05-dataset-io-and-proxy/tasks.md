# Tasks

> Phase 05 of `datencafe-modernization` (see `docs/change-breakdown.md`;
> hand-over notes in `docs/phase-01-notes.md`, "Phase 05 — dataset IO"
> section). Work happens on the local fork `~/repos/datencafe` (branch
> `split-01-shell-and-mobile`, split-04 commits on top; commit-only, never
> push `origin`). No dependency swaps this phase — keep `npm run typecheck` +
> `npm test` green per task (CI gates).

## 1. Proxy hardening (~/repos/datencafe/public/php, ~/repos/datencafe/tools)

- [x] 1.1 In `~/repos/datencafe/public/php/config.php.example` (new): committed template with paths to `users.csv`/`private.pem`/`public.pem`, `jti` claim and the proxy host allow-list (default `["*"]`, documented pinning for hostile deployments); add `public/php/config.php` to `~/repos/datencafe/.gitignore` — verified by template present and ignore rule effective (`git check-ignore`)
- [x] 1.2 In `~/repos/datencafe/public/php/{corsProxyExec2,corsProxyLogin,tileProxy}.php`: replace hard-coded `/home/akugel/...` paths and inline jti with `require __DIR__ . '/config.php';` (plain 500 + message when missing) — verified by `php -l` and grep finding no `/home/` literals in `public/php/*.php`
- [x] 1.3 In `~/repos/datencafe/public/php/corsProxyExec2.php`: SSRF guard before curl — scheme http/https only, host allow-list check, DNS resolution with all A/AAAA records against the private/reserved ranges (loopback, RFC1918, 169.254/16, 0/8, fc00::/7, fe80::/10, ::1, literal-IP forms), literal-IP URLs through the same range check; curl pinned with `CURLOPT_FOLLOWLOCATION=false` + `CURLOPT_PROTOCOLS http/https`; temp file via `sys_get_temp_dir()` — verified by `php -l` + recorded curl matrix run (127.0.0.1/10.x/private refused, public host ok)
- [x] 1.4 In `~/repos/datencafe`: move `jw.php`, `mkKey.php`, `mkPwd.php` out of the served tree to `~/repos/datencafe/tools/` (key material printed to stdout only — no web-root key writes); delete unused legacy endpoint `~/repos/datencafe/public/php/corsProxyExec.php` — verified by `git ls-files public/php/` listing only config/login/exec2/tileProxy + assets
- [x] 1.5 In `~/repos/datencafe/src/services/GlobalDefs.ts` + `LoginPage.vue` + `mapTiles.ts`: single `DEVPROXY` const for the `localhost:9000` dev fallback (no inline literals left outside it) — verified by grep finding the literal only in `GlobalDefs.ts`

- [x] 1.6 In `~/repos/datencafe/public/php/corsProxyLogin.php` + `src/services/UserStore.ts` (owner request: distinguish dummy from real users, limited permissions): JWT gains a `role` claim — optional third `users.csv` column (`user` default, `dummy` for the demo account), forced localhost logins issue `dummy`; client decodes the claim on verification and exposes `UserStore.getRole()` — verified by local E2E login matrix (dummy/user/wrong-pwd/forced-localhost) and typecheck; backend sandboxing for dummy sessions investigated and rejected for this phase (stateless relays — see design Open Questions)
- [x] 1.7 In `~/repos/datencafe/public/php/config.php.example` + `~/repos/datencafe/docs/realtime-source.md`: document the users.csv role column with the test-only seed (`any` / `12341234` / `dummy`) and role semantics — verified by docs present

## 2. Load strategy + bridge client (~/repos/datencafe/src)

- [x] 2.1 In `~/repos/datencafe/src/services/dataBridge.ts` (new) + `tests/dataBridge.test.ts` (new): pure bridge naming — `bridgeName(nodeId, url)` → `datencafe-<nodeId>-<basename>` (extension preserved, query stripped) and `parseBridgeName` (strict prefix, app node-id shape); unit tests incl. unmatched/odd names — verified by `npm test`
- [x] 2.2 In `~/repos/datencafe/src/classes/DcNode.ts` + `src/services/TestFetch.ts`: 3-step strategy in `fetchFile` — direct → proxy (token present) → manual bridge offered in BOTH cases with step-level logging + one clear user message naming the next step; `URLOADPREFIX` payload becomes `{id, url}` — verified by typecheck + strategy unit test (fetchJson stubs, no token → no proxy attempt)
- [x] 2.3 In `~/repos/datencafe/src/components/WorkFlow.vue`: manual download tags the hidden anchor (`download="datencafe-<nodeId>-<name>"`, href to the failing URL) and `handleDataUpload` routes by `parseBridgeName` — matched node present → deliver to that instance (resume its pipeline), matched node absent → alert "file could not be assigned", no match → current `dataFileTarget` behaviour — verified by dataBridge unit tests + headless bridge round-trip in 4.2

## 3. WebSocket source (~/repos/datencafe/src)

- [x] 3.1 In `~/repos/datencafe/src/classes/RealTime.ts`: config gains an `endpoint` option (default `wss://daten.cafe/ws`); `configure()`/`run()` switch to id-based option lookups (old 3-option saved designs keep loading, missing endpoint falls back to the default); `stop()` verified unsubscribing/closing/releasing (gen-removal path reuses it) — verified by typecheck + restore test in 3.2
- [x] 3.2 In `~/repos/datencafe/src/classes/DcNode.ts` (initFlow caller in `src/components/WorkFlow.vue`) + `tests/realtimeRestore.test.ts` (new): restored designs must not auto-connect — the generator auto-run branch skips `realtime` nodes (stored `run` honoured only after explicit connect); unit test asserts the skip logic — verified by `npm test`

## 4. Docs, verification (~/repos/datencafe, ~/repos/datencafe-upgrade)

- [x] 4.1 In `~/repos/datencafe/docs/realtime-source.md` (new) + `README.md`: proxy deployment (config.php setup, allow-list pinning, key management via `tools/`), dataset 3-step strategy + bridge usage, WebSocket source operation (demo server, topics, per-node credentials) — verified by docs present and linked from README
- [x] 4.2 In `~/repos/datencafe`: headless smoke (chromium drive script) — direct load OK, CORS-URL → manual download tagged `datencafe-<nodeId>-<name>` → upload routed back to the same node without ctx selection and the pipeline resumes; restore path leaves realtime disconnected — verified by driver run completing all steps
- [x] 4.3 In `~/repos/datencafe`: full `npm run typecheck` (zero errors) + `npm test` green incl. new tests; update `~/repos/datencafe/README.md` framework/deployment notes; record outcomes (curl matrix, bundle number unchanged expectation) in `~/repos/datencafe-upgrade/docs/phase-01-notes.md` — verified by CI-green run and notes committed with the matrix

## Workflow follow-up

- Owner review of the real server deployment (config.php values, key
  locations) — the proxy fail-safes to 500 until config.php exists.
- **User login through the proxy has to be tested later** (owner decision
  2026-12-11; php-curl now installed on this machine): run the live
  exec-endpoint matrix — POST login → Bearer call on corsProxyExec2.php
  (allow-list/private-range refusals via real HTTP, redirect attempt,
  dummy-vs-real role path) — see `docs/phase-01-notes.md` phase 05 section.
- Archive `split-05-dataset-io-and-proxy` (`/opsx-archive`) once
  owner-verified.
