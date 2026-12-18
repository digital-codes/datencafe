# Proposal

## Why

Owner report 2026-12-17 (docs/todo.md items 10/11) with screenshots 2026-12-18
(`tmp/popover-clipped.png`, `tmp/popover-clipped2.png`, `tmp/toolbar-vertical-clipped.png`,
target device `tmp/ipone-se-ios14-375x667px`): on iPhone SE-class portrait viewports
(375x667, iOS 14) the popovers anchored to canvas nodes run past the right viewport
edge and get clipped; a large config popover of a processing element (barplot/lineplot
settings, multiple selects) also overflows the bottom, and its inner X-Axis select
option list spills over the viewport bottom onto the Assistenz pane. The small-screen
canvas toolbar additionally clips its last two icons (upload, new node) in portrait.
Mobile portrait is a primary teaching scenario, so the workspace must be usable there.

## What Changes

- Node-anchored popovers (cfg-value, cfg-select, cfg-mixed, ctx, inputsel, import)
  keep popup panels inside the viewport in portrait: Vuestic `auto-placement` on their
  `va-dropdown` hosts plus the viewport-relative width idiom already proven in
  NodesPopover (media ≤768px: `max-width: calc(100vw - 1rem)!important`), replacing the
  room-stealing `calc(100vw - 100px/200px)` caps that starve 320–375px screens.
- Large popovers become scrollable instead of silently cut: `max-height` panels
  (CfgMixed/CfgValue/CfgSelect/Cfg/Ctx/Inputsel/Account currently `overflow: clip`)
  switch to vertical scrolling so processing nodes with many options keep every
  control and the close button reachable.
- Inner select dropdowns inside popover panels (chart X-Axis/Stacked, math operators,
  etc.) flip/fit within the viewport on small screens (`auto-placement` on Vuestic
  selects) instead of spilling over the assistenz pane.
- Small-screen toolbar (`toolbar-sm`): all ten icons stay visible and tappable at
  320–375px portrait, tightening the existing shrink CSS where the current build
  still overflows; avoid layout dependence on flex `gap` (unsupported in iOS < 14.5,
  the owner's reported iOS 14 device).
- Desktop/small-window layout above the media breakpoint stays unchanged
  (min-widths and `bottom-start` placement preserved).

## Capabilities

### New Capabilities

(none)

### Modified Capabilities

- `mobile-shell`: add a "small-portrait workspace usability" requirement — canvas
  toolbar and popover panels (incl. large many-option panels and their inner select
  dropdowns) must stay visible and operable on narrow portrait viewports (320/360/375
  px). The existing two requirements (installable PWA, web-equivalent behavior) are
  untouched.

## Impact

- `src/components/WorkFlow.vue` — `va-dropdown` props (auto-placement) for the
  `.flow-anchor`-hosted popovers and toolbar dropdowns, `toolbar-sm` CSS, popover
  wrapper constraints.
- `src/components/popovers/*.vue` — width/overflow CSS (NodesPopover idiom generalised:
  CfgMixed, CfgValue, CfgSelect, Cfg, Ctx, Inputsel, Import, Account), mobile min-width
  relaxation, `overflow: clip` → scroll.
- Tests: extend the popover component tests (mixedPopover/popoverHead patterns) for
  large many-options panels; a mobile-fit regression test pinning the popover media
  rules; verification gate remains `vue-tsc --noEmit` + `npx vitest run`.
- Acceptance device checklist run on 375x667 (iPhone SE, iOS 14) portrait; closes
  docs/todo.md items 10 and 11.

## Out of Scope

- Popover dark theming (popovers intentionally stay light — owner decision in the
  dark-mode change).
- The Assistenz pane, TitleBar (version label drop on small screens), and header.
- Landscape orientation or device-orientation handling; viewports ≥ 769px keep today's
  desktop behavior.
- Replacing Vuestic dropdowns/selects with custom floating components.
