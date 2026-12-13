# Design

## Context

`package.json` pins all four companions to `file:vendor/*.tgz`
(dflib 0.2.0, datapipes 0.2.1, dfconverters 0.2.3, xlsxreader 0.1.0 —
exactly what the sibling repos publish). All four GitHub repos
(`digital-codes/*`) are pushed with `main` at the library tip; each has
`prepare: npm run build` (tsc) and a committed `dist/` with
`index.d.ts`. dfconverters declares dflib ≥ 0.2.0 as a `peerDependency`
(its own tip commit already fixed the tarball-peer breakage). None of the
repos carries npm version tags yet.

## Goals / Non-Goals

**Goals:**
- One-time, deterministic switch: same library code as today, but
  sourced from GitHub, with tag-based future upgradability.
- Clean-checkout install proven (network to GitHub/npm only).

**Non-Goals:**
- Republishing/patching library sources; bundling the libraries into
  this repo; touching danfojs vendoring or split-06 items; CI pipelines
  for the companion repos (they stay repo-local builds via prepare).

## Decisions

### D1 — Semver ranges over pushed version tags
`"dflib": "github:digital-codes/dfLib#semver:~0.2.0"` shape per library
(npm resolves the tag). Apply task tags each repo at its current tip
(annotated `v0.2.0`/`v0.2.1`/`v0.2.3`/`v0.1.0`) and pushes tags. Per
library the tag corresponds to the exact version the vendor tarball
packed — no behavior change.
*Alternative considered:* exact commit pins (`#ddb4940`) — most
deterministic but self-rotate into staleness with zero signal; semver
ranges + tags communicate compatible upgrades and `npm update`
workability. Fallback documented: if a repo must not carry tags, pin the
exact commit sha instead (still satisfies the spec's deterministic
resolution scenario).

### D2 — `github:` shorthand, not `git+https://` long form
`github:user/repo` is npm-normalized to the https git URL, keeps the
spec terse. Explicit `git+https://github.com/…` is functionally equal —
either satisfies the spec; implementation picks one and stays consistent.

### D3 — Let npm's peer auto-resolution cover dfconverters → dflib
dfconverters declares dflib as a peer (`>=0.2.0`); datencafe pins dflib
directly, so npm installs satisfy the peer (npm ≥ 7 auto-installs/vets
peers). No version juggling beyond pinning both libraries.
*Alternative:* pin an exact dflib inside dfconverters' devDeps — already
the case there; nothing to change in this repo.

### D4 — Lockfile is the legibility layer
After switching, commit ONE regenerated `package-lock.json` that records
the resolved git commits for all four packages; `npm ci` then reproduces
exactly this set everywhere. The `#semver` range decides future upgrades,
the lockfile decides today's install — same policy as every other
dependency in this project.

### D5 — Vendor retirement is deletion, not residence
`git rm vendor/*.tgz` (no keeping "just in case": the tags ARE the
archive; tarballs re-pack trivially via `npm pack` in each repo if a
local override is ever needed). The `.gitignore` glob for vendor remains
harmless.

### D6 — PHP vendor: exclude from the bundle, recreate per deployment
`public/php/vendor` is already git-ignored (0 tracked files) with
`composer.json`/`composer.lock` committed — the repeated incident is
only the ZIP: vite copies `public/` wholesale into `dist/`, so
`dist/php/vendor/` ships and the endpoints appear "installable" when
they must not be. Fix at one level: a `bundle` npm script
(`npm run build && zip -rq datencafe-web-dist.zip dist -x 'dist/php/vendor/*'`)
becomes THE documented pack step (handover note + realtime-source
deployment section), `composer install` stays the documented
precondition for php smoke tests (composer.lock guarantees identical
lcobucci/jwt). Keeping vite's public copy as-is is deliberate: excluding
vendor inside vite would need a copy-pattern detour, and the zip filter
is auditable in one line.
*Alternative considered:* excluding vendor in the Vite config — rejected:
spreads the rule over two tools and hides it from the pack procedure.

## Risks / Trade-offs

- [Library build breaks a future install] → companions already build in
  their own workflow; pkgs carry committed `dist/` AND a prepare build,
  so an invalid source build fails loudly at install — same guarantee
  the spec pins. Lesson from dfconverters tip: peer-vs-file packaging
  already greppable in that history.
- [GitHub reachability (school/offline classrooms)] → installs are a
  developer-time, not runtime, concern; the web bundle ships built
  assets unchanged. Same risk class as every npm dependency already in
  the file.
- [Tag drift] → tags are annotated + pushed once; regeneration without a
  version bump violates the range contract — the lockfile catches it
  (resolution hash changes and gets reviewed).

## Migration Plan

1. Tag the four library repos at their current tips and push tags.
2. Switch dependency sources in `package.json`, regenerate the lockfile.
3. Delete `vendor/*.tgz`.
4. Verify: fresh-clone `npm install` builds companions; suite, typecheck
   and web bundle stay green; commit.
Rollback = `git revert` the single commit (file: tarballs restored from
history).

## Open Questions

None — pinned versions equal today's tarball versions by construction.
