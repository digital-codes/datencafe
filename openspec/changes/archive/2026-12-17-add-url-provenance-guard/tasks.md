# Tasks

## 1. Provenance registry module (datencafe: `src/services/`, `tests/`)

- [x] 1.1 Create `src/services/urlProvenance.ts` in datencafe with `noteUrl(url, source)` / `isKnownUrl(url)` / `extractUrls(text)` / `resetProvenance()`, strict normalised exact match (trim, strip quotes/brackets + trailing punctuation, lowercase scheme+host, drop fragment, FIFO cap 512 for `search` entries, sticky `user`/`catalogue`); verify by creating `tests/urlProvenance.test.ts` covering normalisation, match/miss, eviction cap and that a portal base URL does NOT vouch for an invented path under it (`npx vitest run tests/urlProvenance.test.ts`)

## 2. URL note-points (datencafe: `src/services/agentTools.ts`, `src/services/agent.ts`)

- [x] 2.1 In `src/services/agentTools.ts` note every resource URL from `search_datasets`, `get_dataset`, `find_related_datasets` (`source:"search"`) and the echoed url in `peek_dataset`; seed catalogue resource links from `src/assets/datasets.template.json` via `loadDatasetTemplate()` (`source:"catalogue"`); verify with a new `tests/agentTools.test.ts` case asserting `isKnownUrl` is true after a stubbed read-tool result (`npx vitest run tests/agentTools.test.ts`)
- [x] 2.2 In `src/services/agent.ts` note http(s) URLs extracted from user turns in BOTH `send()` and `sendJsonFallback()` (`source:"user"`), assistant/tool messages never sourced; verify via `tests/urlProvenance.test.ts` additions for `extractUrls` plus a compile/typecheck pass (`npx vitest run tests/urlProvenance.test.ts`)

## 3. Gate in the tool seam (datencafe: `src/services/agentTools.ts`, `tests/agentTools.test.ts`)

- [x] 3.1 Extend the `configureNode` execute in datencafe `src/services/agentTools.ts`: for option id `url` matching `/^https?:\/\//i` and NOT known (registry ∪ loader `url` values from `ops().getState()`), throw the honest refusal naming allowed sources and stating the url is unchanged, then delegate unmodified otherwise; verify with `tests/agentTools.test.ts` cases — fabricated URL refused (state unchanged), search-result URL passes, user-pasted URL passes, catalogue URL passes, relative `/data/...` passes, design-state URL passes (`npx vitest run tests/agentTools.test.ts`)

## 4. Prompts and docs (datencafe: `src/assets/agent/prompts.{en,de}.json`, `docs/agent-assistant.md`)

- [x] 4.1 Add the provenance note to the `configureNode` entry in the `tools` section of datencafe `src/assets/agent/prompts.en.json` (base text) and `prompts.de.json` (German override) plus build-stage guidance "never construct/guess a URL… ask the user to paste the link"; verify the locale contract still holds (`npx vitest run tests/agentPrompts.test.ts`)
- [x] 4.2 Update datencafe `docs/agent-assistant.md` (chat tool loop section): one paragraph on the URL provenance gate, its sources and the user-paste exemption; verify the described behavior matches the shipped tool seam (manual read-through against task 3.1)

## 5. Integration verification (datencafe: repo root)

- [x] 5.1 Run the datencafe full suite and typecheck and make both green: `npm test && npm run typecheck`

## Workflow follow-up

- After implementation: update README/docs mention if they describe agent tools (grep before archive), run the documentation consistency crosscheck (stale statements about loadcsv/URL validation), then archive the change.
