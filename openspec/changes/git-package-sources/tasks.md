# Tasks

## 1. Library tags (remote, one-off)

- [x] 1.1 In each companion repo (~/repos/dfLib, dataPipes, dfConverters, xlsxReader) create an annotated version tag at the current tip (`v0.2.0`, `v0.2.1`, `v0.2.3`, `v0.1.0` — matching the versions the vendor tarballs packed) and push it; verify `git ls-remote --tags origin` lists them

## 2. Dependency switch (`package.json`, `package-lock.json`, `vendor/`)

- [x] 2.1 Replace the four `file:vendor/*.tgz` entries with GitHub semver sources (`github:digital-codes/dfLib#semver:~0.2.0`, `…/dataPipes#semver:~0.2.1`, `…/dfConverters#semver:~0.2.3`, `…/xlsxreader#semver:~0.1.0`); verify the resolved versions equal the tarball versions
- [x] 2.2 Regenerate `package-lock.json` (`npm install`); confirm the lockfile records the four git resolutions incl. commit ids and that dfconverters' dflib peer is satisfied
- [x] 2.3 `git rm vendor/dflib-0.2.0.tgz vendor/datapipes-0.2.1.tgz vendor/dfconverters-0.2.3.tgz vendor/xlsxreader-0.1.0.tgz`; grep the repo for remaining `file:vendor` references (docs, scripts) and fix them

## 3. PHP vendor: composer-managed, bundle-excluded

- [x] 3.1 Add the `bundle` npm script (`npm run build && zip -rq datencafe-web-dist.zip dist -x 'dist/php/vendor/*'`) and run it; verify the built `datencafe-web-dist.zip` contains NO `php/vendor` path while `dist/php/composer.lock` + endpoint php files ship as before
- [x] 3.2 Update the deployment docs that must run composer install: `docs/realtime-source.md` proxy-deployment checklist gets the explicit `composer install` precondition line for php smoke; the `docs/phase-08-handover.md` zip-procedure note switches to `npm run bundle` and names the composer step

## 4. Verification (clean environment)

- [x] 4.1 Prove a clean install: remove `node_modules` (or use a scratch clone), run `npm install`, and record that only GitHub/npm network was needed and the companion prepare builds ran; then `npm test` (full offline suite green) and `npm run typecheck`
- [x] 4.2 `composer install` in `public/php/` (fresh-clone simulation: delete `vendor/` first) recreates the vendor tree; php token mint/verify smoke still passes against it; `npm run build` web bundle unchanged in behavior (bundle sizes within band)

## 5. Documentation

- [x] 5.1 README dev section: dependency provenance note (git sources, tags, peer-dep dfconverters→dflib, fallback commit pin) + the composer/bundle rules (vendor never in git or zip), replacing the vendored-library mention; phase-08 handover item updated
- [x] 5.2 Record the install-proof outcome in the phase notes (resolution table package → tag → commit; composer lock digest)
