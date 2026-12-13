# Tasks

> Phase 01 of `datencafe-modernization` (see `docs/change-breakdown.md`).
> Adds capabilities `app-shell`, `mobile-shell`, `typescript-quality`.
> Work happens on the local fork `~/repos/datencafe` (commit-only; never
> push `origin`). Companion-lib changes are imported locally.

## 1. Toolchain and shell (app-shell)

- [x] 1.1 In `datencafe`: replace Vue CLI with Vite (`vite.config.ts`, `index.html`); remove `vue.config.js`, `babel.config.js`
- [x] 1.2 In `datencafe/package.json`: add `vuestic-ui`, `vite`, `@vitejs/plugin-vue`, `vue-router`; remove `@vue/cli-*`, `@ionic/cli`
- [x] 1.3 In `datencafe`: set up the Vuestic plugin, theme provider and a shared layout replacing the `ion-*` shell
- [x] 1.4 In `datencafe`: migrate `src/router/index.ts` off `@ionic/vue-router` to `vue-router`
- [x] 1.5 In `datencafe`: rewrite `src/views/*.vue` and `src/components/*.vue` off Ionic components
- [x] 1.6 In `datencafe`: keep i18n working on the new shell; verify de/en switching

## 2. TypeScript and tests base (typescript-quality)

- [x] 2.1 In `datencafe`: unify `tsconfig.json` to strict; add a shared strict base config for the companion libs
- [x] 2.2 In `datencafe`: switch the test runner to vitest; remove the jest config and the `@vue/test-utils` jest setup
- [x] 2.3 In `datencafe`: strict typecheck passes with zero errors
- [x] 2.4 In `datencafe`: add CI that type-checks and runs the full test suite

## 3. Mobile: web + installable PWA (mobile-shell; Capacitor targets dropped — owner decision 2026-12-13)

- [x] 3.1 In `datencafe`: upgrade Capacitor (`@capacitor/*`) 4 → 8 and run `cap sync` (historical step; targets dropped again on 2026-12-13 by owner decision)
- [x] 3.2 In `datencafe`: rebase `android/`/`ios/` projects on the new Capacitor templates (historical step; see 3.4)
- [x] 3.4 In `datencafe`: drop the native targets completely — remove the 8 `@capacitor/*` dependencies from `package.json`, delete `capacitor.config.ts`, `android/` and `ios/` (53+20 tracked files, ~54 MB) — verify: `rg -rn "@capacitor" src` was already empty before, `npm install` refreshes the lockfile, `npm run typecheck` + `npm run build` clean
- [x] 3.3 In `datencafe`: verify file-pick import, glyph rendering (fonts/emoji) and app-lifecycle/state preservation in the installed PWA
  - amended 2026-12-13 (owner decision): the native-device check becomes a browser/PWA check — file-pick via the html file input in a mobile browser, session lifecycle per the PWA requirement; automated checks in 3.5/3.6 + the owner's one-time install check below (workflow follow-up)
- [x] 3.5 In `datencafe`: add the minimal PWA — `public/manifest.webmanifest` (name/short_name, theme color, maskable icons from the existing logo), `<link rel="manifest">` + theme-color/apple-touch meta in `index.html` — verify: the built `dist/` ships manifest + meta (inspect after `npm run build`)
- [x] 3.6 In `datencafe`: add `public/sw.js` (versioned offline-shell cache, network-first for navigations, cache-first for static assets with graceful data failure) + registration in `src/main.ts` — verify: `npm run build` ships `dist/sw.js`; vitest pins the registration contract; the existing `dist/.htaccess` no-cache rule for index.html stays untouched (network-first navigation must revalidate)
- [x] 3.7 In `datencafe`: gates — full offline suite (`tee` log), `npm run typecheck`, `npm run bundle` (zip carries manifest/sw) — verify: all green with the retained log

## 4. Excel import via xlsxReader (dataset-io groundwork; pulled in from phase 05)

- [x] 4.1 In `datencafe/package.json`: replace the direct `xlsx` dependency with the local `xlsxreader` build (vendored tarball, pinned); drop the top-level SheetJS override for app code (kept only for danfojs's transitive dep until phase 02 removes danfojs)
- [x] 4.2 In `datencafe`: port `src/classes/LoadExcel.ts` off SheetJS to `xlsxreader` (`getWorksheetNames`/`readWorksheetByName`), keeping URL fetch fallback, sheet selection, provider meta publishing and node signalling
- [x] 4.3 In `datencafe`: coerce numeric worksheet cells and guard the index header so the resulting DataFrame matches the former SheetJS behaviour

## Workflow follow-up

- Owner one-time check (any phone/tablet): open the deployed site, 'Add to home screen', run a file-pick import — closes the amended 3.3 device verification informally (owner decision 2026-12-13: split-01 closes with web + PWA; device checks were the blocker).
- Mirror push check: main carries the whole day (agent-tuning, split-06, superseded umbrella, security hygiene, live hardening, split-01 close + release tag).
