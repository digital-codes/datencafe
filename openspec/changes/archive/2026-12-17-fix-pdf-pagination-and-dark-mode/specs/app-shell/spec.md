# Spec Delta: app-shell

## ADDED Requirements

### Requirement: Story PDF paginates the complete document
The story print view SHALL paginate as a normal flowing document: every fixed-
height or scroll-clipping shell ancestor (page host, workspace panes, app
root) SHALL be reset for print media, so the browser produces as many A4 pages
as the content needs. All sections of the generated story document SHALL be
printed — story text, the full Assistenz-Protokoll, resource information, the
Workflow overview image and one section per Display node.

#### Scenario: Multi-session story print
- **WHEN** the user opens the print view of a story with a long protocol and
  displays (content exceeding one A4 page)
- **THEN** the browser print output contains multiple pages and every document
  section (protocol, resource information, Workflow, each Display) appears

#### Scenario: No clipping at the first page boundary
- **WHEN** the printed content is longer than one page
- **THEN** content continues on the following pages instead of being cut off
  (the previous single-page PDF with sections missing after page one cannot
  recur)

### Requirement: Story PDF renders clean metadata and formatted protocol
The story print view SHALL render story metadata as clean text: category and
tags as scalar strings, with no structural values leaked into the print (no
`[object Object]`, no `undefined`), and empty metadata values SHALL print as
empty or a dash, never as a runtime object/string representation. Assistant
replies in the protocol SHALL be rendered as formatted text (markdown syntax
such as bold and bullets becomes formatting), not as raw markdown markers.

#### Scenario: Metadata with option values
- **WHEN** a story was edited with selection controls whose stored value is a
  structured option (label + value)
- **THEN** the printed Category and Tags lines show the selected label text
  only

#### Scenario: Formatted assistant reply
- **WHEN** an assistant reply in the protocol contains markdown formatting
  (bold markers, list items)
- **THEN** the printed protocol shows the formatted text, not the raw `**`
  or `-` syntax

### Requirement: Canvas toolbar fits all viewport widths
The workflow canvas toolbar (desktop and small-screen variant) SHALL fit within
the available width on every supported viewport: all tool icons SHALL remain
fully visible and tappable on narrow (mobile) screens, with icon size, button
padding and inter-icon spacing scaled down so no icon is clipped or overflows,
including at the smallest supported width (~320 px).

#### Scenario: Toolbar on a small phone
- **WHEN** the workspace is opened on a ~320–360 px wide viewport
- **THEN** every toolbar icon of the small-screen toolbar is fully visible,
  reachable and not clipped by the canvas edge or neighbouring elements

#### Scenario: Toolbar spacing scales with viewport
- **WHEN** the viewport width shrinks across supported breakpoints
- **THEN** the toolbar's icon size, button padding and gaps shrink accordingly
  rather than icons disappearing or overflowing

### Requirement: Dark mode covers all always-visible panes
Dark mode SHALL cover every element that is visible without user interaction:
the workspace flow canvas and its small-screen toolbar, the display pane
containers (chart, table, map areas), the data table text/borders/header, the
work-page section headlines and the mobile flow pane, info-page card
surfaces, and the agent pane drawer surfaces that are always mounted
(filter chip strip, facet filter chips, message bubbles). These elements
SHALL adopt the active theme via the shared theme tokens instead of hardcoded
light colors; theme tokens referenced by components (including raised-surface
and accent tokens) SHALL exist for both modes. Charts and tables SHALL remain
legible in dark mode (chart/axis text and container background always from the
same theme side). Dialogs and popovers MAY keep light styling if dark support
is complicated (owner decision 2026-12-17).

#### Scenario: Dark workspace is dark
- **WHEN** the user switches the app to dark mode on the workspace page
- **THEN** the flow canvas, display pane containers, headlines, the mobile
  flow pane, both canvas toolbar variants and the agent pane drawer use dark
  backgrounds with light text — no large white panes remain, on desktop and
  mobile alike

#### Scenario: Filter chips legible in dark mode
- **WHEN** the agent pane shows the facet filter chips in dark mode
- **THEN** the chip strip is a dark raised surface and chip text, labels,
  borders and the active-chip fill stay readable (no light-on-light strip)

#### Scenario: Charts legible in dark mode
- **WHEN** a chart or table display is mounted in dark mode
- **THEN** the chart text and the surrounding pane background come from the
  same theme (light text on dark surface or dark text on light surface), so
  labels are readable

#### Scenario: Print stays light in dark mode
- **WHEN** the user exports the story PDF while dark mode is active
- **THEN** the printed document uses the light palette (white page, dark
  text, light-palette workflow image) regardless of the app theme
