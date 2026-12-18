# Design

## Context

See proposal.md — Why. Root cause findings from code inspection (2026-12-18):

- All node-anchored popovers (CfgValue, CfgSelect, CfgMixed, Ctx, Inputsel,
  Import) share one dropdown anchor: `.flow-anchor`, a 1×1px span pinned at
  `left: 50%; top: 45%` of the flow container (WorkFlow.vue:2969) — effectively
  the canvas center. With fixed `placement="bottom-start"` (WorkFlow.vue:2790+)
  every panel grows right+down from center; a 280px panel overflows a 375px
  viewport by ~90px — exactly the clipping in `tmp/popover-clipped*.png`.
- Panel widths: `CfgMixed/Ctx/Inputsel/CfgSelect/CfgValue/Cfg/Import/Account`
  cap at `max-width: calc(100vw - 200px)` (or none) with `min-width: 280px`
  (CfgMixed) / `min-width: 300px` (Settings, Story); at ≤375px these caps either
  starve the panel or leave nothing. NodesPopover already ships the working
  idiom (NodesPopover.vue:36-40, media ≤768px: `max-width: calc(100vw - 1rem)!important`).
- Large panels: most popover `.pop-content` blocks use `max-height` with
  `overflow: clip` — content beyond the cap is silently cut and unreachable
  (no scroll). `overflow: clip` is also unsupported on iOS < 16, so on the owner's
  iOS 14 device the cap does not even clip — panels run under the browser UI.
- Inner selects (e.g. CfgMixedPopover chart X-Axis/Stacked) open their option
  lists downward unconditionally; near the viewport bottom the list spills over
  (popover-clipped2.png).
- The small-screen toolbar (`toolbar-sm`, WorkFlow.vue:2561) already has a
  shrink block (`.toolbar-sm .toolbtn` 0.75rem, padding 0.15rem, gap 0.1rem),
  yet the real-device screenshot (375px portrait) still clips the last two
  icons — either the deployed dist predates the shrink CSS or the spacing still
  overflows. flex `gap` cannot be the only spacing tool: iOS < 14.5 ignores it.
- Vuestic 1.10.3 supports `auto-placement` on both `va-dropdown` and
  `va-select` (verified in `node_modules/vuestic-ui/dist/types`: recalculates
  placement so content stays within target/viewport); `va-select` additionally
  has `keep-anchor-width`.

## Goals / Non-Goals

Goals: portrait 320/360/375px shows every popover panel, large-panel content and
inner select list inside the visible viewport; toolbar icons fit; desktop ≥769px
behavior untouched.

Non-Goals: popover dark theming (stays light per owner decision); redesigning
popover UX (modal sheets, bottom sheets); landscape-specific layouts; TouchLib
or touch-target sizing beyond "tappable"; fixing TitleBar compression.

## Decisions

### D1 — Containment via floating-ui shift/flip (Vuestic props, no manual repositioning)
Correction found while reading the Vuestic 1.10.3 dist during apply: the runtime
already enables `flip` by default (`autoPlacement: true` on va-dropdown AND
va-select via `useDropdownableProps`), but horizontal containment (`shift()`,
floating-ui) only activates with `stick-to-edges` (default **false**). The
panel-level fixes therefore are:
- add `:stick-to-edges="true"` to the six `.flow-anchor`-hosted `va-dropdown`s
  and to the toolbar-hosted panels (Settings, Story in both variants; plus the
  node-add NodesPopover hosted at `#newRef`, whose right-end anchor overflows
  likewise) — `shift()` slides panels horizontally back into the viewport;
- vertical containment stays with the defaults (`autoPlacement` flip +
  `verticalScrollOnOverflow` size middleware, which maxHeight-caps the floating
  panel to the space below/above the anchor).

### D2 — Generalize the NodesPopover width idiom to all popover panels
Uniform treatment (keeps one mental model, matches the proven fix):
- In each popover SFC add/keep the media ≤768px block:
  `max-width: calc(100vw - 1rem)!important` and relax the min-width floor
  (`min-width: 0` in the block; e.g. Settings/Story `min-width: 300px` prevents
  adapting at 320px otherwise).
