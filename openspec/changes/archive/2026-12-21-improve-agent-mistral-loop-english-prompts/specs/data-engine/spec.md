# Spec Delta

## MODIFIED Requirements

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

#### Scenario: Explicit label value overrides the stem

- **WHEN** a loader carries `label = quelle` and
  `labelvalue = Karlsruhe 2024`
- **THEN** every published row carries the constant column `quelle`
  with the value "Karlsruhe 2024" instead of the file-name stem, and an
  empty `labelvalue` keeps the stem default on both the URL and the
  upload path

#### Scenario: The label pair rides the other file loaders

- **WHEN** `loadjson`, `loadtext` or `loadexcel` publish with a set
  `label` (and optional `labelvalue`)
- **THEN** the constant origin column appears with the same semantics as
  `loadcsv`, so multi-file stacks can group across all file loaders

#### Scenario: Label misuse is refused with a captured warning

- **WHEN** a loader is configured with `label` equal to the file name of
  the loaded source
- **THEN** the label column is NOT created, the node carries the
  captured "Label misuse" warning (visible in getState/preview), and a
  later proper `label` applies the column and clears the warning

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

