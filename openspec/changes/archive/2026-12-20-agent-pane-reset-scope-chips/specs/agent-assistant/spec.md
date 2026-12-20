# agent-assistant Delta

## MODIFIED Requirements

### Requirement: Filter chips in the agent pane

The agent pane SHALL render one compact scope-chip row above the
assistant input: one kategorie chip per search scope (Portal (aus
Datenbank) = indexed corpus and default, GovData (live) = live CKAN,
Genesis = destatis live), a structured-data chip, the reset chip, and
the kept DB location/group facet rows. Chip state SHALL live in the
dedicated reactive store (no import cycle into the agent loop) with
scope + structured fields under the deterministic injection contract of
the scenarios, SHALL state the active scope/structured filter in the
chat context anchor (one bounded line), and SHALL stay plain CSS chips
consistent with the trace-chip style (no new dependency) with de/en
locale labels.

#### Scenario: Chip constrains the next search

- **WHEN** the user activates the "Genesis" chip and asks a table query
  without naming a portal
- **THEN** the resulting search_datasets call carries
  `portal: "genesis"` (client-injected) even though the model omitted
  it, while "GovData (live)" maps to the established live scope and
  "Portal (aus Datenbank)" runs the plain DB search

#### Scenario: Explicit argument wins over chips

- **WHEN** the "GovData (live)" chip is active but the model explicitly
  passes portal "ka-tp" (user asked for Karlsruhe's portal in prose)
- **THEN** the ka-tp scope is used (explicit argument beats chips) and
  the agent is expected to say so — the chip stays visually active until
  the user changes it

#### Scenario: Chip values come from the corpus

- **WHEN** the pane opens on a deployment whose corpus maps the
  documented locations/groups
- **THEN** exactly those (capped) values appear as the kept
  location/group chips with their counts, fetched once per session
  after login from the facets endpoint

#### Scenario: Compact chip row replaces the large facet area

- **WHEN** the chip row renders
- **THEN** at most the scope chips, the structured chip, the reset chip
  plus the kept location/group rows appear — the former GovData live
  toggle, the live format chips, the live organization chips and the DB
  portal-value facet row are gone

#### Scenario: Structured chip narrows per scope

- **WHEN** the structured chip is active and a search runs
- **THEN** the scope determines the filtering: GovData narrows by the
  loader-backed formats, Portal (aus Datenbank) narrows DB results to
  loader-backed mimetypes, Genesis results are tables and pass
  regardless (dataset-search: structured-data scope chip)

#### Scenario: Anonymous/offline state

- **WHEN** no user is logged in or the search backend is unreachable
- **THEN** the chip row shows a disabled/hint state (no chips, no error
  spam), and chat downgrade paths behave as specified previously

## ADDED Requirements

### Requirement: Pane session follows the design lifecycle

The agent pane conversation SHALL belong to the current flow design:
clearing the flow with the wastebin tool and loading a flow from JSON
SHALL reset the agent store (abort an in-flight run first with the
manual stop semantics, clear messages/plan/trace state) and the
search-filter store to defaults. Agent-driven writes and the pane undo
SHALL NOT reset the conversation; only real design replacements do. The
pane greets afresh after a reset.

#### Scenario: Wastebin clear resets the pane

- **WHEN** the user clears the flow via the toolbar wastebin tool and
  then asks the assistant something
- **THEN** the conversation, plan cards, undo chips and trace rows are
  empty, an in-flight run was aborted before the reset, and the search
  filters start from their defaults

#### Scenario: Design import resets the pane

- **WHEN** a flow is loaded from JSON (file upload, story start, or the
  failed-import fallback)
- **THEN** the pane conversation was reset the same way before the new
  design renders

#### Scenario: Agent edits do not reset the conversation

- **WHEN** the assistant completes a build or the user steps back via
  the pane undo chip
- **THEN** the conversation history stays intact (prompting continues
  over the evolving design)
