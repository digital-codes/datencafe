# visualization Specification

## Purpose

Defines how datencafe visualises data — chart, table and map nodes and their
image export — so that learners can turn data flows into readable plots, maps
and tables and take the result away as an image.

## Requirements

### Requirement: Chart rendering with ECharts
Plot nodes SHALL render using Apache ECharts, replacing Plotly, and SHALL
support at least line, bar, scatter and histogram charts driven by the node's
input DataFrame.

#### Scenario: Render a plot
- **WHEN** a plot node receives a DataFrame and a column mapping
- **THEN** the corresponding ECharts chart is drawn in the node's display area

#### Scenario: Update on data change
- **WHEN** the input DataFrame changes
- **THEN** the chart updates to reflect the new data without a full page reload

#### Scenario: Legacy renderer removed
- **WHEN** the runtime dependency manifest is reviewed
- **THEN** `plotly.js-dist-min` is absent and ECharts is used instead

### Requirement: Canvas renderer
Charts SHALL be rendered using the ECharts canvas renderer so that raster image
export is possible in all supported browsers, including mobile WebViews.

#### Scenario: Canvas backend
- **WHEN** a chart is initialised
- **THEN** it uses the canvas renderer (not SVG)

### Requirement: Chart image export
The application SHALL allow exporting a chart as a raster image, produced from
the ECharts canvas renderer, without requiring a server.

#### Scenario: Export chart as PNG
- **WHEN** the user requests an image of a chart
- **THEN** a PNG of the current chart is produced client-side and offered for download

#### Scenario: Export after update
- **WHEN** the underlying data has changed since the last render
- **THEN** the exported image reflects the current (re-rendered) chart

### Requirement: Table view of data
The application SHALL provide a tabular view of a node's data in addition to the
chart view.

#### Scenario: Show table
- **WHEN** the user opens the table view of a node with data
- **THEN** the rows and columns of that node's DataFrame are shown

#### Scenario: Empty node
- **WHEN** the node has produced no data yet
- **THEN** the view shows an empty state rather than an error

### Requirement: Map rendering with a mapping library
The map node SHALL render with a mapping library (Leaflet) using raster tile
layers, instead of ECharts, which cannot render raster-tile basemaps. GeoJSON
points, lines and polygons from the node's input SHALL be drawn over the base map.

#### Scenario: Render GeoJSON
- **WHEN** a map node receives a GeoJSON FeatureCollection
- **THEN** its points, lines and polygons are drawn on a raster-tile base map

#### Scenario: Tile source
- **WHEN** the map initialises
- **THEN** it uses a configurable raster tile source (public tiles, or the tile proxy when logged in)

#### Scenario: Map image export
- **WHEN** the user exports a map as an image
- **THEN** a composited raster image of the map (base tiles + overlay) is produced client-side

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

### Requirement: Word cloud display
The application SHALL provide a word cloud display node that renders an input
word/count DataFrame in the node's display pane, drawn as text on a canvas
filling the pane's rectangular area (no shape masks), with word size scaled
by count relative to the largest count. Rendering SHALL use the MIT-licensed
wordcloud2.js code (Tim Chien) vendored locally — third-party code only with
its license/copyright attribution kept, introducing no new npm dependency.

#### Scenario: Rectangular render
- **WHEN** a word cloud node receives a word/count DataFrame
- **THEN** a word cloud is drawn on a canvas filling the rectangular display area, with higher-count words rendered larger and frequent words placed near the centre

#### Scenario: Update on data change
- **WHEN** the upstream word/count data is republished
- **THEN** the word cloud re-renders from the new data without a page reload

#### Scenario: Empty state
- **WHEN** the node has no data yet or receives an empty frame
- **THEN** the display pane shows an empty state rather than an error

#### Scenario: Umlauts in the cloud
- **WHEN** the word list contains words with diacritics (ä, ö, ü, …)
- **THEN** the words are drawn with their diacritics intact

#### Scenario: Licensed code vendored
- **WHEN** the dependency manifest and vendored file are reviewed
- **THEN** no `wordcloud` npm package is added, the vendored module carries its MIT license/copyright notice, and the credits are stated in the README

### Requirement: Word cloud image export
The word cloud display node SHALL support raster image export like the other
display nodes: a PNG of the current cloud is produced client-side from the
rendered canvas.

#### Scenario: Export word cloud PNG
- **WHEN** the user requests an image export of a rendered word cloud tile
- **THEN** a PNG of the current cloud is produced from the canvas and offered for download

#### Scenario: Export after update
- **WHEN** the underlying word/count data has changed since the last render
- **THEN** the exported image reflects the current re-rendered cloud
