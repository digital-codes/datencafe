# Spec Delta

## ADDED Requirements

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
