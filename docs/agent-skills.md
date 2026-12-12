# Agentic skills (recipes layer)

Skills for the datencafe agent assistant — version 0.1 as of 2026-12-12.
Owner-facing; it documents what exists today and the planned path to real
skills. See [agent-assistant.md](agent-assistant.md) for the assistant's
proxy/tier/tool-loop setup.

## Status: recipes, not (yet) real skills

The plan noted in the phase-08 handover (`docs/phase-08-handover.md`,
item 7): the agent gets a **knowledge layer on top of the tool loop**,
not a migration away from it. Three stages are anticipated:

1. **Curated recipes (shipped 2026-12-12)** — committed locale JSON with
   ordered procedures; the model pulls one via read tools when a task
   matches. Works with small models: an explicit tool sequence shrinks
   the decision space (no invented option ids, no port guessing).
2. **Recipe library per deployment** — same format, more entries added
   from verified live sessions (the [DEBUG] log is the feedstock).
   No code changes needed, only JSON.
3. **Real skills / MCP servers (open)** — the tool manifests are already
   MCP-shaped (`{name, description, inputSchema}`), so a later lift of
   whole capability bundles to MCP servers stays mechanical. When to
   scale up is an owner decision once ~3–5 recipes have proven live.

## Recipe file format

Files: `src/assets/agent/recipes.{en,de}.json`. English is the base,
German is layered on top — same deep-merge loader policy as the prompts
(`agentPrompts()` in `src/services/agentPrompts.ts`), so a partial de-file
can never break the pane. Prompt-like text lives ONLY in these files
(spec rule: nothing verbatim in code).

```json
{
  "recipes": [
    {
      "id": "filter-by-data-class",
      "title": "…",
      "summary": "one line, what it achieves",
      "goal": "what the user sees when it is applied",
      "steps": [
        "ordered imperative steps naming the exact node classnames",
        "…"
      ],
      "notes": "variations, limits, multi-value hints"
    }
  ]
}
```

Rules the steps must follow (they are what makes recipes work):

- **Never invent node, option or column names.** Every step grounds in
  `getCatalog`/`getState`/`getPreview` output — the recipe says WHERE to
  read the valid ids from, not the ids themselves (those are per dataset).
- One tool call per step, matching the build-stage loop (one call per
  step, report after each).
- Values that depend on data (filter lists, axis options) are marked as
  "from the getState list" — e.g. SelectRows' filter value list is the
  output of the selvalues node, and out-of-list values are refused.

## The two recipe tools

Read-only, MCP-shaped, added in `agentTools.ts`:

- `list_recipes` → bounded list `{id, title, summary}` — call when the
  task plausibly matches a standard flow.
- `get_recipe {id}` → full recipe (`goal`, ordered `steps`, `notes`);
  unknown ids are refused with the valid ids (self-correction contract,
  like the other validation errors).

Their one-liner descriptions come from `prompts.tools` in the locale
files; the build-stage script mentions them, so a model discovers the
layer without any always-on prompt weight.

## Adding a recipe

1. Edit `recipes.en.json` (and the matching de-entries) — no code, no
   rebuild of the registry; the loader merges at runtime.
2. Verify live with a tool-capable model; pin a regression check in
   `tests/agentRecipes.test.ts` (the first recipe is pinned there:
   bounded list shape, ordered steps, self-correcting unknown ids,
   german override).
3. Only add recipes that survived a live run — a wrong recipe repeated
   at scale is worse than no recipe.

## The selvalues node (first recipe's helper)

`selvalues` — "Gruppenwerte auswählen" / "Select group values"
(`src/classes/SelValues.ts`, `nodeTypes.json`, factory case):

- one input port A; option `columns` (select, ids from the input schema
  in `getState` after connect);
- output: the **distinct values** of the selected column as a one-column
  dataframe — the data-class list in the recipe above;
- pairs with SelectRows: its output goes to SelectRows **port B**, so
  `configureNode selrows {mode, columns, filter}` filters by one class
  value (e.g. `Stadtteil = Innenstadt-Ost`) and the chart axis
  (e.g. `Jahr`) shows the rows ordered by year;
- SelectRows also accepts single-input use since 2026-12-12 (port B
  optional: distinct values of the selected column of port A are the
  fallback list) — the recipe still recommends the explicit selvalues
  path, it keeps the data-class source visible on the canvas.

## See also

- [agent-assistant.md](agent-assistant.md) — chat loop, stages, tools,
  proxy/tiers, prompts JSON contract
- [phase-08-handover.md](phase-08-handover.md) — where the plan for this
  layer came from (item 7) and what is verified so far
