# Spec Delta

## ADDED Requirements

### Requirement: Facet-aware search tool surface
The `search_datasets` tool SHALL accept the facet filters `portal` /
`portals`, `locations`, `groups` and `packages` (mirroring the search
endpoint contract) and a boolean `facets` flag whose result adds the
facet object (portal/location/group arrays with counts, package typeahead
via a match string under the same tool call). Tool-level facet requests
SHALL NOT embed the live-portal keyword fallback (`where="portal"`) —
facets only answer over the indexed corpus. The tool description
(locale JSON) SHALL document the filters and the facets flag.

#### Scenario: Agent asks for facet values
- **WHEN** the assistant calls search_datasets with query "Wald",
  locations ["karlsruhe"] and facets true
- **THEN** the result carries both the filtered ranked results and the
  facet arrays (e.g. which portals hold how many "Wald" documents in
  karlsruhe), so the model can name narrowing options without guessing

#### Scenario: Facet request never falls back to portal keyword search
- **WHEN** the search endpoint is unreachable during a facets request
- **THEN** the tool reports the degradation error instead of executing a
  portal keyword search (facet counts cannot come from the live portal)

### Requirement: Related-datasets tool
A read tool `find_related_datasets` SHALL accept `id` (document id from a
prior search result), `mode` (siblings | similar | equivalents) and
`rows` (clamped to the endpoint's 1..6) and SHALL call the related
endpoint, returning results in the dataset-card-preparable shape
(related kind + related_score + result metadata). The tool SHALL be a
read tool (no write gate) and its description (locale JSON) SHALL state
when each mode helps: siblings for complementary resources of one
dataset, similar for topical alternates, equivalents for copies and
cross-location counterparts.

#### Scenario: Combination proposal grounded in the tool
- **WHEN** the user asks to visualize data several ways from one dataset
- **THEN** the assistant can call find_related_datasets(mode="siblings")
  to enumerate the other resources (e.g. CSV + GeoJSON of the same
  dataset) and propose loading both, instead of promising resources it
  has not read

#### Scenario: Unknown mode refused honestly
- **WHEN** the tool is called with mode "compare" or a missing id
- **THEN** the call fails with a clear error naming the valid modes and
  the id requirement (no silent empty result)

### Requirement: Filter chips in the agent pane
The agent pane SHALL render a filter-chip row (single-select portal,
toggleable location chips, toggleable group chips — values populated from
the facets endpoint after login, capped per dimension) directly above the
assistant input. The chip state SHALL live in a dedicated reactive store
(separate module, no import cycle into the agent loop), be resettable
with one "reset" chip, and SHALL constrain the assistant deterministically:
when the model calls search_datasets without an explicit value for a
dimension that has active chips, the client injects the chip value(s)
into the call; explicit tool arguments override chips. Actively filtered
dimensions SHALL be stated in the chat context so the model knows the
search is scoped (one bounded line in the state anchor). The chips SHALL
be plain CSS chips consistent with the existing trace-chip style (no new
dependency), and i18n labels (de/en) SHALL come from the locale files.

#### Scenario: Chip constrains the next search
- **WHEN** the user activates the portal chip "bw" and asks "finde
  Schuldaten" without naming a portal
- **THEN** the resulting search_datasets call carries portals=["bw"]
  (client-injected) even though the model omitted it, and results come
  from bw only

#### Scenario: Explicit argument wins over chips
- **WHEN** the portal chip "bw" is active but the model explicitly passes
  portal "ka-tp" (user asked for Karlsruhe's portal in prose)
- **THEN** the ka-tp scope is used (explicit argument beats chips) and
  the agent is expected to say so — the chip stays visually active until
  the user changes it

#### Scenario: Chip values come from the corpus
- **WHEN** the pane opens on a deployment whose corpus maps locations
  baden-baden, bretten, bruchsal, ettlingen, karlsruhe, rastatt,
  rheinstetten, stutensee
- **THEN** exactly those (capped) locations appear as chips with their
  counts, fetched once per session after login from the facets endpoint

#### Scenario: Anonymous/offline state
- **WHEN** no user is logged in or the search backend is unreachable
- **THEN** the chip row shows a disabled/hint state (no chips, no error
  spam), and chat downgrade paths behave as specified previously

### Requirement: Combination-proposal guidance in prompts
The search-stage prompt (locale JSON, de/en) SHALL instruct the assistant
to (a) acknowledge/confirm active chip filters before searching and
suggest chip narrowing when results are broad ("narrow with the locations
chips or tell me the portal"), (b) propose combinations via
find_related_datasets: load several sibling resources of the same dataset
when formats complement (e.g. table + geodata), contrast a chosen dataset
with a similar one for validity checks, and compare equivalent datasets
across different locations as the core teaching use case (e.g. the same
municipal indicator for karlsruhe vs bruchsal), and (c) keep presenting
all candidates as dataset cards — extended with location and copy hints —
never claiming resources without having read them (peek/scope tools
before building). Prompt changes SHALL ride the committed locale files
only (no prompt text in code), per the established loader contract.

#### Scenario: Prompt steers a location comparison
- **WHEN** the user says "Vergleich mal Agenturdaten von zwei Städten"
  with no dataset chosen
- **THEN** the assistant searches, uses equivalents (or facet chips for
  the second city) to surface the same dataset in other locations, and
  presents the candidates as cards marked with their locations — teaching
  the comparison framing rather than silently loading one file

#### Scenario: Breadth triggers narrowing advice
- **WHEN** a broad query (e.g. "Daten") returns wide-spread results across
  portals and groups
- **THEN** the assistant's reply mentions the chip row (or asks for the
  portal/city) as the narrowing step before presenting cards, grounding
  the advice in the facet counts it received

#### Scenario: Requested metric does not exist exactly
- **WHEN** the derived question uses a term the data does not carry
  verbatim (e.g. "Personen unter 12 Jahren" while the corpus stores age
  bands <3 / 3–6 / 6–15 — see docs/mockups/mockup-02-combine.html)
- **THEN** the assistant names the approximation it would apply (pro-rata
  6/9 for the 6–15 band), offers honest alternatives before building, and
  the chosen definition appears in the plan — never silently substituted

### Requirement: Dataset cards carry facet metadata
The chat dataset cards SHALL additionally surface per result: location
when present, the copy hint (dup_count > 0, e.g. "2 copies elsewhere")
and — for the first card of a related-dataset result batch — the related
mode/score. Sibling resources of ONE dataset SHALL be grouped into a
single card: the candidate list stays one card per CKAN dataset, with the
number of resources (or their distinct formats) named inside the card, so
chat results cannot be crowded by near-identical rows of the same package
(agent.log evidence 2026-12-15: "Points of Interest - Schulen" presented
three times in one turn). Card data remains bounded (notes truncation as
before); the wire remains the existing bounded JSON, grouping is a client
rendering rule keyed by dataset_id/package.

#### Scenario: Copy hint on a duplicated resource
- **WHEN** a card is built from a result with dup_count = 2
- **THEN** the meta line or hint line mentions the copies (portal list
  when derivable from the batch) so the learner understands equivalence
  across portals at a glance

#### Scenario: Location in the meta line
- **WHEN** a result carries location "karlsruhe"
- **THEN** the card meta reads like `<license · format · portal ·
  karlsruhe>` (missing entries simply drop out of the join)

#### Scenario: Siblings stay one card
- **WHEN** a search returns three rows of one dataset (same package,
  different resources) plus one row of another dataset
- **THEN** the chat shows TWO cards: the first names the dataset and its
  3 resources (formats listed), the second the other dataset — never
  three near-identical cards

### Requirement: Explorative questions get facet overviews
When a request asks what data exists at all (no topic, or only a
portal/city named — e.g. "was gibt es für daten", "was hat Karlsruhe"),
the assistant SHALL answer from facet metadata (groups, portals,
locations with counts) plus a short clarifying question about the
learner's interest, NOT from an unscoped best-match search whose three
highest-scored rows answer an unanswerable question arbitrarily
(agent.log evidence 2026-12-15: "was gibt es für daten" → "Wetterdaten
13 Monate rückwirkend", "Haushaltsplan 2017/2018"). If a topic emerges
from the reply, the next search uses it. The behavior is prompt text
(stage guidance) plus the facets mode already specified for
dataset-search.

#### Scenario: Explorative question answered by facets
- **WHEN** the user asks "was gibt es für daten?" on the seeded corpus
- **THEN** the reply summarises the theme groups (region 6,694 ·
  environment 905 · transport 771 … with counts), the portals and
  location chips, and asks what topic interests the learner — it does
  not present a three-card best-match dump

#### Scenario: Topic extraction limits stay honest
- **WHEN** the corpus facets carry no discrimination for the question
  (e.g. single-word "x" queries observed in the log)
- **THEN** the assistant says which overview it shows and asks for the
  actual topic instead of searching blindly
