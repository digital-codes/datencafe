# Proposal

> Draft prepared at the end of the split-04 session (2026-12-11) from the
> umbrella plan (`docs/change-breakdown.md` phase 05) and the hand-over notes
> in `docs/phase-01-notes.md` ("Phase 05 — dataset IO" section; "known
> follow-ups" for the IFRAME bridge stub). The next session should refine
> this via the normal propose flow (specs/design/tasks) before applying.

## Why

Phase 05 of the datencafe modernization (dataset IO). Excel ingestion already
moved to the in-house xlsxReader in phase 01 (pulled forward), but the rest of
the load path is still the pre-modernization ad-hoc machinery:

- The CORS fallback is a loose direct-then-proxy sequence in
  `TestFetch.ts`/`DcNode.fetchFile` with a hardcoded `corsProxyExec2.php`
  target (and a literal `localhost:9000` dev special case); when neither works
  the flow opens an IFRAME-driven manual download whose **upload side is a
  stub** — the user must pick the target node by hand (`dataFileTarget` on the
  ctx menu) and downloads are not node-tagged.
- The PHP proxy (`public/php/`: `jw.php` token issue, `corsProxyLogin.php`,
  `corsProxyExec.php`/`corsProxyExec2.php`) has no verified JWT
  signature/expiry check, no host allow-list and no SSRF guard; helper
  scripts (`mkKey.php`, `mkPwd.php`) and `public.pem` sit in the served tree,
  private key git-ignored but deployment secrets management is informal.
- The `RealTime` WebSocket source is hardcoded (`wss://daten.cafe/ws`, topic
  `dcaf` in `RealTime.ts`), tying the demo to one server.

Per umbrella design: 3-step load strategy, node-tagged download/upload bridge
(`datencafe-<nodeId>-<originalName>`), hardened proxy (JWT verification +
SSRF guard + no committed secrets) and a configurable WebSocket source.

## What Changes (draft — refine in design)

- **3-step dataset load strategy** in `TestFetch.ts` + `DcNode.fetchFile`:
  (1) direct browser fetch; (2) login+proxy path — only when a token exists
  and a server is present; (3) manual download-then-upload — always
  available, with clear user messaging per step and no duplicate attempts.
- **Node-tagged download/upload bridge**: serverless downloads carry the
  convention `datencafe-<nodeId>-<originalName>` (extension preserved so the
  correct reader picks the file up); a later upload parses the node id,
  routes the file to the waiting node automatically (no target picker) and
  resumes the pipeline; unmatched uploads get a clear message and are not
  loaded.
- **Proxy hardening** (`public/php/`): server-side verification of token
  signature and expiry on the exec endpoints; host allow-list plus refusal of
  internal/private addresses (SSRF); no committed credentials, keys or
  deployment-specific absolute paths; configuration via committed templates
  (config-file pattern per the phase-02 working model), real values
  git-ignored.
- **WebSocket source (RealTime)**: configurable endpoint (no hardcoded
  host), subscription topic/device/password as today; stop/teardown on
  disable and on node removal; a restored design does NOT auto-connect.
  Source documentation for operating the demo server.
- Keep `tileProxy.php` (phase 03 map tiles) out of scope except not breaking
  it; keep the JWT login UX as-is.

## Capabilities

### New Capabilities
- `dataset-io`: requirements copied from umbrella
  `datencafe-modernization/specs/dataset-io/spec.md` (3-step load strategy,
  authenticated proxy path with SSRF/token verification, manual
  bridge + filename convention, WebSocket streaming source, no committed
  secrets). The Excel/reader requirement is part of the same capability and
  was already delivered in phase 01 — the delta ships with this phase so the
  capability archives as one unit.

### Modified Capabilities
<!-- None. -->

## Impact

- **datencafe**: `src/services/TestFetch.ts` (strategy), `src/classes/DcNode.ts`
  (`fetchFile` sequence + pending-node handoff), `src/components/WorkFlow.vue`
  (upload routing in `handleDataUpload`, filename tagging for the manual
  path), `src/classes/RealTime.ts` (endpoint config), `src/services/UserStore.ts`
  (token flow consumed, not redesigned).
- **datencafe/public/php/**: `jw.php`/`corsProxy*.php` hardened; `mkKey.php`/
  `mkPwd.php` moved out of the served tree or replaced by deployment docs;
  committed config templates (allow-list etc.), git-ignored real values.
- **Docs**: README proxy/dataset sections; `docs/phase-01-notes.md` outcomes
  entry; bundle rebuild per phase convention.

## Out of scope

- Graph editor (04, done), ML lab (06), design exchange (07), agent
  assistant (08).
- Map tile proxy hardening (usage owned by phase 03; stay compatible).
- No new dataset-catalogue features, no backend redesign beyond the hardening
  listed above.
