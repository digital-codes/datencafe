# Design

## Context

Sheets are already computed in `loadXls` via xlsxreader `getWorksheetNames`
and only appear in the warning alert; the config dialogs receive
`instance.config.options` directly (WorkFlow configure switch). Owner device
example: the six Bruchsal sheet names (tmp/flow.json + screenshot), story
records the user guessing sheet names ("1", agent "Blatt1").

## Decisions

- D1: class-level hook `prepareOptions(options)` (optional, awaited by
  WorkFlow before the value/mixed dialogs) instead of a WorkFlow-side class
  check — any loader can grow one without new WorkFlow branches; failures
  are caught and logged, dialogs open regardless.
- D2: the workbook bytes are cached on the instance at load time (URL and
  file paths converge in loadXls); sheet names cache from the load pass and
  re-derive from the bytes in the hook when stale.
- D3: the blank choice stays "" so the existing positional configure()
  semantics (empty string = pick first sheet, warning branch) keep working;
  CfgValuePopover renders `type: "select"` options with `choices`.
- D4: stale stored values resolve to the first sheet at dialog assembly; the
  loader runtime validation (invalid sheet → alert) stays as the safety net.

## Risks / Trade-offs

- [Late dialog on slow workbooks] → the hook re-derives names only when the
  cache is empty; after a load pass it is synchronous data reuse.
- [Select rendering in CfgValuePopover is new for that dialog] → the mixed
  popover already renders selects; the value dialog gains one branch.

## Open Questions

None.
