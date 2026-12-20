# Proposal

## Why

Two agent-pane debts collected during the story-tpKa1 and search rounds.
(1) The agent pane conversation outlives its design: clearing the flow via
the wastebin tool or loading a flow from JSON (design import, story start)
replaces every node and config, but the conversation, plan cards, undo
chips and trace row keep describing a deleted graph — a follow-up prompt
confuses the model and the learner. (2) The chip area below the message
list has grown into four stacked rows (live toggle, live format chips,
live org chips, DB portal facet with value list); the user asked for a
compact scope row instead.

## What Changes

- Pane session reset: `clearFlow` (wastebin tool, invalid-node fallback,
  story restart) and the JSON design import (`initFlow`) reset the agent
  store (abort an in-flight run first, clear messages/plan/trace state,
  restart the greeting) plus the search-filter state, so a cleared or
  reloaded design starts a clean conversation. Agent-driven writes and
  REVERT/undo do NOT reset the conversation (only real design
  replacements do).
- **BREAKING (UI)** The agent search chip area is reorganized: one kategorie
  chip per search scope — "Portal (aus Datenbank)" [the indexed corpus],
  "GovData (live)" [live CKAN] and "Genesis" [destatis live] — replacing
  the GovData live toggle plus the DB portal facet rows, and one
  structured-data chip selecting "nur strukturierte Daten" (csv, geojson,
  json, xlsx — exactly the loader-backed tabular/geodata kinds, one
  source-of-truth constant the future WFS loader joins) versus "alle"
  (everything incl. pdf/other). The live format chips and govdata org
  chips rows disappear; the DB location/group facet rows stay.
- Scope mapping (no tool-argument breakage): the new pane state maps onto
  the existing search_dimensions — "Portal (Datenbank)" = DB search
  without portal/live, "GovData" = the current live scope, "Genesis" =
  the established `portal: genesis` dispatch; the structured chip rides
  the established chip-merge contract for search_datasets.
- Structured filtering semantics per scope: GovData narrows server-side
  (the verified res_format EU-authority fq OR-union); the DB narrows by
  the result `mimetype` against the same kind set; GENESIS answers are
  tables (always structured — the chip cannot narrow them and stays
  usable with no filtering effect).

## Capabilities

### New Capabilities

- (none)

### Modified Capabilities

- `agent-assistant`: pane session lifecycle — the conversation belongs to
  the current design; design replacement resets it.
- `dataset-search`: the facet/live chip area contracts change (kategorie
  scope chips + structured-data chip replace portal facet/live
  format+org chips; live facet-count rows are no longer rendered).

## Out of Scope

- Any loader or new node types (WFS loader remains future work; the
  structured constant is designed to be extended by it single-source).
- Server-side DB mimetype filtering (agentSearch.php stays unchanged;
  the DB narrows client-side on result mimetype) and govdata facet-count
  persistence.
- The agent pane layout beyond the chip rows (message list, trace rows,
  input, model badge untouched).
- Genesis search behaviour itself (codes, bound note, provenance).

## Impact

- UI: the agent pane loses two chip rows and gains one compact scope row
  (four chips max); no route/store shape changes beyond replacing the
  `live` boolean with a scope field in `searchFilters`.
- Tests: facet-contract/livesearch tests around chip payloads get
  updated; new tests pin the reset contract (clear + import) and the
  structured scope mapping.
