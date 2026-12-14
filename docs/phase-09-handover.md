# Hand-over (phase 09) — next session

Written 2026-12-13 after the extended phase-08 completion round. The
phase-08 hand-over (docs/phase-08-handover.md) carries the detailed
incident log in items 1–25; this doc is the condensed entry point for the
NEXT session. All work is committed on the datencafe fork (main tip ce8b612
), mirrors unchanged since the last push —
push state re-check before further GitHub work.

## Scope of what happened since the phase-08 hand-over

Two OpenSpec changes were proposed, applied, verified and archived:
- `agent-revert-chat` (agent-assistant "Operation history and revert"
  updated in openspec/specs/agent-assistant/spec.md — revertDesign chip
  contract);
- `git-package-sources` (new `package-sources` capability in the main
  specs: companions from GitHub tags, reproducible pins, build-from-source
  install, composer-managed php vendor).

Beyond that, five hardening rounds landed as direct commits (owner-driven
live tests, each incident now a pinned replay test). Full mechanism index
lives in docs/phase-08-handover.md items 9–25; the short list:

- **Config resolution**: basedir-first rule (basedir.txt wins for
  access.ini, users.csv, .pem, config.ini — local runs incl. ::1);
  config.php REMOVED; allow-list in access.ini [PROXY]; endpoints fail
  safe with `no config path` 500s. JTI is a public tag, not a secret.
- **Login/logout**: forced localhost demo login removed (users.csv in all
  cases, role from the row); logout in the TitleBar2 user menu; UserStore
  drops state + localStorage session.
- **Agent loop hardening**: configureNode width contract fixed (agent +
  journal executor), self-correcting configure errors; wire state anchor
  AND catalog pre-warm (system content) against id drift and inventory
  dumps; one-action-per-turn salvo cap (3); deterministic-read repeat
  guard; consecutive tool-error stop (3); user STOP button with
  AbortController; backendBusy pause for HTTP-200 failure wrappers AND
  relay-level 5xx busy/timeout (relay does one bounded retry); budget
  chat message dropped (budgetTruncated footer marker only; maxSteps 48,
  raised from 24 on 2026-12-14 — multi-node recipes no longer stall on
  "continue" prompts).
- **Approval model**: NO message is an approval — plan-card chip only;
  plan stage demands the strict-JSON card; markdown fences are stripped
  (```json) in both envelope paths; chip gated to actual pending cards;
  2-write policy (one direct op per unapproved run, second refused).
- **Node knowledge + uniqueness**: getCatalog carries localized
  label/info/inputs (configurability matrix in docs/agent-assistant.md);
  hard node/edge name uniqueness (uniqueIdWithin; reAddNode refuses over
  living ids; edge label suffixes). selvalues node (Gruppenwerte auswählen)
  added; SelectRows port B optional.
- **Recipes/skills layer** (docs/agent-skills.md): 6 curated recipes
  (filter-by-data-class, random-demo-with-trend, dataset-stats-table,
  geojson-wrapped-in-json, show-geo-map, drop-or-rename-columns) behind
  list_recipes/get_recipe; datainfo triggers its recipe automatically
  (ADD_NODE_HINTS in agent.ts — the model never needed to call the tools).
- **removeEdge tool** (registry = 14 write/read tools incl. revertDesign).
- **Web bundle**: `npm run bundle` (build + fresh zip, php vendor
  EXCLUDED — composer install is the documented smoke precondition).

## Testing state (honest records; protocol = phase-08 items 24/25)

- Offline suite (excl. realProvider): 26 files / 198 tests green; full
  suite logs retained via tee (/tmp/opencode/vitest-last.log).
- Session replay tests: tests/agentSession.test.ts (full realistic
  conversation incl. target-design replay with a stateful fake workspace;
  salvo cap modeled as multi-round builds).
- Real-API records: local Ollama nemotron = intermittent (one HTTP-500
  wrapper failure mid-run, green on rerun); **deepinfra Nemotron 3.5
  Lightning = 3/3 green in 8.2 s** (toolSupport "text" — extraction
  layers carry it). realProvider harness: AGENT_API_BASE hosted roots +
  AGENT_API_KEY bearer (env only, no literals).
- Credentials: deepinfra key ONLY in the git-ignored
  public/php/config.ini runtime copy and the test env. Auditor: grep
  tracked files = zero hits.
- ONE unidentified offline-suite failure preceded commit 813c4d9 (record
  corrected in item 25; does not reproduce — 3× 198/198 since). If seen
  again: capture the file name from the retained log BEFORE committing.

## Open items for the next session (priority order)

1. **Agent tuning change** (owner-declared next change): small-model
   behavior around plan cards, staged flow and choice cards — everything
   else is grounded now. Candidate: extend the session-replay tests with
   the real local+hosted models (realProvider + agentSession combined).
2. **split-06 ml-lab** design/tasks still pending (no tasks).
3. **split-01 shell-and-mobile** 15/16 residue + archive review.
4. **Cross-port deployments** (app :80 ↔ php :9000): configurable client
   proxy base — small unspecced follow-up.
5. Full ka-tp vector index rebuild (tools/agentIndex.py, ~30–60 min on
   CPU) + semantic search_datasets end-to-end in the pane.
6. Unidentified suite flake (see Testing state) — identify from the
   retained log when it recurs.
7. Umbrella datencafe-modernization bookkeeping (73 open tasks) — reconcile
   with the actually-shipped hardening items.

## Practical notes

- Suite runs: `npx vitest run --exclude tests/realProvider.test.ts`
  (+ `2>&1 | tee /tmp/opencode/vitest-last.log`), real-API:
  `npx vitest run tests/realProvider.test.ts` with env AGENT_API_BASE /
  AGENT_TEST_MODEL / AGENT_API_KEY / AGENT_API_TEST_FORCE.
- Web bundle: `npm run bundle` (never zip by hand — the php vendor
  exclusion + fresh archive are in the script).
- Dev mode quirks seen this round: long-lived vite sessions kept stale SFC
  instances after structural edits — restart the dev server; App makes a
  hard-reload necessary only on cached index.html (dist/.htaccess now
  sets no-cache for it).
- OpenSpec: active = split-06 (no tasks), split-01 (15/16), umbrella.
  Archive procedure: validate → `openspec archive <name> --yes` (merges
  the spec deltas; specs validate 7/7 after the last archive).
