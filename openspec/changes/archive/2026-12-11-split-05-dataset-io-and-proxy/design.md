# Design

Phase 05 of `datencafe-modernization`: dataset IO — the 3-step CORS load
strategy, the node-tagged download/upload bridge, WebSocket source
configurability and proxy hardening. See proposal.md for motivation;
requirements in `specs/dataset-io/spec.md`; phase-specific hand-over facts in
`docs/phase-01-notes.md` ("Phase 05" section).

## Context

- Client: `TestFetch.ts` tries direct then (when a token exists) POSTs to
  `corsProxyExec2.php` with a Bearer token; `DcNode.fetchFile` chains
  direct → proxy → (only when not logged in) the IFRAME manual-download
  signal (`Signals.URLOADPREFIX`, WorkFlow `openIframe`). The
  localhost-dev special case (`http://localhost:9000/...`) is inline, also present in
  `LoginPage.vue` and `mapTiles.ts`.
- Manual bridge: only downloading exists — `openIframe` clicks a hidden
  anchor on the failed URL (browser-picked filename); the upload side routes
  through `dataFileTarget` chosen manually via the node ctx menu
  (`handleDataUpload` → `instance.upload(files)`, LoadCsv/LoadExcel validate
  the extension themselves).
- Proxy: `corsProxyExec2.php` already verifies RSA signature + LooseValidAt
  on the token (lcobucci/jwt via composer vendor/) but fetches ANY validated
  URL through curl with redirects enabled, writes temp files into the web
  root, and carries deployment-specific absolute paths
  (`/home/akugel/files/datencafe/...`) also present in `corsProxyLogin.php`
  (users.csv + keys), `tileProxy.php` (public key) and `corsProxyExec.php`
  (unreferenced legacy copy). `jw.php` and `mkKey.php` are key-generation
  tools that ECHO PRIVATE KEY MATERIAL while living inside the served tree;
  `mkPwd.php` is a trivial hash helper. private.pem/users.csv are
  git-ignored.
- `RealTime.ts` hardcodes `wss://daten.cafe/ws` + topic `dcaf`; its
  `configure()` reads options positionally (device/pwd/run); `run()`
  connects immediately; `stop()` unsubscribes + closes + drops the provider.
- Phase-01 precedent for config: committed templates + git-ignored real
  values; composer vendor/ under `public/php/vendor` (git-ignored).

## Goals / Non-Goals

**Goals:**
- One code path deciding between direct / proxy / manual load, always leaving
  the manual path reachable; the waiting node identified by the filename.
- Proxy refuses non-allow-listed hosts and internal/private addresses, never
  follows redirects, and carries no committed secrets/keys/absolute paths.
- RealTime endpoint configurable, teardown verified, imports never
  auto-connect.
- Docs for operating the proxy per deployment.

**Non-Goals:**
- No new dataset-catalogue features, no map-tile feature work (tileProxy kept
  compatible — its only change is the config extraction).
- No dependency changes at all this phase: `composer.json` (php) stays as is
  and `package.json` neither gains nor drops a package — recorded per the
  plan rule ("which third-party dependencies are removed": **none**).
- No redesign of the JWT login UX (LoginPage keeps its flow; only its
  hardcoded `localhost:9000` fallback URLs move behind the shared dev-const).

## Decisions

- **D1 Migration order:** (1) proxy hardening first (config template +
  gitignore, absolute paths out, key tools out of the served tree, SSRF
  guard + curl hardening, legacy endpoint deleted) — it is independent of app
  code and de-risks the server before any client change; (2) client 3-step
  strategy (`TestFetch.ts` + `DcNode.fetchFile`); (3) the data bridge
  (`dataBridge.ts` + WorkFlow routing); (4) RealTime configurability;
  (5) docs + headless/driver verification. Each step keeps
  `npm run typecheck` + `npm test` green (php is verified by php -l and the
  SSRF unit canon in vitest where portable).
- **D2 Config-file pattern for the PHP proxy:** a committed
  `public/php/config.php.example` documents every deployment value (paths to
  `users.csv`/`private.pem`/`public.pem`, `jti` claim value, proxy host
  allow-list); real values live in a git-ignored `public/php/config.php`.
  `corsProxyExec2.php`, `corsProxyLogin.php` and `tileProxy.php`
  `require __DIR__ . '/config.php';` and fail with a plain 500 message when
  it is missing. `mkKey.php`, `mkPwd.php` and `jw.php` move to a new
  top-level `tools/` directory (not web-served); `mkKey.php` stops writing
  key files into the web root (stdout only); `jw.php` follows it for
  consistency as a diagnostic tool. `corsProxyExec.php` (unreferenced legacy
  endpoint) is deleted. The dev fallback host moves to a single exported
  const `DEVPROXY` in `GlobalDefs.ts` consumed by Login/MapTiles/TestFetch.
- **D3 SSRF guard (exec endpoint):** before curling: scheme must be
  `http`/`https`; host checked against the config allow-list (`["*"]` ships
  as default — every *public* host, the teaching-tool requirement being
  arbitrary open-data URLs; a real list restricts it); the host is then
  resolved (DNS + all returned A/AAAA records) and any private/reserved
  range refused unconditionally (loopback, RFC1918, link-local 169.254/16,
  0/8, ULA fc00::/7, fe80::/10, IPv6 ::1, plus literal-IP forms of all of
  the above) — redirect SSRF is covered by `CURLOPT_FOLLOWLOCATION => false`
  and `CURLOPT_PROTOCOLS => [CURLPROTO_HTTP, CURLPROTO_HTTPS]`; a literal-IP
  URL skips DNS but takes the same range check. Temp-file dance replaces the
  CWD-crossing `tempnam(".", ...)` with a proper `sys_get_temp_dir()` file.
  The shipped default satisfies the spec scenario: internal/private targets
  are refused unconditionally, and the allow-list mechanism exists (the
  dataset-io scenario is enforceable by configuration — recorded, not
  smuggled). A `proxyGuardDoc` note in the template documents how to pin the
  allow-list for hostile deployments.
