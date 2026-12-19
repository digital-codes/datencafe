# Proposal

## Why

Two mobile defects reported after `fix-touch-drag-and-edge-routing` landed:
the node picker shows only class icons on phones — the class name is hidden
by a desktop-only utility class — and the port-choice widget for
multi-input targets closes immediately after the drop tap, because the
tap's own synthesized `click` event arrives after the widget has mounted
and is treated as an outside click. Wiring a node to port A or B of one
destination is therefore impossible on a phone.

## What Changes

- NodeSel picker (node add): the short class name SHALL render at every
  viewport width; the `hide-sm-down` utility comes off the label span
  (the longer info tooltip stays desktop-only).
- Port choice on multi-port drop: the Inputsel widget SHALL be a stable,
  distinct step that survives the connect tap — it opens only after the
  tap's `click` has been fully processed, ignores outside clicks
  (`close-on-click-outside: false`), and gains an explicit Cancel action,
  so it closes only on a port pick or Cancel.
- Out of scope: single-port drops (auto-wire unchanged), desktop behaviour
  (widget already stays there), the connect ctx-menu flow itself, edge
  numbering/validation, and node-graph-editor touch gestures (shipped in
  `fix-touch-drag-and-edge-routing`).

## Capabilities

### New Capabilities

(none)

### Modified Capabilities

- `node-graph-editor`: the drop flow on a multi-port target serves the
  port choice as a persistent widget (starts after the drop tap, explicit
  close only) instead of a transient popover that the drop tap can dismiss.
- `mobile-shell`: option lists inside workspace popovers keep their short
  labels visible at phone widths (the icon tile alone is not sufficient).

## Impact

- `src/components/popovers/NodeSel.vue` — label span CSS class + small-width
  layout of the tile row.
- `src/components/popovers/InputselPopover.vue` — explicit Cancel button.
- `src/components/WorkFlow.vue` — Inputsel va-dropdown props and the
  deferred open of `openInputSel`.
- Residual risk noted in todo item 10: on-device walk should confirm the
  port widget behaviour on iOS Safari (synthesized-click timing differs
  from headless Chromium).
