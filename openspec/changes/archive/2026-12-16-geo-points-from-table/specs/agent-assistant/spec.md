# Spec Delta

## ADDED Requirements

### Requirement: Catalog states geocreate two-port contract
The node catalog texts SHALL state the `geocreate` two-port contract: port A
takes the properties frame whose columns become the feature properties, port
B takes the coordinate frame whose columns feed the lat/lon selects, rows are
paired positionally, and the lat/lon select choices stay empty until port B
carries data.

#### Scenario: geocreate two-port contract is stated
- **WHEN** the catalog digest for `geocreate` is read
- **THEN** it states that port A carries the properties frame (its columns
  become feature properties), port B the coordinate frame (its columns appear
  in the lat/lon selects once connected), and that both ports must carry data
  before the selects can be configured

### Requirement: Catalog anchor renders port formats
The pre-warmed NODE CATALOG anchor SHALL render every node's input ports as
`<port>:<kind>` and its output kind as `out:<kind>` (never raw objects), and
SHALL decode the kind vocabulary (dataframe = table, featureset = GeoJSON
FeatureCollection) in the anchor text.

#### Scenario: Anchor line for a two-input node
- **WHEN** the catalog anchor is rendered for `geocreate`
- **THEN** its line contains `inputs: A:dataframe, B:dataframe` and
  `out:featureset`, with no `[object Object]` placeholder

#### Scenario: Kind legend in the anchor
- **WHEN** the system content is built
- **THEN** the anchor text explains dataframe (table produced by loaders and
  processing nodes, feeds dataframe inputs) and featureset (GeoJSON
  FeatureCollection from loadgeo, feeds pointmap)

### Requirement: Points from table recipe
The curated recipe set SHALL include a recipe for point maps from tabular
coordinate data: it SHALL preview the source(s) first (which columns hold
latitude/longitude, units-row trap, row-count pairing), wire the properties
frame to geocreate port A and the coordinate frame to port B, configure
`lat`, `lon` and `crs` only after both inputs carry data, and finish with
the pointmap node.

#### Scenario: Recipe covers both data shapes
- **WHEN** the properties and coordinates sit either in ONE table (e.g.
  an Excel sheet with `X`/`Y` plus `NAME`) or in separate files
- **THEN** the recipe wires the same source node to both ports for the
  single-table variant and two loader nodes (one per port) for the two-file
  variant, and states that rows pair positionally with truncation on
  differing row counts (visible as the node's warning)

#### Scenario: Recipe avoids the empty-select rejection
- **WHEN** the recipe is executed as written
- **THEN** the lat/lon configureNode calls happen only after both geocreate
  inputs carry data, so the select value lists are populated and no
  configureNode call is rejected with "invalid option"

### Requirement: Agent feedback for unfed geocreate inputs
The assistant tool surface SHALL guide the model toward feeding BOTH geocreate
inputs. `configureNode` SHALL name unfed selects (empty choice lists still) as
the rejection cause, and a `connectNode` call that wires the first geocreate
input SHALL return a tip stating that the coordinates input (port B) is still
missing and that connecting the same source to both ports is allowed.

#### Scenario: Unfed dynamic select named in the error
- **WHEN** the assistant configures a fresh geocreate lat/lon select before
  the coordinate input carries data
- **THEN** the error states that the select has no choices yet and to connect
  the input first, instead of only listing option ids

#### Scenario: First geocreate connect returns the two-port tip
- **WHEN** the assistant connects a source to geocreate while its coordinate
  input (port B) is still unattached
- **THEN** the connectNode tool result carries a tip naming port B as the
  missing coordinates input and that connecting the same source to both
  ports is fine