- **D4 Load strategy (client):** `DcNode.fetchFile` becomes the single
  strategy owner: (1) direct fetch; (2) if a token exists → proxy attempt
  (dev/prod URL from TestFetch, no inline `localhost:9000`); (3) manual
  bridge — offered in BOTH cases now (logged-out and proxy-failure), not
  only when logged out. Each attempt logs which step failed; the user sees
  one message naming the next step instead of raw alerts. `URLOADPREFIX`
  payload changes from a bare URL string to `{ id, url }` (single consumer:
  WorkFlow) so the manual download can carry the requesting node's id.
- **D5 Node-tagged bridge:** new pure module `src/services/dataBridge.ts` —
  `bridgeName(nodeId, url)` produces `datencafe-<nodeId>-<basename(url)>`
  (basename from the URL path, extension preserved; query strings stripped),
  `parseBridgeName(name)` returns `{ nodeId, rest }` or null (strict
  `datencafe-<id>-<...>` prefix, id matching the app's `N\d+` ids).
  Unit-tested in jsdom. `openIframe` tags the hidden anchor's `download`
  attribute (and href) with the constructed name instead of relying on the
  browser; on upload, `handleDataUpload` consults
  `parseBridgeName(file.name)`: match + node present → deliver to that
  instance directly (ctx target not required); match + node absent →
  alert "file could not be assigned to node <id>"; no match → the current
  `dataFileTarget` behaviour (explicit ctx upload on input nodes) is kept.
- **D6 RealTime configurability:** config gains an `endpoint` option
  (default `wss://daten.cafe/ws` — shipped default keeps the demo working
  while the host is now user-configurable); `configure()` switches from
  positional reads to id-based lookups so old saved 3-option designs keep
  loading (missing endpoint falls back to the default, device/pwd/run
  mapping unchanged); `run()` reads endpoint + topic from config; `stop()`
  verified for unsubscribe/close/provider removal and called on node removal
  (already wired via WorkFlow's GEN removal path). `initFlow` gains an
  exception to the generator auto-run for `realtime` (restored designs must
  not auto-connect — the stored `run` value is honoured only after an
  explicit user connect). Source documentation: a short section in the
  datencafe README + `docs/realtime-source.md` describing the demo server,
  topics, per-node credentials and the manual path.
- **D7 Verification:** `php -l` on every touched php file; proxy-guard unit
  tests cannot run PHP logic in vitest — the runtime behaviour is covered by
  (a) the smoke driver's proxy-less steps (direct + manual bridge round-trip
  with bridge names), and (b) a manual curl matrix recorded in the phase
  notes (`allow-listed public host` OK, `127.0.0.1`/`10.x`/`192.168.x`/
  DNS-resolvable-localhost refused, off-allow-list host refused with the list
  pinned in a test config). Client behaviour (strategy + bridge routing +
  restore-no-autoconnect) is unit-testable (jsdom) and driven in the smoke.

## Risks / Trade-offs

- [Allow-list default "*" weakens the SSRF scenario to configuration]
  → the private-range refusal is unconditional (the dangerous half), the
  template documents pinning a list; owner can flip the shipped default in
  one config line per deployment.
- [Old saved designs with 3-option realtime configs] → id-based configure +
  endpoint fallback keeps them loadable; run detection still positional-safe
  via `id == "run"` lookup in initFlow.
- [Changing the URLOADPREFIX payload breaks unknown consumers] → grep-verified
  single consumer (WorkFlow); tightened types catch any future regression.
- [Cross-origin manual downloads may ignore the download attribute] → the
  anchor keeps `target="_blank"` fallback for navigation-only URLs; the tag
  is best-effort naming for the round trip, the parse tolerance stays
  strict so misnamed files never load into the wrong node.

## Migration Plan

D1 order; rollback is a single revert on the datencafe fork. Deployment note
(README): after pulling, run `cp config.php.example config.php` and fill the
real values — the proxy refuses to serve until then (500 with message), which
is the intended fail-safe.

## Open Questions

None blocking. The allow-list default (D3) ships as `"*"` with the private
refusal unconditional — recorded as a deployer choice, not a spec question.

**Resolved during implementation (owner question):** per-user sandboxing of
the proxy (podman-style container per dummy session, wiped on logout/JWT
expiry) was considered and rejected for this phase — the endpoints are
stateless fetch relays (no DB, no sessions, no per-user files beyond the
in-request `sys_get_temp_dir()` temp file that is unlinked), so the wipe
semantics already hold; a container lifecycle would add image/reaper/
socket-management surface without protecting any state. **Owner decision
(persisted): no sandboxing — the backend stays stateless even with the
agent (phase 08):** follow-up state travels with the messages as a
compressed, sealed token, like the riski request-thread pattern
(`digital-codes/riski`, `docs/request-thread.md`: `seal_state`/`open_state`
HMAC blobs per `session_id`). Two lessons from riski carry over to the
phase-08 design: the seal secret must be deployment configuration (not an
env default — its absence silently flattened threads there), and
state-open failures must surface, not silently start a new thread. The
dummy user is distinguishable from real users meanwhile: the login issues a `role` claim
(`user` for real CSV accounts, `dummy` for the demo/test account and forced
localhost logins) which the client decodes and exposes (`UserStore.getRole`)
— recorded as task 1.6.
