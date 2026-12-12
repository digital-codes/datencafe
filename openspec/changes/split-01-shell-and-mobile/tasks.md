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

## 3. Mobile packaging (mobile-shell)

- [x] 3.1 In `datencafe`: upgrade Capacitor (`@capacitor/*`) 4 → 8 and run `cap sync`
- [x] 3.2 In `datencafe`: rebase `android/`/`ios/` projects on the new Capacitor templates
- [ ] 3.3 In `datencafe`: verify file-pick import, glyph rendering (fonts/emoji) and app-lifecycle/state preservation on device

## 4. Excel import via xlsxReader (dataset-io groundwork; pulled in from phase 05)

- [x] 4.1 In `datencafe/package.json`: replace the direct `xlsx` dependency with the local `xlsxreader` build (vendored tarball, pinned); drop the top-level SheetJS override for app code (kept only for danfojs's transitive dep until phase 02 removes danfojs)
- [x] 4.2 In `datencafe`: port `src/classes/LoadExcel.ts` off SheetJS to `xlsxreader` (`getWorksheetNames`/`readWorksheetByName`), keeping URL fetch fallback, sheet selection, provider meta publishing and node signalling
- [x] 4.3 In `datencafe`: coerce numeric worksheet cells and guard the index header so the resulting DataFrame matches the former SheetJS behaviour
