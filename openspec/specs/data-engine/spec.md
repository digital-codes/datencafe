# data-engine Specification

## Purpose

Defines the data-processing core of datencafe: the tabular operations exposed
by nodes and the schema information that flows between them, implemented on the
in-house dflib DataFrame and dfConverters conversions (no third-party
dataframe library; TensorFlow.js only behind the conversion boundary).

## Requirements


### Requirement: DataFrame operations
The data engine SHALL provide the tabular operations used by the pipeline nodes
— load, select rows/columns/cells, add/rename/drop columns, add rows, group,
join, scalar math and statistics — on a single in-house dflib DataFrame type,
with any capability missing from dflib implemented and tested there first.

#### Scenario: Basic selection and maths
- **WHEN** a node applies a column selection, row filter (equality and
  comparison) or scalar arithmetic on columns
- **THEN** the result is a DataFrame with the expected columns, rows and computed values

#### Scenario: Join two frames
- **WHEN** a join node receives two frames and a key selection (one or more
  columns) with inner, outer or left mode
- **THEN** the result combines the frames according to the chosen mode and keys

#### Scenario: Group keys
- **WHEN** a grouping node groups rows by a column
- **THEN** the node obtains the distinct column values from dflib and emits the
  group-key frame downstream aggregation expects

#### Scenario: Type inference
- **WHEN** a DataFrame is constructed from raw rows
- **THEN** each column's dtype (integer/float/string) is inferred and reported

### Requirement: Loader IO on in-house parsers
Loader nodes SHALL parse CSV, JSON and Excel sources with in-house parsers: CSV via a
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
  matching the CSV and JSON loader header behaviour

#### Scenario: Excel upload read error surfaces
- **WHEN** the Excel upload FileReader errors on read
- **THEN** the error is surfaced to the user (visible message) and the node
  publishes nothing instead of leaving the read promise pending forever

