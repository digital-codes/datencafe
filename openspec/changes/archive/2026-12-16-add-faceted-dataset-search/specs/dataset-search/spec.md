# Spec Delta

## ADDED Requirements

### Requirement: Facet filter parameters on hybrid search
The search endpoint SHALL accept, alongside the existing `query`, `rows`,
`tags` and `portal` (single id, unchanged), the additional filter fields
`portals` (array of portal ids), `locations`, `groups` and `packages`
(arrays of strings). Every provided filter SHALL be applied as a hard
WHERE condition both inside the ANN candidate-pool subquery and in the
outer rerank query; array members OR-join within one field and different
fields AND-join. The combined `portal` field AND-joins with `portals`.
Unknown/empty values SHALL contribute no condition, malformed input SHALL
answer 400 with a JSON error — never silently ignored results.

#### Scenario: Location filter narrows the corpus
- **WHEN** a hybrid query for "Kindergarten" runs with locations =
  ["karlsruhe"] on the dcaf corpus (bw 9,982 / ka-tp 788 / readi 540)
- **THEN** only documents whose location column equals "karlsruhe"
  (across all portals) can appear, and results from other locations are
  excluded even at high vector similarity

#### Scenario: Cross-field AND, within-field OR
- **WHEN** a search carries groups = ["edu", "envi"] and locations =
  ["karlsruhe", "bruchsal"]
- **THEN** every result has group edu or envi AND location karlsruhe or
  bruchsal

#### Scenario: Legacy clients unaffected
- **WHEN** a request carries only the pre-existing fields {query, rows,
  portal, tags}
- **THEN** the endpoint behaves exactly as before the change

#### Scenario: Malformed filter refused
- **WHEN** `groups` is a string instead of an array, or a filter array
  holds a non-string element
- **THEN** the endpoint answers 400 with status "error" naming the field
  before touching the database

### Requirement: Facet metadata with own-dimension exclusion
The endpoint SHALL support facet metadata in the same POST when the
request sets `facets: true`, returning for the fields portal, location
and group the distinct values present under the active filters with their
document counts. Each facet's counts SHALL honor all other active filter
fields but SHALL exclude the facet's own dimension (a location facet
still lists cities when a city is already selected). Values with zero
matching documents SHALL not be listed; each facet array SHALL be capped
(committed default 20 entries, count-ordered desc, name asc on ties) and
each entry SHALL carry the display count.

#### Scenario: Counts honor other filters
- **WHEN** the corpus is bw 9,982 / ka-tp 788 / readi 540 and facets run
  with groups = ["gove"]
- **THEN** the portal facet counts only documents of group gove
  (e.g. best-match portal totals below those full numbers), never the
  unfiltered corpus totals

#### Scenario: Own dimension stays visible
- **WHEN** locations = ["karlsruhe"] is active and facets are requested
- **THEN** the location facet still lists karlsruhe, bruchsal, ettlingen,
  rastatt, rheinstetten, baden-baden, bretten, stutensee with counts
  under the remaining filters (portal, groups), including karlsruhe

#### Scenario: Facets independent of query text
- **WHEN** two searches with different query texts but equal filters
  request facets
- **THEN** the facet arrays are identical (facet counts derive from the
  filtered corpus, not from the vector/trigram ranking) — the ranking
  itself stays query-dependent

### Requirement: Package facet as bounded typeahead
Because the corpus carries 2,361 distinct package values, the package
facet SHALL NOT be listed as a chip-value array; instead a package facet
mode SHALL resolve package names matching a provided word or prefix via
pg_trgm word similarity over the package column under the remaining
active filters, returning at most 10 entries (value + count + one
representative title). An empty or missing match string SHALL yield an
empty array, never an unbounded listing.

#### Scenario: Typeahead on a partial name
- **WHEN** the package facet runs with match "mobidata"
- **THEN** at most 10 package values containing/fuzzy-matching "mobidata"
  return, each with its document count under the other active filters

