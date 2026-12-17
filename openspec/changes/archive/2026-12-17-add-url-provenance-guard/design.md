# Design

## Context

The agent tool loop is client-side (`src/services/agent.ts`); tools live in
`src/services/agentTools.ts` and apply writes through the validated design
seam (`src/services/designOps.ts`). Loader classes (LoadCsv/LoadJson/
LoadGeo/LoadExcel) each declare an option with id `url`; agents set it via
`configureNode {id, currents:{url: …}}`. Read tools that surface resource
URLs: `search_datasets`, `get_dataset`, `find_related_datasets`,
`peek_dataset` (echoes the peeked url). The curated catalogue template
(`src/assets/datasets.template.json`) carries portal base urls and
recommended resource links. User chat text enters the history via
`send()` / `sendJsonFallback()` as `role:"user"` entries. Prompts come from
locale JSON only (`src/assets/agent/prompts.{de,en}.json`, `tools` and
`stages` sections) — see proposal.md Why for the failure being addressed.

## Goals / Non-Goals

**Goals:**
- A deterministic hard stop for agent-fabricated loader URLs, without any
  network call, working identically offline and behind the proxy.
- Full preservation of the user path: pasted links in chat, manual popover
  configuration, the manual download-then-upload bridge and design re-import
  behave exactly as today.
- Self-correction affordance for the model: the refusal message names the
  sources it may copy URLs from, like every other honest validation error.

**Non-Goals:**
- No reachability probing inside the gate (peek_dataset stays the
  verification tool); no server-side enforcement; no gating of
  `realtime.endpoint` or non-`url` options; no fuzzy "did you mean"
  acceptance of near-miss URLs.

## Decisions

1. **Gate in the tool seam, not in the node classes.** The provenance check
   runs in the `configureNode` tool execute before delegating to
   `ops().configureNode(...)`. Rationale: node classes are shared by the
   manual UI and the agent; guarding there would couple app business logic
   to agent session state. The tool layer is already the agent-only seam
   (write gating, salvo caps, option-id validation feedback) and is the one
   place that knows the actor is a model. *Alternative considered:* check in
   `designOps.configureNode` — rejected, it would also block manual edits
   and needs actor plumbing through every caller.

2. **Standalone registry module `src/services/urlProvenance.ts`.** Minimal
   API: `noteUrl(url, source)`, `isKnownUrl(url)`, `extractUrls(text)`,
   `resetProvenance()`. Source kinds: `search` (all read-tool URLs),
   `catalogue` (recommended resource links), `user` (extracted from user
   messages), `design` (loader urls read from current node state at check
   time). Rationale: agent.ts records user URLs without importing the tool
   registry (no new import cycle); the module is unit-testable in isolation.
   *Alternative:* keep everything inside agentTools.ts — rejected, the
   teleport of user-message URLs would drag the tools into agent.ts tests.

3. **Strict normalised exact match — no prefix/substring logic.**
   Normalisation: trim, strip surrounding quotes/brackets and trailing
   punctuation, lowercase scheme+host, drop the fragment. Query strings are
   kept verbatim and compared exactly. This is deliberate: a known *portal
   base* url (`https://transparenz.karlsruhe.de`) must never vouch for an
   invented dataset path under it — the observed live failure was exactly
   such a path on a real host. *Alternative:* accept host-or-UUID matches —
   rejected, that reopens the hole.

4. **Registry shape and bounds.** A `Map<string, UrlSource>` keyed by the
   normalised URL (dedupe, last source wins). Capacity 512 for `search`
   entries with FIFO eviction; `user`, `catalogue` entries are never evicted
   (they are few and user intent is sticky); `design` urls are collected
   fresh from `getState()` at each check, not stored. A new session (or
   journal `clearFlow`) calls `resetProvenance()`.

5. **User URL extraction.** On every user turn (`send()` and
   `sendJsonFallback()`), URLs are harvested from the message text with a
   simple http(s) regex and noted as source `user`. This covers both the
   native tool loop and text-only backends. No extraction from assistant or
   tool *messages* — the model cannot whitewash its own fabrications by
   echoing them.

6. **Refusal shape.** `configureNode` throws an agent-visible error:
   names the rule ("url not from a verified source"), names the allowed
   sources (search/inspection results, the user's link, verified via
   peek_dataset), states that the url is unchanged, and does NOT count as
   tool-call protocol advice beyond the honest-error pattern (it flows
   through the existing tool-result path; the consecutive-error stop still
   bounds a stubborn loop). Gated values: option id `url` whose string value
   matches `/^https?:\/\//i` after normalisation.

7. **Prompt contract (locale files only).** `prompts.en.json` gains the
   base keys; `prompts.de.json` overrides; merge via the existing loader —
   no code-embedded prompt text, keeping `tests/agentPrompts.test.ts`
   green. Tool note lives in the `tools` section under `configureNode`,
   stage guidance appended to the build/guidance stage text.

8. **No reachability probing in the gate.** A HEAD/OPTIONS pre-check would
   add latency, CORS/proxy variance and offline breakage to a check whose
   only job is provenance. `peek_dataset` already answers "does it load and
   what is in it". *Alternative:* probe-on-refuse (offer verification after
   a refusal) — unnecessary: the model can call peek itself.

## Risks / Trade-offs

- [Legitimately new URL not in the registry (e.g. user read it aloud, or a
  transformed CKAN path)] → the refusal message tells the model to ask the
  user or re-search; user-paste re-notes the URL, so the workaround is one
  question away. Documented as intended strictness.
- [Small models hit the consecutive-error stop after repeated refusals] →
  acceptable and honest (the run reports what it achieved); the refusal
  text itself teaches the two exits (re-search / ask user).
- [Normalisation drift, e.g. CKAN serving a slightly different download
  slug than the search result] → peek_dataset-first guidance plus strict
  equality make drift visible early instead of failing later in loadcsv
  with "fetch failed"; no mitigation needed beyond prompts.
- [Registry memory] bounded (512 + sticky sources), keyed by short strings;
  negligible.
- [Guard becomes a no-op if a future node class moves the url option] →
  gate keys on option id `url` shared by all four loaders today; scenario
  tests pin the four class names, so a change surfaces in CI.

## Migration Plan

Order (single PR is fine, steps kept separable):

1. `src/services/urlProvenance.ts` + `tests/urlProvenance.test.ts` — pure
   addition, dormant.
2. Wire note-points: read tools + catalogue seed in `agentTools.ts`,
   user-message extraction in `agent.ts` — still dormant (no consumer).
3. Enable the `configureNode` check + locale prompt keys (en base, de
   override).
4. Full verification: `npx vitest run tests/urlProvenance.test.ts
   tests/agentTools.test.ts tests/agentPrompts.test.ts`, then
   `npm test && npm run typecheck`.

Rollback: delete the check call in `configureNode` and the locale keys —
nothing is persisted (session-only registry), no schema or API change, no
data migration.

Third-party dependencies: none added, none removed (rule).

## Open Questions

None.
