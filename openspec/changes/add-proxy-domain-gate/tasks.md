# Tasks — add-proxy-domain-gate

> Prerequisite for implementation: this change builds ON TOP of the
> genesis bridge — apply only after `genesis-live-search` is merged into
> the line this branch follows (the branch is cut from
> `genesis-live-search` deliberately, deviation note in proposal).

## 1. Shared domain gate library

- [x] 1.1 `public/php/proxyGuard.php`: add `proxyDenyList()` (reads `basedir/blacklist.txt` only when present: hostname per line, `#` comments/blanks skipped, leading-dot subdomain form), `deniesHost(list, host)` (exact + dot-prefix match, same convention as the allow-list), `domainMechanismFor(host)` (parses `config.ini [DOMAINS]` `host = mechanism:section`, exact + dot-prefix, null when unlisted), `domainCredentials(mech)` (`userpass:<SECTION>` → `['headers' => ['username: …', 'password: …']]`, `bearer:<SECTION>` → `['headers' => ['Authorization: Bearer …']]` from that section; unknown mechanism/missing section/empty secret → null = fail closed) — CRLF-safe patches.
- [x] 1.2 Extend `verifyProxyTarget()` to return the lowercase host (`'host'` key) alongside the verdict so relays reuse one parse; keep the existing return shape/back-compat for `tools/proxyGuardTest.php`.

## 2. Proxy wiring

- [x] 2.1 `public/php/corsProxyExec2.php`: after the SSRF verdict run the deny check (403 `domain denied`) and resolve the mechanism; attach `domainCredentials()` header lines to `CURLOPT_HTTPHEADER`; unknown mechanism → `500` JSON config error naming section+mechanism, NO outbound request.
- [x] 2.2 `public/php/genesisData.php`: route `genesisCall()` target through the shared gate (deny → 403 fail; `userpass:GENESIS` → header-credential attach as today; missing mechanism credentials → the existing named "GENESIS-Konto nicht konfiguriert" 503).

## 3. Genesis bridge cache removal

- [x] 3.1 `public/php/genesisData.php`: delete the cache layer — `genesisCachePath()`, the `.meta` sidecar writes/reads, the `cached` flag/response key, and the cache-miss/live branching; `service=data` parses `Object.Content` fresh per call (title/attribution/statusNote from the fresh envelope), `service=file` downloads+unzips+head-strips+streams per call; flock serialization and the bounded 20 s Busy-503 stay.
- [x] 3.2 `public/php/config.ini.example`: `[GENESIS]` reduced to `username`/`password`/`api`; remove `cachedir`/`csvttl` docs; add the `[DOMAINS]` section with `genesis.destatis.de = userpass:GENESIS` (commented example for a `bearer:` section) and a note that `[DOMAINS]` hosts without a configured credential section fail closed.
- [x] 3.3 Docs: `docs/agent-assistant.md` GENESIS bridge section (no-cache doctrine, domain gate, `[DOMAINS]` shape) and the README agent paragraph lose the caching mention; blacklist.txt documented beside access.ini (basedir file, outside web root).

## 4. Tests + harness

- [x] 4.1 `tools/proxyGuardTest.php`: extend the CLI matrix — deny file parsing (exact/dot/comment/blank), deny-beats-allow ordering, absent file no-op, `domainMechanismFor` for both mechanism shapes + subdomain form, fail-closed on unknown mechanism/missing section.
- [x] 4.2 Unit tests (`tests/genesisLiveSearch.test.ts` client surface): unchanged behavior byte-wise; only the docs/fixture wording updates if any test referenced caching (expected: none).

## 5. Verification + docs

- [x] 5.1 `php -l` on the touched php files; `npx vitest run` full suite; `npx tsc -p tsconfig.json --noEmit` = 0; `npm run build` (refreshes the committed `dist/php` copies).
- [x] 5.2 Live smoke: proxy relay with `blacklist.txt` listing a host → 403 before any outbound call; remove the file → relay works again; genesis `service=data` twice → two real downloads, no `genesis_cache` dir; `service=file` CSV byte-identical to the cached round (`Zeile;…` header + 35 rows for 61111-0001); wrong JWT on `data` → 401.
- [x] 5.3 Commit to the topic branch (no push — the user pushes), tick tasks; archive after the verification list is green.


## Apply notes (2026-12-20, this session)

- 1.1/1.2: implemented exactly as designed; `domainConfigIni($override)` semantics unified to "the override array replaces the WHOLE config ini" (test harness passes [DOMAINS] + credential sections in ONE array) — caught by the harness before the wiring.
- 2.1/2.2: both relays gate AFTER the SSRF verdict; the deny answer is 403 "domain denied: <host>"; a configured-but-broken mechanism answers 500 {error: naming section+mechanism} and never fetches. genesisData keeps the direct [GENESIS] read as the legacy path when no [DOMAINS] entry exists (byte-identical to the previous behavior), the mechanism headers take precedence when configured.
- 3.1: cache layer fully removed (grep-clean); `service=data` parses the fresh envelope (title/attribution/statusNote straight from `Object.Structure.Head`/`Copyright`/`Status`), `service=file` downloads+unzips+head-strips+streams per call; the flock lock file moved to `<basedir>/genesis.lock` (no cache dir anymore).
- 5.2: live-verified — `service=data` real download (3.7 s, no `genesis_cache` dir, no `cached` key, lock file `<basedir>/genesis.lock`), `service=file` byte-identical (sha256 40cd8455… equals the cached-round reference CSV), `blacklist.txt` with genesis.destatis.de → 403 on the bridge AND example.org → 403 on the generic relay, file removed → immediate 200 relay again, wrong JWT → 401, bogus code → 400 with the named German error. One smoke-caught defect fixed: the earlier fuzzy patch had dropped the regex closing delimiter in `$API = preg_replace('#/$#', …)` (500 on every request) — anchor restored, whole matrix green after.
- Docs: `docs/agent-assistant.md` GENESIS bridge section (no-cache doctrine + domain gate), `config.ini.example` `[DOMAINS]` + slimmed `[GENESIS]`; README needed no change (no caching wording there).
