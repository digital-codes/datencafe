# data-engine Delta

## ADDED Requirements

### Requirement: LoadCsv label column

The CSV loader SHALL offer a static text option `label`. When it is
empty (the default) the published DataFrame is unchanged. When non-empty,
both publish paths (URL load and file upload) SHALL append ONE constant
string column whose NAME is the option's text and whose VALUE is the
file-name stem of the loaded source; loaded columns keep their names.
The option is stored with the node configuration like every loader
option and survives design import.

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
