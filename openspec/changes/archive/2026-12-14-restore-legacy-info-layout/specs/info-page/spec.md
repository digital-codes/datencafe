# Spec Delta

# info-page Specification

## Purpose

Defines the presentation of the info/front page: how each rendered info item
(section of the info content) is laid out as a card so the page reads like the
legacy daten.cafe front page — centered card structure, image blocks with
attribution, dated and linked subtitles, and the clipped-with-expansion body
text.

## ADDED Requirements

### Requirement: Info items render as cards
Each info item SHALL render as a distinct card (visually separated card surface on the page background) with a single-column, vertically stacked layout: heading, image block, date/link line, body text.

#### Scenario: Card structure
- **WHEN** the info page is rendered with compiled info items
- **THEN** every item appears inside a card surface with centered content column and the heading of the item displayed as its title

#### Scenario: No horizontal cramming
- **WHEN** a card contains a heading, an image and a date/link subtitle
- **THEN** these elements stack vertically (the card title area is not a horizontal flex row mixing heading, image and subtitle)

### Requirement: Image block with attribution
The image block of an info item SHALL show the item's image centered inside a grey placeholder area, with its attribution text displayed under the image, and the image SHALL load from the compiled info dataset by the filename as stored on disk (no percent-encoding re-introduced by the content pipeline).

#### Scenario: Image presentation
- **WHEN** an info item with an image renders
- **THEN** the image sits centered in the grey image area with at most the legacy height cap, and the attribution (e.g. license/origin) appears directly below the image

#### Scenario: Encoded filename resolution
- **WHEN** an info item's image filename contains characters like commas or at-signs
- **THEN** the served URL matches the raw on-disk filename and the image loads (HTTP image response, not an HTML fallback) on the dev server and in the production deployment

### Requirement: Date and link line
The date of an info item and — when present — its external link SHALL be shown centered under the image block, before the body text.

#### Scenario: Subtitle line
- **WHEN** an info item has a date and a link
- **THEN** both are rendered centered between image block and body text, the link opening in a new tab

#### Scenario: Link-less item
- **WHEN** an info item has no link
- **THEN** only the date is rendered

### Requirement: Body text fully visible
The body text of an info item SHALL be shown in full (justified), without any collapsed-height clipping or hover-based expansion (owner decision 2026-12-14: the legacy hover-expand clip read as broken text and the pages carry little text).

#### Scenario: Full text
- **WHEN** an info item's body text renders
- **THEN** the complete text is visible without any hover or touch interaction

#### Scenario: No clipped leftovers
- **WHEN** the page is inspected
- **THEN** no card applies a fixed max-height or hover-dependent expansion to its body content
