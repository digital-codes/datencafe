# Design

## Context

Both defects reproduced live via CDP touch emulation on a 375x667 viewport
(dev server, existing harness):

- NodeSel label spans are in the DOM at phone width but computed
  `display: none` — the Vuestic utility `hide-sm-down` hides them below
  576px (`NodeSel.vue`, all three group lists).
- After a drop tap on a multi-port target, the Inputsel `va-dropdown`
  mounts while the tap's synthesized `click` is still queued; the click
  registers as an outside click and closes the widget instantly. The same
  mechanism closes a freshly-opened ctx dropdown ≤30ms after a touchEnd in
  headless Chromium. On desktop the `click` dispatches before the widget
  mounts, which is why the flow works there. Vuestic exposes
  `close-on-click-outside` on `va-dropdown` (verified in the installed
  1.10 typings).

## Goals / Non-Goals

**Goals:**

- Short class names visible in the node picker on phones.
- Port choice is a deliberate, tap-proof step on touch devices.

**Non-Goals:**

- Auto-wiring single-port drops, ctx-menu flow changes, desktop
  interaction changes, new interactivity elsewhere.

## Decisions

1. **Labels: remove `hide-sm-down` from the label span only.** The info
   tooltip span keeps `hide-sm-down` (phones show the short name; the long
   info line would crowd the row). No layout restructuring — the label
   already sits beside the tile, and the popover-fit media queries from
   `fix-mobile-vertical-layout` keep the panel within the viewport.
   *Alternative*: move labels under tiles in a stacked layout — rejected
   (bigger restyle with no benefit; the row fits with the tooltip gone).
2. **Port widget: belt-and-braces persistence.**
   a. Set `close-on-click-outside: false` on the Inputsel `va-dropdown`,
      so no stray click can dismiss it.
   b. Add an explicit Cancel button to `InputselPopover` (i18n de/en) that
      resolves the popover as `backdrop` (no edge).
   c. Defer `openInputSel` by one short timeout (≈350ms, past the click
      dispatch window of the drop tap) so the widget mounts after the drop tap
      has fully concluded — it never even participates in the same gesture.
   *Alternatives considered*: two-step connect (drop wires nothing, user
   re-taps to pick a port) — rejected: deviates from desktop flow and adds
   a step for the single-port majority; connecting the first free port
   automatically and re-wiring via the edge menu — rejected: silently
   chooses a port the user sees as wrong, plus journal churn on rewire.
3. **Scope guard for the ctx-menu close.** The same outside-click
   mechanism can close a fresh ctx dropdown on touch in headless, but real
   iOS Safari does not fire a click after a long-press, and the user's
   device reports show the menu working; no act here — the on-device walk
   (todo item 10) stays the check.

## Risks / Trade-offs

- [Deferred open adds ~350ms before the port widget appears] → imperceptible
  next to the drop gesture; single-port drops keep wiring instantly.
- [`close-on-click-outside: false` makes stray taps harmless but needs the
  widget's own Cancel] → Cancel button ships in the same change; port
  pick still closes programmatically via the existing `popUp` dismiss path.
- [hide-sm-down removal changes desktop between 576–768px?] → the label
  already showed ≥576px; nothing between 576 and 768 changes; below 576 is
  the intended fix.

## Migration Plan

App-side only (no dependency changes): CSS/class edits, a dropdown prop,
a defer in `openInputSel`, an i18n string pair. Verification: CDP touch
emulation repro of both defects (before/after), vitest suite, vue-tsc.
Rollback: revert the three files.

## Open Questions

None — the widget behaviour decisions are settled by the user's framing
("separate, distinct interaction") and the single-faithful implementation.
