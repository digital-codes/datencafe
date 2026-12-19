# Proposal

## Why

The agent (and its prompt/recipe layer) currently learns node semantics only from
the localized `info` tooltip texts in `src/assets/nodes/nodeTypes.json`. Those
texts mix UI wording, warnings and contract fragments, so the assistant
misunderstands node behaviour (the confusion the owner reports today lives
exactly there: e.g. barplot series rules, selrows keeping the filter column,
aggvalues role model). The code in `src/classes/*.ts` is the ground truth, but
the agent never sees it. A machine-oriented, implementation-faithful description
per node class closes this gap at the single place all node texts already come
from.

## What Changes

- Add a new `function` field to every implemented entry in
  `src/assets/nodes/nodeTypes.json`: one English text per class written in a
  pandas-like, SQL-like or NumPy-like operational style (e.g. `SELECT * FROM A
  WHERE col <op> value`, `np.polyfit(x, y, 1)`), stating input/output columns,
  options, defaults, invalid-input and publish behaviour — derived line-by-line
  from the actual class implementations in `src/classes/` (no hallucinated
  capabilities).
- Classes whose behaviour cannot be honestly captured in that pandas/SQL style
  (streaming, renderers, loaders with side effects) get a faithful English
  `function` text in the same field where possible and are listed with reasons
  in a separate review document (`docs/node-function-review.md`) for the owner.
  Not-yet-implemented classes (`implemented: false`) get no `function` text.
- Surface the `function` text in the assistant's node reading paths: the
  `getCatalog` digest (and the pre-warmed NODE CATALOG anchor) carries the
  function text next to the localized info, size-bounded so the catalog still
  fits one tool result.
- Update the agent prompts (en/de locale JSON) so the assistant is instructed to
  build plans and configuration arguments from the node's `function` text
  instead of guessing semantics.
- Align the curated recipes (en/de) with the new `function` texts: any step or
  note that paraphrases node semantics is reworded from the same ground truth
  (en/de step parity per `tests/agentRecipes.test.ts` is preserved).
- Documentation: `docs/agent-assistant.md` capability table updated to reference
  the function texts; the review document lists all inexpressive classes.

Out of scope: changing node behaviour, the German `info` tooltip texts, the
NodeSel/user-facing popover UI, new nodes, and the `getCatalog` tool contract
shrink (the digest only gains a bounded field).

## Capabilities

### New Capabilities

(none)

### Modified Capabilities

- `agent-assistant`: the "node catalog texts" requirement is extended — the
  catalog digest SHALL carry a machine-oriented `function` description (English,
  implementation-faithful operational style) for every implemented node class,
  the prompts SHALL direct the model to this text as the semantic source, and
  the curated recipes SHALL stay consistent with it.

## Impact

- `src/assets/nodes/nodeTypes.json` — new `function` field per implemented class.
- `src/components/WorkFlow.vue` — `getCatalog()` digest includes the bounded
  function text; `src/services/designOps.ts` — bound/format helper.
- `src/services/agent.ts` — catalog anchor line assembly (function text included
  in the bounded anchor budget).
- `src/assets/agent/prompts.en.json`, `prompts.de.json` — system/stage/getCatalog
  wording referencing the function field.
- `src/assets/agent/recipes.en.json`, `recipes.de.json` — semantic wording aligned
  to the function texts (step-parity tests must stay green).
- Tests: `tests/agentRecipes.test.ts` (parity), digest/anchor unit tests.
- Docs: new `docs/node-function-review.md`, update `docs/agent-assistant.md`.
