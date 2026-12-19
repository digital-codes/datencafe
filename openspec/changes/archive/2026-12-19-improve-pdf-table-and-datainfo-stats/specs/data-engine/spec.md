# data-engine Delta

## ADDED Requirements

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
