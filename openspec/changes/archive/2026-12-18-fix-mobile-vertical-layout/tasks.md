# Tasks

## 1. Node-anchored popover containment (auto-placement + widths)

- [x] 1.1 Add `:stick-to-edges="true"` to the six `.flow-anchor`-hosted
      `va-dropdown`s in `src/components/WorkFlow.vue` (CfgValue, CfgSelect,
      CfgMixed, Ctx, Inputsel, Import) — flip is already on by default
      (`autoPlacement: true`), `stick-to-edges` supplies the missing
      horizontal `shift()` middleware (see design D1 correction). Verify:
      devtools emulation 375x667 — a panel opened with the canvas center at a
      right-edge node stays inside the viewport (slides/flips instead of
      clipping as in `tmp/popover-clipped.png`).
- [x] 1.2 Generalize the NodesPopover media idiom: in CfgMixedPopover,
      CfgValuePopover, CfgSelectPopover, CtxPopover, InputselPopover,
      ImportPopover, AccountPopover and CfgPopover add the ≤768px block
      `max-width: calc(100vw - 1rem)!important` + mobile min-width relaxation
      (`min-width: 0` in the block); keep all base (≥769px) values untouched.
      Verify: `npx vue-tsc --noEmit` green and a 320px emulated spot check
      shows no horizontal panel overflow.
- [x] 1.3 Toolbar-hosted panels: add `:stick-to-edges="true"` to the Settings
      and Story `va-dropdown`s in both toolbar variants (`.toolbar`/
      `.toolbar-sm` instances, WorkFlow.vue ~2444/2477 and ~2573/2606) and to
      the node-add NodesPopover dropdown anchored at `#newRef` (right-end
      anchor overflows likewise; scope per docs/todo.md item 11 "toolbar
      dropdowns incl. node add"). Verify: opening settings near a small-window
      or mobile right edge keeps the panel in view.

## 2. Large-popover scrolling + inner selects

- [x] 2.1 Switch large-panel `.pop-content` to `overflow-y: auto` and set the
      mobile height cap: CfgMixedPopover, CfgValuePopover, CfgSelectPopover,
      CfgPopover, CtxPopover, InputselPopover, AccountPopover (desktop cap
      `calc(80vh - 100px)` unchanged; ≤768px cap tuned per design D3, initial
      `calc(70vh - 8rem)`). Verify: a many-options mount (task 2.3) is fully
      reachable by scroll; nothing silently cut.
- [x] 2.2 Inner `va-select`s: verified no prop change needed (Vuestic 1.10.3
      defaults already flip above near the bottom edge and maxHeight-cap the
      list — design D4 correction); the horizontal clipping in
      `tmp/popover-clipped2.png` was the hosting panel overflowing and is
      fixed by tasks 1.1/1.2. Verify: devtools 375x667 emulation — X-Axis
      dropdown on a bottom-half node panel stays fully visible.
- [x] 2.3 Unit tests for large panels: extend/clone the
      `tests/mixedPopover.test.ts` pattern — mount CfgMixedPopover with ~12
      options (selects + inputs, plus repeating pattern for CfgValue/
      CfgSelect if props differ) and assert all rows render and the close
      event payload stays complete. Verify: `npx vitest run` green.

## 3. Small-portrait toolbar fit

- [x] 3.1 Rework `src/components/WorkFlow.vue` `.toolbar-sm` spacing to not
      depend on flex `gap` (explicit margins on group wrappers and children,
      per design D5), keeping the existing icon/padding shrink; tighten until
      the ten-icon row measures ≤ 320px minus borders in devtools computed
      layout. Verify: emulation at 375x667 AND 320px portrait shows all ten
      icons (tooltips, settings, zoom fit, story, pdf, screenshot, trash,
      download, upload, new node) unclipped; desktop `.toolbar` section
      unchanged; note for the device pass if the deployed dist was stale.
- [x] 3.2 Regression pin test `tests/mobilePopoverFit.test.ts`: small
      source-level pin asserting each popover SFC from tasks 1.2/2.1 ships
      the ≤768px media block and `overflow-y: auto` (labeled as a pin in a
      comment). Verify: `npx vitest run` green.

## 4. Verification

- [x] 4.1 Full gates: `npm run build` (vue-tsc gate) and `npx vitest run`,
      plus emulated 700px spot check that panels behave as before the change.
      Verify: both gates exit 0.
- [ ] 4.2 Device checklist on iPhone SE iOS 14, 375x667 portrait (light
      theme): every popover type (cfg-value, cfg-select, cfg-mixed incl. a
      large processing element, ctx, inputsel, import, settings, story, peek)
      opens fully inside the viewport; inner select lists visible; all ten
      toolbar icons tappable; screenshot evidence (before/after; repo `tmp/` is owner-owned — evidence staged in `/tmp/opencode/mobile-after-*`).
      Verify: checklist walked, no clipping; closes docs/todo.md items 10+11.
- [x] 4.3 Sync `docs/todo.md`: mark items 10/11 done with evidence pointers
      in the same session as the device pass. Verify: item text updated.

## 5. Owner follow-up: <=996px work-page layout

- [x] 5.1 Apply owner-specified `<=996px` layout in
      `src/views/WorkPage.vue`: `.columns` height 75vh / width 94vw /
      margin-bottom 1rem / margin-left .5rem, `.flowArea` height 100%
      (border/z-index/bg as before); `.chartArea` harmonised to height 100%
      because the panes toggle behind each other (`.covered` z-swap) and a
      74vh vs 100% mismatch would show a gap. Verify: CDP at 375x667 —
      columns x8 / w353 / bottom 651, no viewport overflow, toolbar inside
      pane; screenshot `/tmp/opencode/mobile-after-layout-375.png`;
      `npm run build` + full `npx vitest run` green.

- [x] 5.2 Owner follow-up: banner + tab switch (2026-12-18). Prerelease
      banner removed globally (`provide('prerelease', false)` in App.vue —
      all seven views lose the strip in every mode/theme; freed height flows
      to the panes via the flex column). Mobile switch buttons restyled as
      full-width tabs in `src/views/WorkPage.vue` (both always visible,
      active = warning fill, inactive = backgroundElement, top-rounded,
      flush under the shell bar; labels work.flow / work.view.title).
      Verify: CDP 375x667 — tabs x8/188 w172 each, gap to shell ≈ 2px,
      both states screenshot (`/tmp/opencode/mobile-final-tabs375.png`,
      `/tmp/opencode/mobile-final-chart-375.png`); i18n test green.

- [x] 5.3 Owner follow-up: installed-app start icon (2026-12-18). Diagnosis:
      the "?" behind Daten.Cafe was not an icon-loading/manifest problem —
      the PWA boots on `/index.html` (manifest start_url) which had no
      router entry, so `routeInfo` fell into its deliberate `question`
      default (TitleBar.vue:152) until the first navigation. Fix: router
      alias `/index.html -> /info` (src/router/index.ts). Robustness:
      `/img/logo/datencafe.svg` added to the SW precache (cache bumped to
      `datencafe-shell-v2` so installed clients refresh). Verify: CDP boot
      on /index.html — finalPath `/info`, route glyph `fa-book-atlas`, no
      `fa-question` anywhere; SW cache v2 holds logo + index
      (`datencafe-shell-v2`, logoCached true); SW pin test updated;
      suite green.
