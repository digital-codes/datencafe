# dataset-search Delta

## ADDED Requirements

### Requirement: Dataset detail lists every resource

The `get_dataset` answer SHALL list the parent dataset's data resources
completely — the bound for the distributions list is 25 entries (every
real multi-file dataset, e.g. the Karlsruhe age-group CSV family, fits
under it) — never a truncated sample that hides later files from the
planning stage. Each entry carries title, format and URL; the urls stay
registered as known provenance so the loaders the plan proposes pass
the provenance gate.

#### Scenario: A multi-file dataset lists all of its resources
- **WHEN** a dataset carries 12 downloadable CSV resources
- **THEN** `get_dataset` answers with all 12 distributions (title,
  format, url), not a truncated prefix

#### Scenario: The bound stays visible for oversized datasets
- **WHEN** a dataset carries more than 25 downloadable resources
- **THEN** the answer carries the first 25 entries in dataset order
  (bounded response surface, planning still deterministic within the
  bound)
