# standalone-search Specification

## Purpose


A login-free dataset search surface, independent from the agent: query
the indexed corpus, get up to 20 dataset results as a multi-select list,
choose datasets, and hand them to loader nodes or to the assistant as a
shared selection. Works client-side against the backend's public search
path with no model in the loop.

## Requirements

### Requirement: Toolbar entry to the search surface

The workspace toolbar SHALL offer a dataset-search entry on both the
desktop icon row and the mobile compact row; activating it opens the
standalone search surface, which works while logged out and never
requires an agent session or model access.

#### Scenario: Desktop toolbar entry opens search
- **WHEN** the user presses the dataset-search icon in the desktop
  toolbar
- **THEN** the search surface opens with a query field and the facet
  free top area, before any login or agent state exists in the session

#### Scenario: Mobile compact row entry opens search
- **WHEN** the user presses the dataset-search icon in the compact
  toolbar on a small screen
- **THEN** the same search surface opens as a contained sheet (see the
  mobile containment requirement), reachable with one tap


### Requirement: Bounded multi-select result list

A query SHALL retrieve up to 20 dataset results from the indexed corpus
over the anonymous public search path and render them as a multi-select
list. Resource rows of one package group into one selectable dataset
row; packages without any title or description are dropped; each row
shows portal shortcut, title and notes with ellipsis; a new search
replaces the list; an empty result answers honestly.

#### Scenario: List rows show portal, title and notes
- **WHEN** a query with matches completes
- **THEN** rows are grouped per dataset (max 20), each carrying the
  portal shortcut chip (corpus portal id: bw, ka-tp, govdata, readi,
  destatis), an ellipsized title line and an ellipsized
  notes_description-derived line

#### Scenario: Row without title or description is dropped
- **WHEN** a matched package has neither a title nor any description
  text in its rows
- **THEN** that package is not offered as a selectable row

#### Scenario: Empty result set answers honestly
- **WHEN** the search returns zero usable datasets
- **THEN** the surface states that nothing matched and suggests a new
  search term instead of showing an empty list


### Requirement: Selection tray shared with the agent

Per-dataset checkboxes SHALL feed a selection tray that updates a
shared store immediately; the assistant pane shows the same selection
as its discovery lock (compact titles, discard control); discarding on
either surface clears both; the selection persists across surface
reopen within the workspace session and survives a new search only
while the user keeps it checked.

#### Scenario: Selection is visible in the agent pane
- **WHEN** the user checks at least one dataset, closes the surface
  and opens the agent pane
- **THEN** the pane shows the locked selection compactly and the
  discovery lock semantics apply unchanged (search refusal, cached
  detail, coverage binding per the agent-assistant spec)

#### Scenario: Discard clears both surfaces
- **WHEN** the user discards the selection via the pane control
- **THEN** the search surface's tray and checkboxes clear too, and new
  searches are unlocked for the agent on the next run


### Requirement: None-selected suggestion

Without any selected dataset the surface SHALL show a persistent hint
that nothing is selected and a suggestion to run a (new) search, so
selection-dependent next steps are never presented as available.

#### Scenario: Hint instead of dead actions
- **WHEN** the user looks at the search surface with an empty tray
- **THEN** a hint names the missing selection and suggests a (new)
  search, visible on desktop and in the mobile sheet


### Requirement: Resource picker creates loader nodes

Each selected dataset SHALL offer a load action that lists its
resources (fetched package-scoped over the same public path) with name,
type badge and ellipsized url; confirming creates one loader node per
checked resource through the same node factory the toolbar and agent
use, with the url pre-filled; resources of no loader type stay
uncheckable; no auto-wiring; the picker needs no agent session or login.

#### Scenario: Picking resources creates typed loaders
- **WHEN** the user ticks two csv resources and one geojson resource
  of a selected dataset and confirms
- **THEN** loader nodes appear on the canvas (LoadCsv x2, LoadGeo)
  carrying their resource url and naming, created through the same
  seam as toolbar-driven node creation

#### Scenario: Unknown type stays uncheckable
- **WHEN** the picker lists a resource whose stored mimetype maps to
  no loader type (e.g. pdf)
- **THEN** the row shows its type badge but the checkbox is disabled,
  so no unrenderable loader node is created

#### Scenario: Picker works without an agent
- **WHEN** the user opens the picker for a selected dataset while no
  agent session exists
- **THEN** the resource list loads from the public search path alone
  and confirming creates the nodes with zero model calls


### Requirement: Mobile containment of the search surface

On small screens the search surface SHALL present as a contained sheet:
edge-attached (stick-to-edges idiom), height-capped to keep the toolbar
reachable, list rows and checkboxes at touch size, and the same content
hierarchy as desktop (query, tray, list). No horizontal scrolling and no
overflow past the viewport edges in either orientation.

#### Scenario: Sheet fits the phone viewport
- **WHEN** the search surface opens on a 375px-wide phone (portrait)
- **THEN** the sheet clips to the viewport edges with the toolbar still
  reachable, rows are touch-sized, and long urls/titles ellipsize
  without forcing horizontal scroll


### Requirement: Resource info preview per dataset

The info button on a dataset row SHALL expand a detail block carrying
the FULL dataset fields (title, package name, portal, notes text, and
the resource list: one distinguishable entry per resource with its
title/format badge and full url), so multi-resource datasets (e.g. a
WFS FeatureServer with several query links) can be told apart before
selection. Listing rides the grouping window or the same package-scoped fetch
the picker uses; the list is capped with an explicit remainder note.

#### Scenario: Multi-resource dataset is distinguishable
- **WHEN** the user expands the info block of a dataset whose package
  carries several resources (e.g. ~8 FeatureServer query links)
- **THEN** each resource entry shows its title/format and its
  full url, so the links are distinguishable at a glance

#### Scenario: Resource list is capped honestly
- **WHEN** a dataset carries more resources than the preview bound
- **THEN** the list shows the leading entries and an explicit
  remainder note states the count of unlisted resources

### Requirement: Structured-only results in the standalone search

The standalone (toolbar) search SHALL offer only packages that carry at
least one loadable resource: the schema mimetypes of the shared
structured constant (csv, json, geojson, xlsx, shapezip) and WFS
service urls (the `service=wfs` markers of the corpus's GetFeature
export links); packages whose resources would never be loadable on the
data path are not offered, so every listed dataset can flow into
loader nodes or the selection contract.

#### Scenario: Structureless-only packages are dropped
- **WHEN** a matched package's resources carry only non-loadable
  formats (pdf, aspx, empty mimetypes)
- **THEN** that package is not listed, even though the raw search
  result matched the query

#### Scenario: WFS and shapezip packages stay offered
- **WHEN** a matched package's resources include a WFS service url or
  a shapezip-filled csv/json/geojson/xlsx resource
- **THEN** the package is listed and loadable via the geo loader family
