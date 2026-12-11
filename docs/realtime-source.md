# Realtime source, proxy deployment and dataset load strategy

Phase 05 (`split-05-dataset-io-and-proxy`) operations documentation for
datencafe. Owner-facing; the code references point at the current tree.

## Accounts, login and JWT seeding

There is **no sign-up endpoint and no user self-registration** — an account
exists once the owner adds a row to `users.csv`. Login and sign-up are the
same call:

```
LoginForm.vue ── POST /php/corsProxyLogin.php {username, password}
   └─ localhost request?  → forced token uid=LOCALHOST, role=dummy
   └─ else scan users.csv rows <name>,<bcrypt>[,<role>]
        password_verify OK → makeToken(username, role):
          RS256 signed with private.pem
          iss/aud = https://daten.cafe (pinned on BOTH ends)
          jti = config secret, nbf = now-1h (clock skew), exp = now+4h
          uid = username, role = "user" | "dummy"
        → response { token, publicPem }
   └─ client UserStore.setToken: jose.jwtVerify (same iss/aud) → persist
      token+key in localStorage (DCTOK/DCKEY); every verify failure wipes it
   └─ proxy requests carry Authorization: Bearer <token>
```

Backend actions to seed login (deployment checklist):

1. Keys: `php tools/mkKey.php` (stdout only) → store the pair outside the
   web root, point config.php at the paths. Login signs with the private
   key; client and exec/tile endpoints verify with the public key.
2. `users.csv`: one row per user, hash via
   `php -r 'echo password_hash("<pwd>", PASSWORD_DEFAULT);'`.
   Demo/test seed: `any,<bcrypt(12341234)>,dummy`. Real accounts: omit
   `role` → `user`.
3. `config.php`: real paths + a fresh `jti_claim` secret (never committed).
4. `composer install` in `public/php/` (lcobucci/jwt).
5. Smoke: POST login → decode the JWT middle segment → `uid`/`role` as
   expected; wrong password → 401. (Verified locally in phase 05: matrix
   dummy/user/401/forced-localhost — see phase notes.)

Caveats:

- **No password change / no user management UI** — accounts are
  users.csv rows.
- **No revocation**: the proxy is stateless, so removing a user row takes
  effect at their next login but an already-issued JWT stays valid **up to
  its 4-hour expiry**. If shorter revocation is ever needed, that means
  short expiries plus re-login, or a token blocklist (none today).
- **iss/aud pinned to `https://daten.cafe`** on the server (makeToken) and
  client (jwtVerify). Another deployment domain still works, but
  domain-scoped tokens would require changing both together.

## Proxy deployment (`public/php/`)

1. `composer install` inside `public/php/` (lcobucci/jwt under `vendor/`,
   git-ignored).
2. `cp public/php/config.php.example public/php/config.php` and fill the real
   values (paths, `jti_claim` secret). The endpoints **fail with a plain 500
   "Proxy not configured" until config.php exists** — intended fail-safe.
   `config.php` is git-ignored; the template is committed.
3. Generate keys OFF the web root: `php tools/mkKey.php` prints a key pair to
   stdout — store it outside the served tree and point `config.php` at those
   paths. `tools/jw.php` is a diagnostic (mints a throw-away token against
   generated keys); `tools/mkPwd.php` prints one bcrypt hash.
   The old in-tree `mkKey.php` (writing `private.pem` into the web root) is
   gone.
4. `users.csv` rows: `<name>,<bcrypt hash>[,<role>]`.
   - `role` is optional, defaults to `user`.
   - `dummy` marks the public demo/test account so the app can distinguish
     it from real users — the JWT carries the same claim (`role`), decoded
     client-side on every verification (`UserStore.getRole()`).
   - Phase 05 verification seed (TEST ONLY, public demo server):
     `any,<bcrypt of 12341234>,dummy` — username `any`, password `12341234`.
5. Allow-list: `allowed_hosts` in config.php. Default `["*"]` = any public
   host; pin exact hosts (or `.suffix` for subdomains) for locked-down
   deployments. **Internal/private addresses are always refused** regardless
   (`proxyGuard.php`: loopback, RFC1918, link-local, 0/8, ULA, IPv4-mapped
   IPv6; redirects not followed; http/https only).
6. Guard matrix (offline): `php tools/proxyGuardTest.php` — 21 cases
   (private ranges, schemes, allow-list pinning, prefix lookalikes).
   The live-curl matrix for `corsProxyExec2.php` runs on the real host
   (`127.0.0.1`/`10.x`/`192.168.x` refusals through the actual HTTP layer),
   since this dev machine has no php-curl.
7. `login` E2E verified locally against `php -S` (config + scratch keys):
   dummy login issues `role: dummy`, the real account issues
   `role: user`, wrong password 401, forced localhost login issues
   `uid: LOCALHOST, role: dummy`. Note: `php -S` resolves the relative paths
   of the localhost branch against its docroot — deploy real keys as
   configured in config.php.

### Sandboxing (decided)

The proxy is a stateless fetch relay (no DB, no sessions, no per-user files;
the in-request temp file is unlinked). "Wipe after logout/JWT expiry" already
holds: the client drops the token and the server keeps no per-user state.

**Owner decision (persisted): no sandboxing — the backend stays stateless
even when the agent assistant (phase 08) lands.** Follow-up state travels
with the messages as a compressed, sealed token instead (pattern:
`digital-codes/riski` `docs/request-thread.md` — HMAC-sealed
`{q0, thread, top_docs}` blobs per `session_id`, opened and re-sealed per
request). When phase 08 adopts this: the seal secret is deployment
configuration (a missing secret silently flattened threads in riski) and a
failed open must surface, never silently restart a thread. The proxy needs
no change for it.

## Dataset load strategy (3 steps)

`DcNode.fetchFile(url, type, nodeId)` runs one code path:

1. **Direct** browser fetch — works for CORS-friendly sources.
2. **Proxy** — only when a token exists (`UserStore.exists()`); the request
   goes to the same-origin `corsProxyExec2.php` (dev: `DEVPROXY` from
   `GlobalDefs.ts`, default `http://localhost:9000`).
3. **Manual bridge** — offered whenever 1 and 2 fail, with the requesting
   node's id: the download is named `datencafe-<nodeId>-<originalName>`
   (`src/services/dataBridge.ts`). A later upload of that file is routed
   back to the node automatically (`WorkFlow.handleDataUpload` parses the
   tag — no target picker). Unmatched names fall back to the explicit
   ctx-menu upload for input nodes; a tag naming a node that is not in the
   flow is rejected with a message.

Readers stay responsible for their own file kind (csv/json/xlsx by
extension — the tag preserves it).

## WebSocket source (RealTime node)

- The connection endpoint is a **node config option** (`endpoint`, default
  `wss://daten.cafe/ws`); the demo server hosts the `dcaf` topic.
- Credentials are per node: `device` id + `pwd` (app id comes from the user
  store).
- Connecting = enabling the node (`run` option 1). Importing a saved design
  **never auto-connects** — the stored `run` value is restored but ignored
  until the user explicitly connects. Disabling the node or removing it
  unsubscribes, closes the socket and releases the provider.
- Each incoming message appends a row (relative timestamp) and triggers the
  usual `UPD-<nodeId>` signal, updating attached views.
