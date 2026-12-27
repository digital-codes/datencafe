# Spec Delta

## MODIFIED Requirements

### Requirement: Filter chips in the agent pane

The agent pane SHALL render one compact scope-chip row above the
assistant input: one kategorie chip per search scope (Portal (aus
Datenbank) = default, GovData (live), Genesis), the reset chip, and
the kept location/group facet rows — no structured chip (searching is
structured-only unconditionally). Chip state lives in the dedicated
reactive store (scope only), rides the deterministic injection
contract, anchors the active scope in the chat context line and stays
plain CSS with de/en labels.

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
- **THEN** at most the scope chips, the reset chip plus the kept
  location/group rows appear — the structured chip, the former GovData
  live toggle, the live format chips, the live organization chips and
  the DB portal-value facet row are gone

#### Scenario: Structured chip narrows per scope
- **WHEN** a search runs with any scope (the structured chip no longer
  exists — the narrowing is unconditional per dataset-search:
  structured-only searching)
- **THEN** the results carry only loader-backed kinds, no chip state
  and no narrowing hint appears in the pane

#### Scenario: Anonymous/offline state

- **WHEN** no user is logged in or the search backend is unreachable
- **THEN** the chip row shows a disabled/hint state (no chips, no error
  spam), and chat downgrade paths behave as specified previously
