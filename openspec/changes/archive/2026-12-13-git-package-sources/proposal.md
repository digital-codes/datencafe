# Proposal

> The modernization relied on locally packed companion libraries while
> their own repos were still moving. That phase is done: all four are
> updated and pushed to GitHub (phase branches at tips identical to the
> working mains). This change makes datencafe consume them the way an
> open-source consumer should — from their git origins — before the
> agent-tuning round starts.

## Why

All four companion packages (`dflib`, `datapipes`, `dfconverters`,
`xlsxreader`) are pinned to local filesystem tarballs
(`file:vendor/*.tgz`), so datencafe silo-locks their evolution: updated
library code on GitHub is invisible until somebody re-packs tarballs by
hand, and fresh clones only build if exactly these vendor blobs exist.
The libraries are versioned and pushed — the provenance should show it.

## What Changes

- **Dependency sources switch to git**: in `package.json`, the four
  companions resolve from `https://github.com/digital-codes/*` with
  reproducible semver pins over pushed version tags
  (`#semver:~0.2.x` shape); a fresh `npm install` clones+builds them
  via their existing `prepare` (tsc) step.
- **Version tags pushed**: each library repo tags its current tip
  (`v0.2.0`, `v0.2.1`, `v0.2.3`, `v0.1.0`) so the semver ranges resolve
  deterministically (fallback documented: exact commit pins).
- **Vendor tarballs retired**: `vendor/*.tgz` leaves the repo; the
  lockfile regenerates; nothing else pulls from the local filesystem
  (vite aliases only touch `@` and the danfojs internals, all npm-served).
- **Install provenance documented**: README dev section documents the
  source-of-truth (git URLs, tags, peer-dep note for dfconverters →
  dflib ≥ 0.2.0) and the verified-from-clean-checkout install.
- **Server-side PHP deps stay composer-managed**: `public/php/vendor`
  (lcobucci/jwt) is already git-ignored — rebuilt per deployment via
  `composer install` against the committed `composer.lock`; the web
  bundle must EXCLUDE it (today vite's `public/` copy ships it into
  `dist/php/vendor`), and the zip procedure gains a single `npm run
  bundle` step that builds + excludes vendor; php smoke testing requires
  the composer install first.

Out of scope: the danfojs vendoring/aliasing (separate, npm-served
package), the tfjs-node security debt (split-06), renaming or API changes
in the companion libs, dev-loop conveniences beyond `npm install` (a
local `npm link` workflow stays usable as today).

## Capabilities

### New Capabilities
- `package-sources`: where the in-house companion libraries come from,
  how pins stay reproducible, and the guarantee that a clean checkout
  builds from source without local filesystem artifacts.

## Impact

- `package.json` + generated `package-lock.json` (four dependencies);
  `vendor/*.tgz` deleted from git.
- Four library repos get one annotated tag each (already pushed, tag push
  is the only remote mutation).
- Install/build verification: `npm ci` (or install) from a clean checkout
  must succeed offline-ish (network to GitHub only) and the full suite
  (`npm test`, `npm run typecheck`, `npm run build`) stays green.
- New `bundle` npm script (build + zip, excluding the php vendor dir);
  `docs/phase-08-handover.md` zip-procedure note and `realtime-source.md`
  deployment section updated (composer install before php smoke tests).
- No code changes in `src/`, none in the libraries' sources; no runtime
  behavior change — same published versions as today's tarballs.
