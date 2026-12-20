# Design — add-proxy-domain-gate

## Current state (read-verified, 2026-12-20)

| piece | behavior |
|---|---|
| `proxyGuard.php` | shared SSRF guard: `verifyProxyTarget(url, ?allowList)` — scheme check, allow-list (`access.ini [PROXY] allowedHosts`, `*` default, exact matches + leading-dot subdomains), unconditional private/reserved-address refusal incl. every DNS answer; returns `['ok','code','msg']` so the CLI harness `tools/proxyGuardTest.php` can feed custom lists |
| `corsProxyExec2.php` | JWT-required JSON-body relay `{url, type}`; runs the SSRF verdict; curl WITH `CURLOPT_FOLLOWLOCATION=false`, `CURLPROTO_HTTP(S)` only; saves to tmpfile, echoes with `mime_content_type` |
| `genesisData.php` | JWT for find/data/meta; the `file` bridge is open by design (cached public CSV only, strict param whitelist); credentials read directly from `config.ini [GENESIS]` and attached as `username`/`password` headers inside `genesisCall()`; per-code CSV cache in `<basedir>/genesis_cache` with `.meta` sidecar + `csvttl`, flock-serialized live downloads |
| config | `[GENESIS]`: `username`, `password`, `api` (optional REST base); the cache keys `cachedir`/`csvttl` exist only for the bridge |

## Domain gate shape

New functions in `proxyGuard.php` (pure + CLI-friendly, mirroring the
existing verdict style — the second parameter carries test overrides):

```php
function proxyDenyList(?string $file = null, ?string $basedir = null): array
// reads basedir/blacklist.txt when present; lines: hostname | .hostname
// (subdomains), '#' comments, blanks; [] when the file is absent

function deniesHost(array $deny, string $host): bool
// exact match, leading '.' = subdomain (same convention as allow-list)

function domainMechanismFor(string $host): ?array
// resolves config.ini [DOMAINS] "host = MECHANISM:SECTION"; exact host,
// leading-dot subdomain form supported; returns
// ['mechanism' => 'userpass'|'bearer', 'section' => string] | null

function domainCredentials(array $mech): ?array
// userpass -> ['headers' => ['username: <user>', 'password: <pass>']]
// bearer   -> ['headers' => ['Authorization: Bearer <token>']]
// from config.ini [SECTION]; unknown mechanism/missing section/empty
// secret -> null = fail closed for that mechanism (caller 500s)
```

Call order in `verifyProxyTarget`-consuming relays: scheme → SSRF
verdict (allow-list + private addresses + DNS, unchanged) →
`deniesHost(domainDenyList(), host)` → 403 deny →
`domainCredentials(domainMechanismFor(host))` → attach headers / fail
closed. `verifyProxyTarget` itself is EXTENDED to also return the host
(`'host'` key) so relays avoid a second parse; existing callers and the
CLI harness keep byte-identical behavior for hosts without deny/entry.

## corsProxyExec2 wiring

After the verdict, before curl: resolve the mechanism for the parsed
host; `userpass`/`bearer` mechanisms append their header lines to
`CURLOPT_HTTPHEADER` (the relay currently sets NO custom headers —
clean addition); unknown mechanism → `500 {error: config}`. Redirects
stay unfollowed — a redirect to ANOTHER domain cannot inherit headers
or re-trigger the gate, the curl hop simply never happens.

## genesisData refactor

- `genesisCall()`: target host for the gate is the API host (parsed
  once from `[GENESIS].api` / default); the gate verdict +
  `domainCredentials` replace the direct `[GENESIS]` read. The
  `userpass` mechanism result feeds `CURLOPT_HTTPHEADER` exactly like
  before (headers not body fields).
- Caching REMOVED: `genesisCachePath`, the `.meta` sidecar, the `cached`
  flag, and `csvttl`/`cachedir` disappear; `service=data` parses
  `Object.Content` fresh per call; `service=file` downloads, unzips,
  head-strips and streams per call. The `title`/`attribution` fields
  come from the freshly parsed envelope instead of the sidecar. The
  flock serialization stays (policy guard; bounded 20 s wait → 503).
- `[GENESIS]` shrinks to `username`/`password`/`api`; the section KEEPS
  its name because it is referenced by the `[DOMAINS]` entry, but it is
  only READ through the shared mechanism helper now — one registry, one
  place.

## Effect on the genesis section and config

```ini
[DOMAINS]
; target host = mechanism:credential-section
genesis.destatis.de = userpass:GENESIS
; api.example.org = bearer:EXAMPLE_API

[GENESIS]
; referenced from [DOMAINS] via userpass:GENESIS — the transport is the
; destatis API shape (HTTP headers username/password)
username = CHANGE-ME
password = CHANGE-ME
; api = optional REST base (default canonical rest/2020 url)
```

Static-site mode is unchanged (no server = no gate = anonymous search
only). Repeated `service=file` loads now hit destatis on EVERY call —
accepted by the owner (deterministic reads; the flock keeps the
parallel policy). The `2026-12-20-add-genesis-live-search` docs line
about `genesis_cache` is superseded by this change's docs.

## Verification

- `tools/proxyGuardTest.php` extends its matrix: deny exact/dot
  entries, deny-beats-allow ordering, absent file, mechanism
  resolution (both shapes), fail-closed on unknown mechanism.
- Live smoke: proxy relay to a blacklisted host → 403; genesis
  `service=data` twice → two real downloads, no `genesis_cache`;
  `service=file` byte-identical to the cached round (header + 35 rows
  for 61111-0001); wrong JWT on `data` still 401.
- `php -l` on all touched php files; `npm run build` refreshes the
  committed `dist/php` copies; suite + tsc stay untouched (no client
  change besides docs).

## Out of scope

- Per-path credentials, token refresh, multiple accounts per domain.
- Any client-side change (tools/loaders/docs texts except the cache
  wording).
- Re-routing `find/find` through the proxy (browser-direct already
  works via CORS and stays the primary path).
