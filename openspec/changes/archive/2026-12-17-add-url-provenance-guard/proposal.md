# Proposal: add URL provenance guard

## Why

The chat assistant's tool loop sometimes fabricates resource URLs — it
invents plausible CKAN addresses (e.g. `opendata.karlsruhe.de/datasets/…`,
`transparenz.karlsruhe.de/dataset/<uuid>/…` with made-up UUIDs) instead of
copying URLs byte-for-byte from `search_datasets`/`get_dataset`/`peek_dataset`
results or from the user's message. The prompts call this out, but prompt
text alone does not stop small models: the fabricated values then surface in
`loadcsv`/`loadjson`/`loadgeo`/`loadexcel` nodes that fail with a bare
"fetch failed", and the learner sees a broken pipeline without understanding
why. A deterministic, client-side provenance check on the agent's write path
closes the hole without changing how a user works.

Pasting a URL into the chat (or configuring a loader manually) and asking
for it to be loaded MUST remain possible — user-provided URLs are exempt
from the guard by design.

## What Changes

- New client-side URL provenance registry: during an agent session every
  resource URL surfaced by the read tools (`search_datasets`,
  `get_dataset`, `find_related_datasets`, `peek_dataset`), by the curated
  dataset catalogue (`assets/datasets.template.json`) and by the user's own
  chat messages is recorded with its origin.
- New hard gate in the agent tool seam: when the agent
  `configureNode`s a loader's `url` option with an absolute http(s) URL that
  is NOT in the provenance registry, the write is refused with an honest
  validation error naming the allowed sources (search results, the user's
  link) and suggesting `peek_dataset` verification instead. No node option
  is changed on refusal, following the established "invalid action rejected"
  pattern.
- User-pasted URLs stay first-class: the agent loop extracts http(s) URLs
  from user messages into the registry (origin `user`) for the rest of the
  session, so "load this: <url>" keeps working unchanged. Manual popover
  configuration, the manual download-then-upload bridge and design re-import
  are untouched — the guard lives only in the agent tool seam.
- Prompt additions (locale JSON de/en only, per the no-prompt-in-code
  contract): `configureNode` tool note about the provenance rule and
  build-stage guidance ("never construct or guess a URL; if the search finds
  nothing, say so and ask the user to paste the link").

## Capabilities

### New Capabilities

(none)

### Modified Capabilities

- `agent-assistant`: new requirement "Agent URL provenance gate" (registry +
  refusal of unknown agent-provided loader URLs + user-URL exemption +
  prompt additions), scenarios for refusal, user pasted URL, relative/local
  URLs (still allowed), and seed URLs (catalogue) passing.

## Impact

- `src/services/agentTools.ts` — read tools note returned URLs;
  `configureNode` gains the provenance check; new small module
  `src/services/urlProvenance.ts` for registry/normalisation/extraction.
- `src/services/agent.ts` — user-message URL extraction hook (both the
  native tool-loop and the strict-JSON fallback path).
- `src/assets/agent/prompts.{de,en}.json` — new prompt keys;
  `tests/agentPrompts.test.ts` contract stays intact.
- Tests: new `tests/urlProvenance.test.ts`, additions to
  `tests/agentTools.test.ts`. No new third-party dependency; no API/schema
  change; no server-side change.

## Out of scope

- Network reachability checks (HEAD/probe) as part of the gate —
  `peek_dataset` remains the explicit verification tool; the gate is pure
  provenance and works offline.
- Gating manual (user) configuration, the manual download-then-upload
  bridge, design (JSON) re-import, or exported designs that carry URLs.
- Gating the `realtime` node's `endpoint` option (deployment-fixed value,
  not a portal resource) or any non-`url` option id.
- Relative/local URLs (e.g. `/data/foo.csv` served from the app origin) —
  these pass unchanged; only absolute http(s) values are checked.
- The external coding-agent environment (opencode CLI/workspace rules) —
  that guard is a separate concern outside this app.
- Server-side enforcement (the registry is client-side session state; there
  is nothing to enforce on `/php` endpoints).
