# Spec Delta

## ADDED Requirements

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
