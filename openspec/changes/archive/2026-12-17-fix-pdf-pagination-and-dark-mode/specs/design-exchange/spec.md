# Spec Delta: design-exchange

## ADDED Requirements

### Requirement: Story metadata stored as scalars
The story metadata kept in the design document SHALL store category and tag
values as scalar strings. Selection controls that expose structured option
values (label + value objects) SHALL be normalised to their scalar value on
save, so exported design documents contain plain strings. Import SHALL be
tolerant of documents produced before this change: object-shaped category/tag
values SHALL be normalised to their scalar value on load instead of leaking
into story metadata, export or print.

#### Scenario: Export contains scalar metadata
- **WHEN** a story category and tags were picked from selection options and
  the design is exported as JSON
- **THEN** `story.category` is a string and `story.tags` is a list of strings
  — no option objects appear in the document

#### Scenario: Import of legacy object-shaped metadata
- **WHEN** a design document with object-shaped (label + value) category or
  tag values is imported
- **THEN** the story metadata holds the scalar values and the print and story
  views display the label text
