# Spec Delta

## MODIFIED Requirements

### Requirement: Dataset detail lists every resource

The `get_dataset` answer SHALL present the parent dataset's data
resources in a compact generic contract supporting ANY resource count:
one line per resource (title, format, url), bounded by COUNT per numeric
page (never truncated mid-text), stating the total and the page window,
with a numeric offset for later pages in dataset order. Every served url
stays registered provenance; no resource count is quoted verbatim in
descriptions, prompts or harness messages.

#### Scenario: A multi-file dataset lists all of its resources
- **WHEN** a dataset carries 12 downloadable CSV resources and the default
  page size is at least 12
- **THEN** `get_dataset` answers with all 12 (title, format, url), each
  line complete (no mid-URL cut)

#### Scenario: The bound stays visible for oversized datasets
- **WHEN** a dataset carries more resources than the page's numeric bound
- **THEN** the answer carries the bound's entries COMPLETE plus the total
  resource count and the applied page window (bounded response surface,
  planning deterministic within the bound)

#### Scenario: Oversized datasets paginate instead of truncating
- **WHEN** a follow-up call uses the next numeric page offset
- **THEN** the answer lists the remaining resources in dataset order with
  the same compact line shape

#### Scenario: Compact envelope shape
- **WHEN** the resource list is served to the model (tool result or
  harness re-present line)
- **THEN** each resource is one compact line (title, format, url) with
  the same content on every page, and no prose narration extends the
  payload

#### Scenario: Page entries pass the provenance gate
- **WHEN** the model plans a loader for a resource that appeared on a
  later page
- **THEN** the url is a known provenance the same way first-page
  resources are
