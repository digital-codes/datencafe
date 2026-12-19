# Tasks

## 1. Node picker labels (datencafe repo, `src/components/popovers/NodeSel.vue`)

- [x] 1.1 Remove `hide-sm-down` from the three label spans (source /
  processing / display lists); keep it on the info tooltip spans; verify at
  375x667 via CDP that each rendered class row reports a visible label
  with the localized short name.
- [x] 1.2 Verify desktop (>=576px) rendering unchanged (label + info present)
  in the same CDP pass at 768px.

## 2. Port choice widget (datencafe repo, `WorkFlow.vue` + `InputselPopover.vue`)

- [x] 2.1 Set `close-on-click-outside: false` on the Inputsel va-dropdown;
  add an explicit Cancel button to `InputselPopover` (i18n de/en) that
  resolves the popover as `backdrop` (no edge wired); run `npx vitest run`
  green.
- [x] 2.2 Defer `openInputSel` by ~350ms (after the drop tap's click has
  been dispatched); verify via CDP touch flow on 375px: long-press source
  `Verbinden`, drop on the two-port target, then the widget appears AND
  remains open at 1s/2s with both port buttons.
- [x] 2.3 Verify the pick and cancel paths end-to-end via CDP: port A tap
  wires an edge (label `e1-A`, port state occupied); Cancel wires nothing.
- [x] 2.4 Verify a canvas background tap while the widget is open does NOT
  close it, and single-port drops still auto-wire unchanged.

## 3. Gate

- [x] 3.1 Full gate: `npm run build` (vue-tsc) + `npx vitest run` green;
  update the on-device checklist in `docs/todo.md` item 10 (port widget +
  node picker labels) per the AGENTS.md discipline.

## Workflow follow-up

- Archive the change after the project's review requirements are satisfied.