#### Scenario: JSON upload refuses geo packages
- **WHEN** a `.geojson` file is uploaded to a loadjson node
- **THEN** the upload is refused immediately with the use-loadgeo hint and
  nothing is published (matching the URL path's FeatureCollection refusal)


### Requirement: Tensor and image conversion boundary
TensorFrame↔tensor and tensor↔image conversions SHALL be centralised in
dfConverters; the data pipeline (preprocessing) SHALL NOT import
TensorFlow.js, and TensorFlow.js is consumed only where conversions or ML
demos require it until the ML lab phase removes it.

#### Scenario: DataFrame to tensor and back
- **WHEN** a DataFrame is converted to a tensor and that tensor is converted back
- **THEN** the values and column names round-trip correctly (row/column mapping bug fixed)

#### Scenario: Webcam and sketch conversions
- **WHEN** the webcam captures a frame or the sketch is drawn and the image
  data is resized, normalised or exported
- **THEN** the pipeline uses dfConverters image helpers, not inline TensorFlow.js plumbing

#### Scenario: Preprocessing without TensorFlow.js
- **WHEN** a data-flow build runs a full pipeline of non-ML nodes (e.g. RandomGenerator into a line chart)
- **THEN** no TensorFlow.js code executes during preprocessing

### Requirement: Streaming append semantics
The RealTime node SHALL maintain its stream DataFrame on dflib by appending
messages to a row batch with a stable column set (union tracked across
messages, parity with the former concat+dropNa behaviour) and SHALL publish
updates per message as before.

#### Scenario: Message stream
- **WHEN** successive WebSocket messages add rows and occasionally omit keys
- **THEN** the published DataFrame keeps the stable set of seen columns (values
  empty when a key is absent), and consumers receive data updates per message

### Requirement: In-house dataframe types
All node dataframe operations SHALL be expressed against dflib via the
`DcNode.dfd` facade (including a dtype adapter preserving the
`int32|float32|string` vocabulary), and the former third-party dataframe
dependency chain (danfojs and its transitive SheetJS dep) SHALL stay removed
from datencafe (imports, declarations, vite aliases, ambient shims, vendored
override tarballs).

#### Scenario: Facade parity
- **WHEN** a node dataframe operation is exercised with equivalent input
- **THEN** it produces the established output through the dflib facade

#### Scenario: Store wire format stable
- **WHEN** nodes publish data to the provider store
- **THEN** the stored payload remains an array of row objects, so designs saved before the swap still load

#### Scenario: Removed dataframe chain stays absent
- **WHEN** the dependency manifest and source tree are reviewed
- **THEN** no danfojs/SheetJS imports, deep-import shims, vite aliases or
  vendored override tarballs remain

### Requirement: Schema propagation between nodes
Each node SHALL advertise the schema of its outputs (per port: column names and
types) derived from the dflib DataFrame, and this schema SHALL propagate along
edges so downstream nodes can configure themselves before data is produced.

#### Scenario: Downstream pre-configuration
- **WHEN** an upstream node publishes a schema
- **THEN** a connected downstream node receives it and prepares its options without needing the data

#### Scenario: Schema change
- **WHEN** an upstream schema changes (columns or types differ from the last known schema)
- **THEN** the downstream node is notified and reconfigures while preserving still-valid user choices

### Requirement: Group-by aggregation node
The data engine SHALL provide an aggregation node that reduces a table to one
row per distinct combination of the columns configured as `Group`, computing a
per-column aggregate for the remaining columns. Every input column SHALL carry
exactly one role: `Group` (key column, kept as-is), `Ignore` (dropped from the
output), or an aggregate. Each non-key column is therefore either aggregated
or dropped — no role carries raw row values through the reduction.

#### Scenario: Totals over two key columns
- **WHEN** a table with columns Stadtteil (string), Jahr (numeric) and
  Personen (numeric) is aggregated with `Group` on Stadtteil and Jahr and
  `Sum` on Personen
- **THEN** the output holds exactly one row per distinct (Stadtteil, Jahr)
  pair with the summed Personen values, nothing else

#### Scenario: Role semantics
- **WHEN** a column is set to `Ignore`
- **THEN** the column disappears from the output

#### Scenario: Output order
- **WHEN** the aggregation produces its result
- **THEN** key rows appear in key first-appearance order and columns in
  input order (keys first)

### Requirement: Aggregate operator availability
The aggregation node SHALL offer `Sum`, `Count`, `Min`, `Max`, `Mean` and
`Median` ONLY for numeric columns; non-numeric columns SHALL see only the
roles `Group` and `Ignore`.

#### Scenario: Non-numeric columns have no aggregation
- **WHEN** the option list is built for a string column
- **THEN** only `Group` and `Ignore` are offered — no aggregate choices

#### Scenario: Numeric columns get the full set
- **WHEN** the option list is built for a numeric column
- **THEN** `Sum`, `Count`, `Min`, `Max`, `Mean`, `Median` are offered next to
  `Group` and `Ignore`

### Requirement: Missing value strategy for aggregate columns
The aggregation node SHALL offer a node-level fill strategy for missing
values in aggregate columns with the choices `0` (default), `Backfill` and
`Forwardfill`, and SHALL apply the chosen strategy to every aggregate column
before the aggregate is computed. `Group` columns SHALL NOT be filled.

#### Scenario: Zero fill
- **WHEN** the strategy is `0` and an aggregate column holds a missing value
  inside a group
- **THEN** the missing value counts as 0 in Sum/Mean/Min/Max/Median and
  Count covers every row

#### Scenario: Forward- and backfill
- **WHEN** the strategy is `Backfill` (or `Forwardfill`)
- **THEN** a missing aggregate value takes the next (respectively previous)
  valid value in the column's row order before grouping

#### Scenario: Key columns untouched
- **WHEN** a fill strategy is active
- **THEN** `Group` columns carry their raw first-row values unchanged

#### Scenario: Default strategy
- **WHEN** the option list is built and the user has made no explicit choice
- **THEN** the fill strategy defaults to `0`

### Requirement: Aggregation defaults and failure mode
On first schema arrival the aggregation node SHALL default string columns to
`Group` and numeric columns to `Sum`; when no column is set to `Group` the
node SHALL produce an empty output instead of silently passing the input
through.

#### Scenario: Schema-driven defaults
- **WHEN** the schema arrives and the user has made no explicit choice yet
- **THEN** string columns start as `Group` and numeric columns as `Sum`

#### Scenario: Missing group configuration is loud
- **WHEN** the node runs without any column set to `Group`
- **THEN** it produces an empty output (no rows)

### Requirement: Derived-column operation lines (DfOps)
The DfOps node (catalog entry `dfmath`) SHALL offer three operation
lines. Each line consists of a primary column and an OPTIONAL second
column selection with an empty choice: second column chosen → operator
line (`+ - * /`) writing a new prefilled-name column; second column
empty → scalar math or a conversion; no column/second/conversion/scalar
→ idle. On lines 2 and 3 the primary column parks the whole line.

#### Scenario: Two-column arithmetic proposal
- **WHEN** the input carries two numeric columns and the configuration is
  opened
- **THEN** a line is proposed for those columns (e.g. division) with the
  second column selected and the target name prefilled from the operands

#### Scenario: Scalar line
- **WHEN** a line selects one column, no second column, a scalar and an
  operator (e.g. `amount * 2`)
- **THEN** the result column contains the scalar-computed values per row

#### Scenario: Conversion set is sufficient
- **WHEN** a line converts a string column of numerals to numbers
- **THEN** parseable values become numbers and unparseable ones become
  NaN in the result column; to-string yields plain integer strings
  usable as category keys; round/floor/ceil shape numeric columns; all
  conversion results land in their own column and the source passes
  through unmodified; round/floor/ceil are never proposed for integer
  columns

#### Scenario: Prefill tracks the line until renamed
- **WHEN** the columns, scalar or operator of a line change before its
  target name was edited manually
- **THEN** the prefilled target name regenerates from the new operands
  (e.g. `amount_div_area`); once the user has typed a custom name, further
  operand/operator changes leave it untouched

#### Scenario: Original columns pass through unmodified
- **WHEN** the default proposals are applied to an input with two numeric
  columns
- **THEN** both original columns appear in the output with their original
  values and dtypes; conversions land in additional result columns

#### Scenario: Idle lines and parked lines
- **WHEN** one or two lines have no primary column (lines 2 and 3), or no
  second column, no conversion and no scalar
- **THEN** only the configured lines run, and the output is the input
  DataFrame with the columns added/converted by the active lines

#### Scenario: Config popover stays closable
- **WHEN** the DfOps config popover is opened on a narrow viewport with
  its content taller than the viewport
- **THEN** a Close control is visible without scrolling and closes the
  popover, applying the configured lines

### Requirement: JoinData implicit-index combine
The two-input combine node (`joindata`) SHALL offer the methods `keys`
(default) and `index`. `keys` keeps the keyed merge unchanged; `index`
combines both frames per row over an implicit `0..n-1` row-position key,
drops the helper column and picks output columns through per-column
roles. A row-count mismatch SHALL defer publishing without clearing
stored selections. Neither method implies aggregation or the creation of
constant or literal columns.

#### Scenario: Index combine of aligned frames
- **WHEN** the combine node runs in index mode on two frames with equal row
  counts and configured roles
- **THEN** the output is the per-row combination of the chosen columns, the
  row-position helper column is absent, and duplicate output names carry
  deterministic suffixes

#### Scenario: Index-mode role picker
- **WHEN** the index-mode option list is rebuilt for two dataframe inputs
- **THEN** shared columns offer `Ignore / Only-A / Only-B / Append` (Append
  emits both series, the second with a deterministic dedupe suffix) and
  columns existing on only one side appear as `col_A`/`col_B` with
  `Ignore / Append`, appending that side's series unchanged

#### Scenario: Row mismatch defers
- **WHEN** the two attached inputs carry different row counts
- **THEN** no output is published and the stored selections survive
  the rebuilt-config cycle

#### Scenario: Method default keeps keyed join
- **WHEN** the combine node's config is rebuilt without a stored method
- **THEN** the method defaults to `keys`: the First/Second key roles select
  the join keys and the `inner`/`left`/`outer` modes behave as before


### Requirement: Describe statistics include median and deciles
The DataInfo node's describe-statistics table SHALL label the median row as
`median` (value unchanged) and SHALL add `10%` (10th percentile) and `90%`
(90th percentile) rows for every numeric column, in the row order `count`,
`mean`, `std`, `median`, `min`, `max`, `10%`, `25%`, `75%`, `90%`. Statistics
SHALL be computed client-side with linear interpolation on the sorted column
values (numpy-style quantile convention); non-numeric columns keep NaN cells
for every statistic row.

#### Scenario: Numeric column statistics
- **WHEN** a numeric column is described by a DataInfo node
- **THEN** the statistics table shows the rows `count`, `mean`, `std`,
  `median`, `min`, `max`, `10%`, `25%`, `75%`, `90%` in that order for that
  column

#### Scenario: Non-numeric column statistics
- **WHEN** a string column is described by a DataInfo node
- **THEN** every statistic row (including `10%`, `median` and
  `90%`) shows a NaN cell for that column

#### Scenario: Downstream display of the description
- **WHEN** the DataInfo output is shown via a table display (the mandatory
  datainfo→table pairing)
- **THEN** the median and decile rows appear in the description table
  on screen and in the printed PDF display section, in the specified order

### Requirement: Text file loader node
The data engine SHALL provide a text file loader node that loads a plain-text
file from a URL (using the standard load strategy incl. proxy and manual
bridge) or from a local file upload, and publishes a DataFrame with a single
string column `line` holding one row per non-empty file line, in file order.
Line boundaries are `\n`, `\r\n` and `\r`; empty lines (no visible content)
are discarded, so the frame holds the file's content lines only.

#### Scenario: UTF-8 upload
- **WHEN** a UTF-8 `.txt` file is uploaded to a text loader node
- **THEN** the published DataFrame has exactly one string column `line` with one row per non-empty file line and the exact line contents

#### Scenario: Empty lines discarded
- **WHEN** the file contains blank lines or lines with only whitespace between content lines
- **THEN** those lines produce no rows; only lines with visible content appear, in file order

#### Scenario: URL load
- **WHEN** a text loader node is configured with a text file URL
- **THEN** the file is fetched through the standard load strategy (direct, proxy, or manual bridge) and the resulting frame equals the upload result for the same bytes

#### Scenario: Line boundaries
- **WHEN** a text file mixes `\n`, `\r\n` and `\r` endings
- **THEN** every non-empty physical line produces exactly one row and no line-ending characters remain in the values

### Requirement: Text loader encoding fallback
The text loader SHALL decode file bytes as UTF-8 first; when the bytes are not
valid UTF-8 it SHALL re-decode them as windows-1252 (latin-1 compatible), so
non-UTF-8 files with European umlauts convert to correct characters. It MUST
NOT produce replacement-character artifacts for such files.

#### Scenario: Windows-1252 umlauts
- **WHEN** a windows-1252 / latin-1 encoded file containing `ä`, `ö`, `ü`, `ß`, `é` is loaded
- **THEN** the `line` values contain those exact characters (as UTF-8 text downstream), not `Ã¤`-style mojibake or U+FFFD replacement characters

#### Scenario: UTF-8 file unaffected
- **WHEN** a valid UTF-8 file containing umlauts or other multi-byte characters is loaded
- **THEN** every character is decoded as-is via the UTF-8 path (fallback never applied)

#### Scenario: Validity check only on failure
- **WHEN** the bytes decode as UTF-8
- **THEN** the fallback path is not used, even if the file also has characters that happen to exist in windows-1252

### Requirement: Bag of words node
The data engine SHALL provide a bag-of-words processing node that takes a
DataFrame input, joins all values of the configured text column (default: the
first column) into one corpus text and publishes a DataFrame with columns
`word` and `count`. Counting is corpus-wide — a word occurring on many lines is
counted once in total across the whole corpus.

#### Scenario: Corpus-wide counting
- **WHEN** the input column holds lines where the word `Salz` occurs 3 times on line 2 and 1 time on line 7
- **THEN** the output contains exactly one row `word=Salz, count=4`

#### Scenario: Output shape and order
- **WHEN** the bag of words is computed
- **THEN** the output has the columns `word` (string) and `count` (integer), one row per distinct word, sorted by descending count (ties: first occurrence)

#### Scenario: Tokenisation rules
- **WHEN** the corpus is tokenized
- **THEN** tokens are case-insensitive and word characters run together: surrounding punctuation and commas split tokens, and letters with diacritics (ä, ö, ü, ß, é, …) are kept in the token; digits inside a letter sequence stay part of the token

#### Scenario: Empty or non-text input
- **WHEN** the input frame is empty or the selected column holds no text values
- **THEN** the node publishes an empty word/count frame instead of failing

#### Scenario: Column selection
- **WHEN** the input frame has more than one column
- **THEN** the configuration selects which column feeds the corpus, defaulting to the first column

### Requirement: Optional bag-of-words stopword input
The bag-of-words node SHALL accept an OPTIONAL second input supplying
stopwords: one stopword per row of its first column. Tokens matching a
stopword (case-insensitively, after the same normalization as corpus tokens)
SHALL be excluded from the output; without the stopword input the full bag is
published. Re-computation SHALL run when either input republishes.

#### Scenario: Stopword input removes tokens
- **WHEN** a stopword table with one stopword per row (e.g. `The`, `and`) is connected to the optional second input
- **THEN** tokens matching those stopwords case-insensitively disappear from the output and the remaining rows keep their counts

#### Scenario: Umlaut stopwords match
- **WHEN** the stopword column contains `Köln` (or other diacritic words)
- **THEN** the corpus tokens `köln`, `KÖLN`, `Köln` are all excluded (same letter rule as corpus tokens)

#### Scenario: Stopword input is optional
- **WHEN** no stopword input is connected
- **THEN** the output is the full bag of words

#### Scenario: Re-run on stopword republish
- **WHEN** the stopword input publishes or changes after the bag was computed
- **THEN** the node recomputes and publishes the filtered bag without any new user action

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

### Requirement: Loader text acquisition is umlaut-safe UTF-8 normalization
Every file loader that turns bytes into text SHALL decode strictly as UTF-8
first and fall back to windows-1252 when the bytes are not valid UTF-8, so
column names and cell values from single-byte encodings (latin-1 /
windows-1252) arrive as correct Unicode instead of mojibake. This applies to
all acquisition paths — direct URL fetch, login proxy fetch, and upload —
for the loader family: LoadCsv, LoadJson, LoadGeo over their text payloads,
and LoadText as the existing reference (LoadExcel keeps byte-level xlsx
parsing and is asserted as producing clean strings). The normalization SHALL
happen client-side at the TestFetch byte boundary; no server-side re-encoding
is introduced.

#### Scenario: latin-1 CSV column names arrive as proper UTF-8
- **WHEN** a CSV whose header row and values are windows-1252 encoded
  (`Städte`, `Größe`, values with umlauts) is loaded by URL through any
  acquisition path
- **THEN** the resulting DataFrame carries the column names and cell values
  with correct umlauts (`Städte`, `Größe`), not `StÃdte`-style mojibake

#### Scenario: valid UTF-8 input passes through unchanged
- **WHEN** a CSV/JSON/GeoJSON file is valid UTF-8 (with or without BOM)
- **THEN** decoding uses UTF-8 exactly (the fallback never fires) and the
  resulting frame equals the current behavior

#### Scenario: upload path normalizes like the URL path
- **WHEN** the same windows-1252 file is uploaded manually (file picker,
  manual-bridge upload) into a text loader
- **THEN** the columns and cells arrive identically to the URL path

#### Scenario: agent-facing state shows decodable names
- **WHEN** an agent reads node state/preview columns of a latin-1-sourced
  loadcsv to plan a renamecols/selrows configuration
- **THEN** the exposed column names match the real header text byte-for-byte
  (proper UTF-8), so agent option values stay consistent with the data


### Requirement: LoadCsv label column
The FILE loaders (loadcsv, loadjson, loadtext, loadexcel) SHALL offer
the label PAIR: `label` = the COLUMN NAME of a constant origin column,
`labelvalue` = an optional explicit VALUE (empty = the file-name stem).
Empty `label` keeps the table unchanged; a non-empty label appends ONE
constant string column on both publish paths, loaded columns keep their
names, and a label equal to the file name is refused with a captured
node warning that a proper re-label clears.

#### Scenario: Label column from a URL load

- **WHEN** a loader is configured with `label = altersgruppe` and loads
  `/data/…-65-jaehrige…csv`
- **THEN** every published row carries the loaded columns plus a string
  column `altersgruppe` whose value is the file-name stem of the loaded
  URL, on both the direct and the proxy path

#### Scenario: Label column from an upload

- **WHEN** the same label option is set and a file is uploaded instead
- **THEN** the column value is the uploaded file's name stem and the
  loaded columns are unchanged

#### Scenario: Empty label stays a no-op

- **WHEN** the label option is empty
- **THEN** the published DataFrame carries no additional column
  (today's behavior), and designs stored before this change load
  unchanged

#### Scenario: Loaded columns win on name conflicts

- **WHEN** the loaded CSV already carries a column named exactly like
  the label option text
- **THEN** the loaded columns pass through unchanged and the label
  column is skipped rather than overwriting data

#### Scenario: Stacked origin categories group downstream

- **WHEN** two loaders carry different labels and their frames are
  stacked with `addrows`
- **THEN** the stacked rows can be grouped by the label column (e.g.
  `aggvalues` with the label as `Group`), yielding the per-file totals
  side by side