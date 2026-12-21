# Spec Delta

## MODIFIED Requirements

### Requirement: Chart rendering with ECharts
Plot nodes SHALL render using Apache ECharts, replacing Plotly, and SHALL
support at least line, bar, scatter, histogram and the mirrored pyramid
chart driven by the node's input DataFrame.

#### Scenario: Render a plot
- **WHEN** a plot node receives a DataFrame and a column mapping
- **THEN** the corresponding ECharts chart is drawn in the node's display area

#### Scenario: Update on data change
- **WHEN** the input DataFrame changes
- **THEN** the chart updates to reflect the new data without a full page reload

#### Scenario: Legacy renderer removed
- **WHEN** the runtime dependency manifest is reviewed
- **THEN** `plotly.js-dist-min` is absent and ECharts is used instead

#### Scenario: Mirrored pyramid renders from one data column pair
- **WHEN** a pyramid node is fed a frame with one category column and two
  numeric columns (e.g. age groups with male/female totals)
- **THEN** the chart renders one category row per group with the RIGHT
  series positive and the LEFT series negated (both bars grow from the
  central axis), the category axis carries the first row on top, and the
  axis value labels stay hidden