#### Scenario: No unbounded package listing
- **WHEN** the package facet runs without a match string
- **THEN** the response carries an empty packages facet array and the
  query stays cheap (no GROUP BY over 2,361+ values)

### Requirement: Facet-supporting indexes
The backend SHALL create b-tree indexes on `datasets.portal`,
`datasets.location` and `datasets.group_name` (applied idempotently by
the shared schema routine) so facet count queries scan only the filtered
partition should a corpus scale far beyond today's dcaf (11,310 rows;
the former 495k govdata corpus was dropped 2026-12-15 for its size).
Facet queries SHALL be simple GROUP BY aggregations over those columns
plus the filter conditions.

#### Scenario: Facet latency at scale
- **WHEN** facets are computed on a corpus grown to ~500k rows with a
  portal filter
- **THEN** the facet query uses the index (index scan on portal +
  grouped aggregation) rather than a full-table scan of every facet
  dimension

## ADDED Requirements

### Requirement: Related-dataset endpoint
A new JWT-gated POST endpoint (same-origin PHP layer, same auth tiering
and `[DB]` connection resolution as the search endpoint) SHALL return
related documents for a seed document id returned by a previous search:
mode `siblings` (other resources of the same CKAN dataset — same
`dataset_id`, else same portal+package — ranked by cosine distance to the
seed's stored embedding), mode `similar` (nearest embedding neighbors
with cosine similarity at or above a deployment-configurable minimum —
`[SEARCH] relatedMinSimilarity`, committed default 0.55 — excluding
documents of the same dataset and of the seed's duplicate group), and
mode `equivalents` (documents sharing the seed's resource identity via
`dup_groups`, plus title twins — pg_trgm title similarity at or above a
committed threshold — in a different portal or a different location,
best match per portal+location combination). Every mode SHALL return the
search-result field shape (incl. license, location, dataset_id,
dup_count) plus `related` (the mode) and `related_score`; `rows` is
clamped 1..6. A missing/unresolvable seed doc id SHALL answer 404 with a
JSON error; an unreachable database SHALL answer 502 like the search
endpoint.

#### Scenario: Siblings expose complementary resources
- **WHEN** the seed is one resource of a dataset that also offers a map
  preview and a CSV export (multiple rows sharing one dataset_id)
- **THEN** siblings returns those other resources ranked by topical
  proximity to the seed, each carrying its own mimetype and url

#### Scenario: Similar is not a duplicate
- **WHEN** similar runs for a seed whose resource is copy-linked to
  another portal via dup_groups
- **THEN** the duplicate copy is excluded from the similar list (it is
  reported by equivalents), and every similar result meets or exceeds
  the configured minimum similarity

#### Scenario: Equivalents find the other city
- **WHEN** the equivalents mode runs for a readi seed with location
  "karlsruhe" while a bw document carries a matching title for another
  location
- **THEN** the other location's best-matching document is returned
  (one per portal+location), marked with its portal, location and
  title-similarity score; when the corpus holds an exact dup-group copy,
  it is included and marked via dup_count

#### Scenario: Seed missing
- **WHEN** the request names a document id that is not stored
- **THEN** the endpoint answers 404 with status "error" naming the id

### Requirement: Area filters interplay with similarity modes
Related modes SHALL respect the active area context of the seed
(portal/location/group/package filters MAY scope a related query when the
request passes them): similarity modes without such context correlations
SHALL NOT silently ignore area filters — an area filter that would
exclude the seed document itself SHALL be refused with 400. The endpoint
SHALL default to no area filter (relations may cross portals and
locations), because recommending cross-location matches is a primary
purpose.

#### Scenario: Contradictory area filter refused
- **WHEN** a siblings request carries locations = ["bruchsal"] but the
  seed document's location is "karlsruhe"
- **THEN** the endpoint answers 400 naming the contradiction instead of
  returning an empty or wrong set

#### Scenario: Cross-portal recommendation default
- **WHEN** a similar request passes no area filter
- **THEN** results may come from any of the three portals (bw, ka-tp,
  readi) — no implicit portal scoping is applied
