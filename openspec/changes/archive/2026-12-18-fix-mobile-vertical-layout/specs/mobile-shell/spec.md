# Spec Delta

## ADDED Requirements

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
