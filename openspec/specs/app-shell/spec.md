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
