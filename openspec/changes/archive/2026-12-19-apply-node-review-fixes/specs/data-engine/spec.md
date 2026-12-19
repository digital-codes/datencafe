# Spec Delta

## ADDED Requirements

### Requirement: DataInfo fill value semantics
The DataInfo node's fill option SHALL hold the FILL VALUE: when a non-zero
number is configured, missing (NA) cells in numeric columns SHALL be replaced
with exactly that number before the statistics compute; the value `0` SHALL
remain the off/default state. The stored choice SHALL use the option field
both the popover and the agent `configureNode` seam write, and the effective
value SHALL be readable from the node config afterwards.

#### Scenario: Fill with a configured number
- **WHEN** the fill option is set to `4` and a numeric column contains NA cells
- **THEN** the NA cells are replaced with `4` before count/mean/quantiles
  compute, so `count` and `mean` reflect the filled rows

#### Scenario: Zero keeps the off state
- **WHEN** the fill option stays at the default `0`
- **THEN** NA values are NOT replaced and non-numeric columns keep NaN rows

#### Scenario: Agent-seam configuration works
- **WHEN** `configureNode` writes the fill option through the mapCurrents seam
- **THEN** the value reaches the computation and the next describe run uses it

## MODIFIED Requirements

### Requirement: Loader IO without danfojs
Loader nodes SHALL parse CSV, JSON and Excel sources without danfojs: CSV via a
pinned in-repo parser with delimiter sniffing, JSON via the platform
FileReader/JSON pipeline, Excel via the existing xlsxreader node, all producing
dflib DataFrames with a header row as column names. Loader failure paths SHALL
fail visibly upload-side: the Excel upload SHALL surface a read error instead
of never resolving, and the JSON upload SHALL refuse geo packages with the
established loadgeo hint.

#### Scenario: CSV loading
- **WHEN** a CSV file with a common delimiter (`,`/`;`) is loaded or uploaded
- **THEN** a DataFrame with the first row as columns and inferred dtypes results, equal to before

#### Scenario: Excel header handling
- **WHEN** an Excel sheet is loaded via xlsxreader
- **THEN** the header row becomes the DataFrame columns and data rows follow,
  matching the former danfojs behaviour (drop/reset of the header row gone)

#### Scenario: Excel upload read error surfaces
- **WHEN** the Excel upload FileReader errors on read
- **THEN** the error is surfaced to the user (visible message) and the node
  publishes nothing instead of leaving the read promise pending forever

#### Scenario: JSON upload refuses geo packages
- **WHEN** a `.geojson` file is uploaded to a loadjson node
- **THEN** the upload is refused immediately with the use-loadgeo hint and
  nothing is published (matching the URL path's FeatureCollection refusal)
