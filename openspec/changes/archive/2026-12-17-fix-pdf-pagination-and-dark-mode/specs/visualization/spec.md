# Spec Delta: visualization

## MODIFIED Requirements

### Requirement: Configurable chart templates
Chart, table and map tiles SHALL be driven by a declarative configuration
(per-tile config plus translation text), so that a new visualisation can be
added by configuration rather than new bespoke code, following the
`klimaDashboard` template pattern, and SHALL follow the app theme. The theme
applies to the tile content AND its container surfaces: chart, map and table
display panes SHALL take their background and text colours from the shared
theme tokens, so the themed chart (axes, labels, legend, tooltip) is never
painted onto a container of the opposite theme side.

#### Scenario: Add a tile by configuration
- **WHEN** a new chart or map tile is added
- **THEN** it is defined by a config file and its translations, without new chart-rendering code

#### Scenario: Themed visualisation
- **WHEN** the app theme switches between light and dark
- **THEN** the tiles adopt the matching chart theme

#### Scenario: Themed display containers
- **WHEN** a chart, table or map display is rendered in dark mode
- **THEN** its container pane, the table borders/header/footer styling and the
  empty-state text follow the active theme tokens instead of hardcoded light
  colours

#### Scenario: Table legible in dark mode
- **WHEN** a table display is rendered in dark mode
- **THEN** cell text, headers and borders are readable on the pane background
  (light text on dark surface)
