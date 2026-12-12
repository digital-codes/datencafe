# Proposal

## Why

datencafe's UI layer (Ionic 6) and build chain (Vue CLI/webpack) are outdated
and heavy, and its mobile packaging (Capacitor 4) is four majors behind — all of
which make the code hard to teach from and to extend. This is **phase 01** of
the datencafe modernization (see `docs/change-breakdown.md` and the umbrella
change `datencafe-modernization`): it replaces the shell and the packaging so
that every later phase has a light, current base to build on.

## What Changes

- **BREAKING** Replace the Ionic 6 UI kit and the Vue CLI/webpack build with
  Vue 3 + Vite + Vuestic UI, following the `mpyctlapp` reference stack.
- Migrate routing off `@ionic/vue-router` to `vue-router`; rewrite views and
  components off Ionic components; add a shared Vuestic layout/theme and keep
  the existing i18n.
- Adopt strict TypeScript and vitest as the base for the whole codebase (the
  cross-cutting quality work that later phases reuse).
- **BREAKING** Upgrade Capacitor 4 → 8 and rebase the native Android/iOS
  projects on the current templates.

Out of scope (later phases): node/data-engine, visualization, graph editor, Excel
and CORS/file-bridge, proxy hardening, ML lab, design exchange and the agentic
assistant.

## Capabilities

### New Capabilities
- `app-shell`: SPA shell — build tooling, routing, layout, theming, i18n and responsive behaviour on the Vue 3 + Vite + Vuestic stack.
- `typescript-quality`: strict TypeScript across app and companion libraries, plus a runnable automated test suite.
- `mobile-shell`: Capacitor packaging of the web app for Android/iOS.

### Modified Capabilities
<!-- None: greenfield; this phase adds its capabilities fresh. -->

## Impact

- Frontend app (datencafe): build config (`vue.config.js` → Vite), `index.html`,
  all views and components, `src/router`, `src/services`.
- Dependencies removed: `@ionic/vue`, `@ionic/vue-router`, `@ionic/cli`,
  `@vue/cli-*`; test tooling (`jest`, vue-jest setup) replaced by `vitest`;
  direct `xlsx` dependency replaced by in-house `xlsxreader` (Excel import
  only; danfojs keeps a transitive SheetJS until phase 02 removes danfojs;
  CORS/file-bridge work stays in phase 05).
- Dependencies added: `vite`, `@vitejs/plugin-vue`, `vuestic-ui`,
  `vue-router`, `vitest`, `html2canvas` (was imported but never declared);
  Capacitor `@capacitor/*` upgraded to 8.
- Companion repos: a shared strict `tsconfig` base is added for
  `dflib`/`dfConverters`/`xlsxReader`/`dataPipes` (consumed locally).
