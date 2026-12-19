# Design

## Context

Node semantics reach the assistant only through the localized `en`/`de` `info`
tooltips in `src/assets/nodes/nodeTypes.json` (44 entries, 30 implemented).
`WorkFlow.vue getCatalog()` builds the digest (label + bounded info + input
ports from a hard-coded `INPUT_PORTS` map); `agent.ts catalogAnchor()` renders
the first 24 entries via `catalogLine()` into the pre-warmed NODE CATALOG
anchor; tool results are capped at `config.maxChars` = 30000 characters. The
ground truth is the code in `src/classes/*.ts` (eval logic, `prepareOptions`,
publish timing) plus the per-class popover components — the agent never sees
either. Full spec motivation: see proposal.md.

## Goals / Non-Goals

**Goals:**
- One implementation-faithful, machine-oriented English description per
  implemented node class, maintained in nodeTypes.json (single source the
  agent already reads).
- Description style is operational (pandas/SQL-like notation, option ids with
  defaults and limits), not marketing/tooltip prose.
- An honest escape hatch: classes whose behaviour resists that style are
  flagged in a review document instead of being force-fitted.
- Recipes and prompts stop contradicting the implementations.

**Non-Goals:**
- No behaviour change to any node; no UI change to popovers/NodeSel; German
  `info` texts stay untouched (the `function` field is English-only).
- No new nodes and no changes to `implemented: false` entries beyond leaving
  them without `function`.
- No schema/format change to design import/export (extra JSON field is
  additive and ignored by old code paths).

## Decisions

1. **`function` as a top-level per-entry field** (sibling of `en`/`de`, not
   nested inside them): it is machine-oriented single-language text, so it
   does not belong in the locale blocks. Consumers: `getCatalog` digest,
   catalog anchor, future tooling. Alternative (nested in `en`) rejected — it
   would read as user-facing translatable text.
2. **Anti-hallucination protocol for writing the texts** — each `function`
   text is drafted from, and cross-checked against, three sources:
   (a) the class implementation (`eval`, `prepareOptions`, publish path),
   (b) the class's popover component (actual option ids/choices/defaults),
   (c) existing tests/docs claims about the class. Any behaviour claim that
   cannot be located in (a)–(c) is dropped. This is a per-class checklist in
   tasks.md, not a one-shot paraphrase of the current `info` texts.
3. **Style vocabulary extends pandas/SQL notation with NumPy** — pure
   processing nodes use SQL/pandas forms (`SELECT * FROM A WHERE …`, `GROUP
   BY`, row-i alignment); numeric/fit/ML nodes use NumPy-style forms
   (`np.polyfit(x, y, 1)` least-squares fit, `np.bincount`-style histograms,
   k-means as iterated centroid assignment). Renderers, generators and
   streaming sources (tableplot, charts, wordcloud, pointmap, randomgen,
   realtime, loaders) get a faithful operational text using a documented
   *plot/render/stream* vocabulary ("renders A as a word cloud of columns
   word+count; no options; no output port"). Classes where even this distorts
   the truth (expected candidate: `realtime` growth semantics, `pointmap`
   popup binding) are additionally listed in `docs/node-function-review.md`
   with reason and status — owner reviews the wording; nothing ships with
   invented semantics.
4. **Digest transport with a per-node bound** — `getCatalog()` exposes
   `function` per class, normalized and truncated with a dedicated bound
   (reuse/extend `boundCatalogInfo`, e.g. ~280 chars, whitespace-collapsed);
   `catalogLine()` appends the function text after the info. The anchor keeps
   its 24-entry slice; with ~30 entries × ~500 chars the worst case stays
   around 15k characters — far below the 30000-char tool-result cap, so no
   repeat-read risk (the bound exists because a truncated catalog historically
   caused identical getCatalog re-calls). If measured longer, the entry slice,
   not the bound, is reduced first.
5. **Prompt updates stay surgical** — one clause in the system prompt, the
   `getCatalog` tool description and (en+de) stage texts where semantics
   matter (`build`: derive configuration from the function text). No new
   prompt block; the catalog anchor line already rides every request.
6. **Recipes: reword, never restructure** — only steps/notes that paraphrase
   node semantics are aligned with the function texts; step counts stay equal
   in en/de (`tests/agentRecipes.test.ts` gate). Recipe-specific behaviour
   facts (e.g. xlsxreader strip semantics) are preserved verbatim where they
   are correct.
7. **Schema test over convention** — a unit test enforces: every implemented
   entry has a non-empty `function`; every non-implemented entry has none;
   English only (ASCII-check is too strict for e.g. `EPSG:25832`, so the test
   asserts the field exists and is non-trivial, not a character set).

## Risks / Trade-offs

- [Digest grows → model context pressure] → per-node bound + keep anchor slice
  at 24 entries; measure `getCatalog` result size in a unit test.
- [Function texts drift from implementations] → the review document records the
  source file per class; future node changes must touch both (same discipline
  as the existing info texts).
- [Model confusion between `info` (UI tone) and `function` (operational)] →
  prompts state explicitly which field to use for what; the two texts
  intentionally keep different registers.
- [Recipes rewritten too eagerly introduce new errors] → only semantic claims
  are touched, diff-reviewed per recipe, parity test enforces structure.

## Migration Plan

Pure additive JSON + small TS/prompt/recipe edits; shipped with the normal
static build. Rollback = revert the change (no data migration: stored designs
never persist nodeTypes).

## Open Questions

(none — wording details for the inexpressible classes are the review
document's subject and are settled with the owner during review.)