- Remove/replace the desktop-irrelevant spacing gifts `calc(100vw - 200px)`
  caps only where they conflict at mobile width — base (≥769px) values stay
  untouched so desktop panels keep their sizing (spec scenario "Desktop layout
  unchanged").
- PeekDialog already uses `min(560px, calc(100vw - 32px))`; no change.

### D3 — `overflow: clip` → `overflow-y: auto` + a tuned mobile height cap
Popovers become scrolls instead of silent cuts: switch `.pop-content` to
`overflow-y: auto` in CfgMixed, CfgValue, CfgSelect, Cfg, Ctx, Inputsel and
Account popover. For the mobile block set a conservative cap tuned against 375×667
(TB initial guess `calc(70vh - 8rem)`, i.e. below the iOS Safari chrome + header
+ toolbar + assistenz bar) with the acceptance device checklist as the tuning
gate; desktop keeps today's `calc(80vh - 100px)`.
`vh` is used (not `dvh`/`svh` — unsupported on iOS 14) with a margin so the
largest-viewport semantics of `vh` can't push the panel under browser UI.

### D4 — Inner selects need no extra props (correction during apply)
The screenshot-2 select list was clipped *horizontally because the hosting panel
itself ran past the viewport edge* — the panel-level `stick-to-edges` fix (D1)
fixes the list geometry too. Inner `va-select`s already ship the omit-list:
`autoPlacement: true` (flip above near the bottom), `verticalScrollOnOverflow:
true` (size middleware maxHeight + internal scroll), `keepAnchorWidth: true`
(list = input width). Verified in the 1.10.3 dist, no prop change needed on the
selects themselves; emulation + device checklist confirm the X-Axis list
behaviour end-to-end.

### D5 — Toolbar: deterministic fit, no flex-gap dependence
Keep the two toolbar variants and the existing shrink hook, but make the fit
deterministic at 320–375px:
- spacing via explicit margins inside `.toolbar-sm` (own margins per
  `.tb-actions` child, `margin-right` per group) instead of flex `gap` (iOS
  < 14.5 ignores gap → spacing would collapse/rely on Vuestic defaults);
- keep icon size/padding shrink as today, tighten margins until the ten-button
  row measures ≤ 320 - borders in devtools;
- guard: the ten icons enumerated in the spec render unclipped at 320/375
  (devtools + device pass). Desktop `.toolbar` CSS untouched.
This also resolves the real-device screenshot either way: if the dist was
stale, the deployed zip is rebuilt; if the CSS still overflows, it is tightened.

### D6 — Verification strategy (popovers incl. large ones)
- Unit (vitest, jsdom — same mounting pattern as tests/mixedPopover.test.ts):
  a "large panel" test mounts CfgMixedPopover with many options (≈12 rows,
  selects + inputs) and asserts all rows render and the close payload is
  complete; regression pin test asserting each popover SFC ships the ≤768px
  media block and `overflow-y: auto` (source-level pin, same spirit as the
  LoadExcel strip-semantics pin).
- Headless smoke (optional, mirrors the /tmp/opencode/print-replica chromium
  precedent): vite preview of the built dist, chromium `--headless --screenshot
  --window-size=375,667` to eyeball toolbar + one popover; no new deps.
- Owner device pass (iPhone SE iOS 14, 375×667 portrait, light theme) walking
  the checklist: every popover type, one large processing element (many
  options), inner select lists, toolbar ten icons. Closes todo items 10 + 11.
- Gates unchanged: `npm run build` (vue-tsc) + `npx vitest run`.

### D7 — Owner-adjusted <=996px work-page shell (added 2026-12-18)
Per owner values: at <=996px `.columns` gets `height: 75vh; width: 94vw;
margin-bottom: 1rem; margin-left: .5rem` and `.flowArea` fills it
(`height: 100%`). The flex column shrinks `.columns` only against the page's
own children (667px device -> 466px), so nothing clips below the agent bar.
`.chartArea` keeps height 100% (was 74vh) purely for the pane-toggling pair
to switch without a gap.

### D8 — Prerelease banner removal + tab switch (added 2026-12-18)
Owner decision post-review: the "Achtung Vorabversion" strip goes away in all
modes — implemented once at the provider (`provide('prerelease', false)`,
App.vue) so every view loses the strip; re-enable by flipping to true by flipping to true.
Mobile pane switch becomes a pair of always-visible full-width tabs
(active = warning fill, inactive = backgroundElement, right below the shell
bar; saved strip heights feed the panes via flex).

### D9 — Installed-app start icon (added 2026-12-18)
Owner report: "?" behind the title on a fresh Android PWA start. Root cause
was routing, not icon loading: start_url `/index.html` had no router entry,
`routeInfo`'s fallback icon is literally `question`. Router alias
`/index.html -> /info` fixes every future boot; the title-bar logo now ships
in the SW precache (v2) so offline starts also have the logo image. The PWA
manifest itself is correct (icons/maskable/start_url verified by the
existing pin test).

## Risks / Trade-offs

- [Vuestic auto-placement semantics differ per version] → prop is verified for
  1.10.3 in dist types; behavior re-checked in devtools emulation at 375×667 and
  on device before closing tasks.
- [Media ≤768px block touches mid-size windows] → the idiom is already used by
  NodesPopover at the same breakpoint; desktop scenario in the spec pins ≥769px
  behavior; emulated 700px spot check in tasks.
- [vh-based caps still probe wrong on unusual browser chrome (e.g. bottom bar)
  on iOS 14] → conservative cap margin chosen; device checklist explicitly walks
  a bottom-anchored panel; fallback is a px cap for ≤768×800 in the same block.
- [Source-level CSS pin test is brittle to refactors] → kept tiny (two regex
  asserts per file); flagged in test comments as a pin, deletable together with
  the idiom if a real layout-test harness lands later.
- [Toolbar tightening collides with Vuestic default button margins] → margins
  are set explicitly on the group wrappers; devtools measurement task verifies
  the computed row width, not the CSS intent.

## Migration Plan

Pure front-end CSS/prop change, no data/schema impact. Deploy is the normal
static build (`npm run bundle`). Rollback = revert the commit and re-bundle —
all behavior differences are behind the existing ≤768px media breakpoint and
the added `auto-placement` props.

## Open Questions

None.
