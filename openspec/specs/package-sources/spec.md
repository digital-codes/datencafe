# package-sources Specification

## Purpose

Governs where datencafe's in-house companion libraries are sourced from
and how reproducibly a checkout builds — so library development on GitHub
is the single source of truth instead of hand-packed vendor artifacts.

## Requirements

### Requirement: Git-sourced companion libraries
The companion libraries that datencafe depends on — dflib, datapipes,
dfconverters and xlsxreader — SHALL be installed from their GitHub
repositories (`digital-codes/*`), not from local filesystem archives, so
library changes reach datencafe through the normal git flow.

#### Scenario: Fresh install resolves git sources
- **WHEN** a clean checkout runs `npm install`
- **THEN** all four companion packages are fetched from their GitHub repositories and present in `node_modules` under their published names

#### Scenario: No local filesystem dependency
- **WHEN** the repository is inspected
- **THEN** no dependency URL points at a local path (`file:`) and the vendor tarballs are removed from the repo

### Requirement: Reproducible pins
Each companion dependency SHALL pin its source with a version tag /
semver range over pushed tags (or an exact commit when a tag cannot be
used), so the same commit resolves the same library code on every
install; upgrades happen by merging library releases and re-pinning.

#### Scenario: Deterministic resolution
- **WHEN** the dependency spec of a companion package is resolved on two machines
- **THEN** both resolve the identical library revision (same commit)

#### Scenario: Consumer-side peer dependency holds
- **WHEN** dfconverters is installed from git
- **THEN** its peer dependency on dflib (>= its pinned version) is satisfiable by the datencafe installation without extra action

### Requirement: Build from source without artifacts
A clean checkout SHALL install and build relying only on network access
(GitHub and npm) — the companion libraries' own `prepare`/build steps
produce their dist artifacts; failing their build fails the install
loudly instead of silently reusing stale artifacts.

#### Scenario: Install builds the companion dist
- **WHEN** the companion packages are installed from git
- **THEN** each runs its declared build/prepare step and produces its dist output before `node_modules` is considered ready

#### Scenario: Suite stays green after the switch
- **WHEN** the datencafe test suite and production build run after the source switch
- **THEN** tests, typecheck and the web bundle build succeed with the git-sourced packages

### Requirement: Composer-managed server dependencies
The server-side PHP dependencies (`public/php/vendor`, e.g. the JWT
library) SHALL be composer-managed: `composer.json`/`composer.lock` are
committed, `vendor/` never enters git or the deployment bundle, and a
deployment recreates vendor via `composer install` before any PHP
smoke/testing.

#### Scenario: Vendor not tracked, never shipped
- **WHEN** the repository is inspected and the web bundle (`datencafe-web-dist.zip`) is built from a checkout with a populated php vendor dir
- **THEN** `public/php/vendor` (and its bundle copy `dist/php/vendor`) contains no tracked files and the bundle archive excludes the vendor directory entirely

#### Scenario: Deployment recreates vendor before testing
- **WHEN** a fresh deployment is set up for smoke testing the php endpoints
- **THEN** running `composer install` in the php directory (against the committed lock) produces the vendor tree the endpoints require, and the docs state this as a precondition

#### Scenario: Bundle step is one command
- **WHEN** a future session packs the web bundle
- **THEN** a single documented command builds and zips the bundle with the php vendor excluded
