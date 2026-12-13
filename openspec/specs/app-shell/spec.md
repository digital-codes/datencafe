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
