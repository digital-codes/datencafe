# Spec Delta — visualization

## ADDED Requirements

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
