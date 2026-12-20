# Proposal — add-proxy-domain-gate

## Why

The cross-origin read proxy (`corsProxyExec2.php` via `proxyGuard.php`)
today decides between allow-list and private-address checks only. Two
gaps stay open once a second credential-carrying backend exists:

1. There is **no deny-side**: a host on the allow-list is always relayed,
   even when the operator no longer wants the proxy to touch it at all.
2. **Protected hosts need credentials the relay cannot attach.** The
   GENESIS-Online services accept their credentials only as HTTP headers
   (`username`/`password`); the genesis bridge currently re-implements
   that knowledge privately, and the generic proxy would answer a
   Code 15 to any destatis target because nothing attaches the
   deployment's credentials.

At the same time the genesis bridge's per-table CSV cache
(`<basedir>/genesis_cache`) proved unnecessary weight: every call is a
single bounded download, the teaching scenario volume is low, and the
owner decided to drop the caching (repeats go live; the flock
serialization against the >3-parallel destatis policy stays).

Ownership decision (owner, 2026-12-20): the proxy gains a **target-host
domain gate** with a deny file and an opt-in credential-mechanism
registry, and the genesis bridge drops its cache and rides the shared
gate/mechanism library.

## What changes

- **`basedir/blacklist.txt`** (deny side, only when the file is
  present): one hostname per line, `#` comments and blank lines
  skipped, optional leading dot matches subdomains — a listed host is
  refused (403) by EVERY outbound `/php/` relay (the generic proxy and
  the genesis bridge alike), even when the allow-list would pass it.
- **`config.ini` `[DOMAINS]`** (opt-in, protected side): maps a
  `hostname = mechanism:section`:
  - `userpass:SECTION` attaches `username`/`password` HTTP headers from
    that config section (the GENESIS transport shape),
  - `bearer:SECTION` attaches `Authorization: Bearer <token>` from that
    section's `token` key,
  - no matching entry keeps today's credential-less behavior; an
    unknown mechanism answers a 500 config error instead of silently
    fetching without credentials (fail-closed).
- **`proxyGuard.php`** hosts the shared logic: `domainDeny(list)` from
  `blacklist.txt` and `domainMechanismFor(host)`/`domainCredentials(host)`
  from `[DOMAINS]`, both runnable from the existing CLI harness
  (`tools/proxyGuardTest.php`).
- **`corsProxyExec2.php`** consults the gate after the SSRF verdict and
  attaches the mechanism's headers before the curl relay; redirects
  stay unfollowed, so the check cannot be bypassed by a hop.
- **`genesisData.php`** drops the FS cache entirely (download, unzip and
  head-strip stay; only `find`/`data`/`meta`/`file` plus flock remain)
  and resolves its credentials through the shared domain library — the
  `[GENESIS]` config section stays as the *credential section* but is no
  longer read privately; the `cachedir`/`csvttl` keys and the
  `genesis_cache` directory disappear.

## Impact

- `config.ini.example` (new `[DOMAINS]` section, `[GENESIS]` reduced to
  `user`/`password`/`api`), deployment docs, README agent paragraph
  (no-cache note), `tools/proxyGuardTest.php` CLI harness.
- Spec deltas: **dataset-io** (the proxy contract gains the domain gate)
  and **dataset-search** (the genesis data path becomes cache-free with
  the shared mechanism lookup).
- No client change: the loaders/tools keep their call shapes; results
  are byte-identical minus caching latency.

## Out of scope

- Per-path or per-table granularity in the gate (host granularity only,
  mirroring the allow-list convention).
- Token rotation/sync mechanisms for `[DOMAINS]` sections (the
  deployment edits `config.ini`; the client-facing API surface does not
  change).
- Any client-side cache (the browser never caches destatis responses).
