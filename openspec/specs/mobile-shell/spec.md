# mobile-shell Specification

## Purpose

Defines how the datencafe web app reaches phones and tablets — as an
installable PWA from the same Vite pipeline, replacing the retired native
Capacitor packaging (owner decision 2026-12-13: native android/ios targets
dropped; Capacitor never imported at run time).

## Requirements

### Requirement: Installable PWA
The application SHALL be an installable PWA: a valid web app manifest with
icons, an offline-capable service worker for the app shell, and install
metadata (theme color) — all served from the same Vite build as the plain
web app.

#### Scenario: Manifest present
- **WHEN** the production build is inspected
- **THEN** it ships a valid web app manifest linked from index.html with at least one maskable icon

#### Scenario: Offline shell
- **WHEN** the service worker is registered and the network drops
- **THEN** the app shell loads from cache; data/content requests fall back to the network (or fail gracefully for cross-origin datasets)

#### Scenario: Install
- **WHEN** a user opens the app in a mobile browser
- **THEN** the app can be added to the home screen and starts full-screen with the themed status bar

### Requirement: Web-equivalent behavior on mobile
The installed PWA SHALL behave like the browser app: file-pick dataset
import, glyph/emoji rendering and the session model (state is session-scoped;
a reload wipes the canvas/journal by design) stay exactly as in the browser.

#### Scenario: File import in the PWA
- **WHEN** the user picks a dataset file inside the installed app
- **THEN** the file is read and processed the same way as in the browser

#### Scenario: Background and resume
- **WHEN** the installed app is backgrounded and re-opened without being killed
- **THEN** the running session continues unchanged

### Requirement: Popover panels fit the viewport on narrow portrait screens
On viewports narrower than 769px (portrait phones), every popover panel of the
canvas workspace (node config, ctx menu, input selection, dataset import,
toolbar-hosted panels) SHALL open fully inside the viewport: no horizontal
clipping, content capped to the visible viewport height with inner scrolling
when taller, and inner select option lists rendered fully within the viewport.
Popover panels keep their light theme unchanged.

#### Scenario: Node config panel near the right edge
- **GIVEN** a portrait 375x667 viewport
- **WHEN** a node config popover (e.g. barplot settings) is opened from a node on
  the canvas
- **THEN** the whole panel, its title and its close control are visible inside the
  viewport — the panel is shifted/flipped or sized down instead of running past
  the right edge

#### Scenario: Large panel with many options
- **GIVEN** a portrait 375x667 viewport
- **WHEN** a processing element popover with many options is opened (panel taller
  than the visible viewport area)
- **THEN** the panel caps at the visible viewport height, scrolls internally, and
  every option control including the close button is reachable — options are not
  silently clipped

#### Scenario: Inner select option list
- **GIVEN** a portrait 375x667 viewport and an open config popover near the
  viewport bottom
- **WHEN** its inner select (e.g. X-Axis column list) opens
- **THEN** the option list stays fully within the visible viewport (flips above
  or adjusts placement instead of spilling over the viewport bottom)

#### Scenario: Small viewport width floor
- **GIVEN** a portrait 320px viewport
- **WHEN** any popover panel is opened
- **THEN** the panel width adapts to the viewport (viewport-relative cap) with
  content intact

#### Scenario: Desktop layout unchanged
- **GIVEN** a viewport of 769px width or wider
- **WHEN** popovers are opened
- **THEN** panel sizing and placement behave as before this change (existing
  min-widths and bottom-start placement preserved)

### Requirement: Small-portrait canvas toolbar fits
On viewports narrower than 769px (portrait phones), the small-screen canvas
toolbar SHALL show all its action icons (tooltips, settings, zoom fit, story,
pdf, screenshot, clear flow, download, upload, new node) fully visible and
tappable in portrait mode at 320–375px viewport widths, including on browsers
without flex-gap support (iOS 14 Safari).

#### Scenario: Toolbar at 375x667 portrait
- **GIVEN** a portrait 375x667 viewport
- **WHEN** the workspace canvas is displayed
- **THEN** all ten toolbar icons are fully visible within the viewport and each
  is tappable (none clipped past the right edge)

#### Scenario: Toolbar at 320px portrait
- **GIVEN** a portrait 320px viewport
- **WHEN** the workspace canvas is displayed
- **THEN** all ten toolbar icons remain visible and tappable

#### Scenario: Desktop toolbar unchanged
- **GIVEN** a viewport of 769px width or wider
- **WHEN** the workspace canvas is displayed
- **THEN** the full-size toolbar renders as before this change

### Requirement: Node picker shows class names at every width
The canvas node picker (node add and node selection lists) SHALL render the
localized short class name next to each class tile at every viewport width,
including phone-portrait widths below 576px. The longer class info line MAY
stay hidden on narrow screens.

#### Scenario: Phone-portrait picker
- **GIVEN** a 375x667 viewport
- **WHEN** the node picker is opened from the canvas toolbar
- **THEN** every class row shows its short localized name alongside the icon tile

#### Scenario: Desktop unchanged
- **GIVEN** a viewport of 576px width or wider
- **WHEN** the node picker is opened
- **THEN** name and info render as before this change
