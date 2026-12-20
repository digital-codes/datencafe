# Design

## Context

- Plan gate today: exactly ONE chip ("Plan freigeben", AgentPane.vue
  plan-card button) calls `approvePlan()` (agent.ts:416) — flips
  `planApproved`, clears `pendingPlan`; the write gate
  (`ctxWriteAllowed/writeState`, agent.ts:791-794) opens for the run.
  The spec explicitly forbids chat-text approvals (anti-hallucination).
  The failed pyramid run handled a wrong plan materially BECAUSE the
  only path was formal approval; no cheap "build-and-review" existed.
- LoadCsv: static options `url`/`license`/`attribution` (config
  `value` fields); publish paths `load(url)` and `upload(file)` both
  materialize `this.df` from `csvFrame(text)` and push
  `DcNode.dfd.toJSON(this.df)` into the providers store. The loader
  knows the URL (config current/value) / the uploaded `file[0].name`.
- The failed pattern: N per-age CSV files stacked with `addrows` cannot
  be grouped by origin (no node creates literal columns — combine and
  dfmath refuse literals by design).

## Goals / Non-Goals

- Goals: a second, intent-distinct plan-card chip (mechanically the same
  gate); a loader-built-in origin column (`df["<name>"] =
  <dateiname-stamm>`) so stacked frames become groupable; catalog +
  recipe teaching for both.
- Non-Goals: chat-text approvals; popover URL→label auto-prefill;
  other loaders (LoadJson/LoadText/LoadExcel) — copy the pattern later;
  changes to `dfmath`/combine literal rules; any write-gate mechanic
  change.

## Decisions

1. **Try chip = same gate, different intent.** `tryApprove()` flips the
   very same `planApproved` (no second permission model) plus a
   `tryApproved` evidence flag for the trace/plan rendering; `reset()`
   clears both. Rationale: the anti-hallucination property stays in the
   UI (chips approve, never chat), and the build path stays ONE code
   path. Alternative rejected: a text-parsed "bau einfach" — exactly the
   hallucination vector the spec forbids.
2. **Prompts teach the reviewer mode, not a new gate.** `.stages.build`
   gains one sentence (en/de): the chip may be the plain OR the try
   flavor; after a try-build, `getState` corrections from the user are
   the recovery path (single-op direct writes or new cards only when the
   user asks for more structure). No tool/loop change.
3. **Label semantics: name = typed text, value = inferred stem.** The
   `label` option text is the COLUMN NAME (default empty = off); the
   constant VALUE is always the file-name stem (URL basename without
   extension; upload: `file[0].name` stem). Rationale: `df["altersgruppe"]
   = dateiname` is exactly one decision for the user (the name); the
   value is the machine-knowable part and stays inference. Existing
   columns never collide (name conflicts skip the label column — loaded
   columns win).
4. **Injection point.** When the label is active, receive the stem into
   `load()`/`upload()`, extend the parsed rows (toJSON record objects)
   with the constant key and rebuild `this.df` BEFORE the providers
   update in both paths. Configure positional args grow to 4
   (url/license/attribution/label) — existing 3-arg callers keep working
   (configure loops over the provided array only).
5. **Teaching.** loadcsv `function` text rides its existing digest
   (label clause added, still ≤ bound); the totals recipe `notes` gains
   the one-line stack-and-group recommendation (label per loader →
   addrows → aggvalues Group on the label).

## Migration Order

1. `agent.ts` try state + `AgentPane.vue` chip + locales (de/en).
2. `prompts.en/de.json` `.stages.build` sentence.
3. `LoadCsv.ts` label option + injection (URL + upload paths).
4. `nodeTypes.json` loadcsv texts + totals-recipe note (de/en aligned).
5. Tests: loader label (URL path via the loadStrategy-style fetch stub,
   upload path, empty-no-op, 3-arg compat), plan-gate (chips flip the
   same state), prompts assertion update if the build text is pinned.
6. Specs at archive sync (agent-assistant MODIFIED, data-engine ADDED).

Dependencies added/removed: none.

## Risks / Trade-offs

- The try chip could invite builds the user never reads → mitigated: it
  is an explicit chip press, and corrections are the designed follow-up;
  the trace row marks the build as try-approved.
- Label name collisions with loaded columns — documented behavior
  (loaded columns win, label skipped); teaching says pick a fresh name.
- Deep-link/service-worker caches must not pin the old 3-option loader
  popover — no schema change for the popover (options render from the
  class config), zero cache risk.
