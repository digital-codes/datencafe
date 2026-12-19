# app-shell Specification

## Purpose

Defines the application shell of datencafe: how the single-page app is built,
routed, themed and internationalised so that the educational workflows can be
presented consistently on desktop and mobile browsers.

## Requirements

### Requirement: Modern build toolchain
The application SHALL be built with a modern Vite-based toolchain and Vue 3,
replacing the legacy Vue CLI/webpack build, and SHALL run as a static site with
no mandatory server component.

#### Scenario: Static build
- **WHEN** the production build is produced
- **THEN** it emits static HTML/CSS/JS assets that load and run without a backend

#### Scenario: Development server
- **WHEN** a developer starts the dev server
- **THEN** the app serves with hot module replacement and reports no Vue CLI dependency

### Requirement: UI framework replacement
The UI SHALL be composed from the Vuestic UI component library instead of the
Ionic component kit, following the mpyctlapp reference stack, while preserving
all current screens and their functionality.

#### Scenario: Legacy component removed
- **WHEN** the app is inspected for Ionic usage
- **THEN** no `@ionic/*` runtime import remains in the source

#### Scenario: Screens preserved
- **WHEN** the user navigates to info, data, instructions, stories, login, workspace, advanced and print views
- **THEN** each view renders the same user-facing functionality as before

### Requirement: Routing and layout
The application SHALL provide client-side routing for all existing views and a
responsive layout that adapts between narrow (mobile) and wide (desktop)
viewports.

#### Scenario: Narrow viewport
- **WHEN** the viewport width is at or below the mobile breakpoint
- **THEN** the layout presents a compact toolbar/menu and the canvas resizes to the available height

#### Scenario: Deep link
- **WHEN** a user opens a direct URL to a known route
- **THEN** the corresponding view loads without a full server round trip

### Requirement: Theming and internationalisation
The application SHALL support light/dark theming and German/English
localisation, with the user's choice persisted across sessions.

#### Scenario: Language switch
- **WHEN** the user switches language
- **THEN** all user-facing text updates and the choice is retained after reload

#### Scenario: Theme switch
- **WHEN** the user switches between light and dark mode
- **THEN** the whole shell adopts the selected theme and the choice is retained after reload

### Requirement: Dependency minimisation
The application SHALL keep third-party runtime dependencies to a minimum and
SHALL prefer in-house companion libraries, with all versions pinned.

#### Scenario: Dependency review
- **WHEN** the runtime dependency manifest is reviewed
- **THEN** the removed heavy libraries (Ionic, cytoscape, danfojs, SheetJS xlsx) are absent and remaining versions are pinned

### Requirement: Main menu closed by default and toggled per viewport
The main navigation menu SHALL be hidden on every viewport until the user opens it: the hamburger button toggles an overlay drawer that slides in above the page content, a backdrop closes it, and completing a navigation closes it. The layout SHALL NOT reserve a permanently visible menu column on desktop viewports.

#### Scenario: Desktop default state
- **WHEN** the app is loaded on a wide (desktop) viewport
- **THEN** no menu column is visible and the page content spans the full width below the title bar

#### Scenario: Drawer toggle on desktop
- **WHEN** the hamburger button is activated on a wide viewport
- **THEN** the menu drawer slides in as an overlay above the page content with a backdrop, and activating the hamburger again (or the backdrop) closes it

#### Scenario: Drawer closes on navigation
- **WHEN** a menu item inside the open drawer is selected on any viewport
- **THEN** the router navigates and the drawer closes afterwards

#### Scenario: Mobile parity kept
- **WHEN** the viewport is at or below the mobile breakpoint
- **THEN** the drawer behaves as before (slide-in overlay with backdrop) and additionally the drawer is closed on initial load

### Requirement: Language selector affordance in the title bar
The title bar action group SHALL present, between the dark-mode toggle and the user account control, a language control that includes a globe/language icon directly associated with the compact language selector (order: theme toggle → globe icon + language selector → user icon).

#### Scenario: Action group composition
- **WHEN** the title bar is rendered on any viewport
- **THEN** the language selection is recognisable as a language control by an accompanying globe/language icon, and the selector remains compact (sized to its locale text, not a default-width input)

#### Scenario: Icon follows theme
- **WHEN** the color mode changes between light and dark
- **THEN** the globe icon remains legible in both modes

### Requirement: Printable story carries the full agent protocol
The printable story (PDF/HTML round trip) SHALL render the complete
Assistenz-Protokoll as Du/Assistenz pairs — every recorded user query AND
the assistant's full textual reply — instead of a task-only list, and the
reply text kept in the story SHALL be long enough to hold the assistant's
real summaries (no mid-sentence clipping of normal weekly-report replies).

#### Scenario: Full protocol in the PDF
- **WHEN** the user exports the story to PDF after an assistant session
  (assessment + build + final summary)
- **THEN** the printed protocol section contains each user message and the
  complete assistant replies, not just two task lines

#### Scenario: Replies sized for real summaries
- **WHEN** the assistant's final textual summary exceeds the old reply bound
  (e.g. a multi-paragraph weekly report)
- **THEN** the story keeps the text in full (bounded at a size that holds
  such summaries) and the print renders it without clipping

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

### Requirement: Story PDF styles table display sections
The story print view SHALL render canvas-less display nodes (data tables)
within the Display sections as styled tables consistent with the document's
overall look — visible cell borders, a visually distinct header row, padded
cells and readable spacing — instead of an unstyled, borderless text block.
The printed table SHALL use the light palette regardless of the app theme and
SHALL keep the existing 10-row clip and its note.

#### Scenario: Table display prints as a styled table
- **WHEN** the user exports a story whose Display sections include a table
  display node (e.g. a TablePlot/Datenbeschreibung table)
- **THEN** the printed table shows cell borders, a distinct header row and
  padded, aligned cells matching the styling of the on-screen table view

#### Scenario: Table styling does not leak into the app shell
- **WHEN** the story print view is rendered
- **THEN** the added table styling applies to the print document (print page
  context) and does not alter the on-screen table display behaviour already
  defined by the visualization capability

#### Scenario: Clipped table keeps its note
- **WHEN** a table display has more than 10 data rows at print time
- **THEN** the printed table is clipped to the first 10 rows and the clip
  note ("Tabelle auf die ersten 10 Zeilen gekuerzt.") is printed beneath it

### Requirement: Dev hot replacement resets the workspace
During development, a hot module replacement touching the workspace subtree
(work view, flow component, node/service modules they import) SHALL reset
the design netlist and both workspace panes — the flow pane and the display
pane SHALL come back free of stale node state and orphaned visuals, and the
netlist stored before the update SHALL not be carried into the reloaded
workspace. This requirement applies to the dev server only and does not
constrain production behaviour.

#### Scenario: Hot update of a workspace module
- **WHEN** a module of the workspace subtree is edited while the dev server
  is running and the workspace holds a designed flow with displays
- **THEN** the workspace resets cleanly: the design netlist is cleared and
  both panes remount without leftover plot/table containers from the
  previous state

#### Scenario: Netlist state does not survive hot updates
- **WHEN** a hot update of a workspace module occurs
- **THEN** the stored node outputs/design netlist from before the update are
  not carried into the reloaded workspace (no silent stale-data displays)
