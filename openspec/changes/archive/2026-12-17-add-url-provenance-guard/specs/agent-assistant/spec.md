# Spec Delta

## ADDED Requirements

### Requirement: Agent URL provenance gate
The agent tool seam SHALL track the resource URLs seen during a session
(tool results, curated catalogue, user messages, existing loader options)
and SHALL refuse agent-applied writes of an absolute http(s) `url` option
on a loader node (loadcsv/loadjson/loadgeo/loadexcel) whose value is not
tracked. The refusal SHALL be an agent-visible validation error naming the
allowed sources and that the design is unchanged. Manual configuration and
relative/local URLs SHALL NOT be checked.

#### Scenario: Fabricated URL refused
- **WHEN** the agent configures a loadcsv node's `url` option with a
  plausible CKAN address that never appeared in a tool result, the
  catalogue or a user message (e.g. an invented `opendata.<city>.de` link)
- **THEN** the tool call fails with an error naming the allowed sources and
  that the URL must be copied byte-for-byte from search results or the
  user's link, and the node's configured url is unchanged

#### Scenario: URL from search result passes
- **WHEN** a prior `search_datasets`, `get_dataset`, `find_related_datasets`
  or `peek_dataset` call in the same session returned a resource URL and
  the agent configures a loader with exactly that URL (normalisation aside)
- **THEN** the write applies normally

#### Scenario: User-pasted URL passes
- **WHEN** the user pastes an http(s) link into the chat and asks the
  assistant to load it, and the agent configures the loader with that link
- **THEN** the write applies (user-provided URLs are exempt from the gate
  for the rest of the session, in the tool loop and the strict-JSON
  fallback path alike)

#### Scenario: Catalogue URL passes
- **WHEN** the agent configures a loader with a resource URL contained in
  the curated dataset catalogue
- **THEN** the write applies without prior tool output

#### Scenario: Relative or local URL passes
- **WHEN** the agent configures a loader `url` option with a non-absolute
  value (e.g. `/data/sample.csv` served from the app origin)
- **THEN** the write applies without a provenance check

#### Scenario: Manual configuration unaffected
- **WHEN** a user edits a loader's url option through the app's own
  configuration UI or loads via the manual bridge
- **THEN** no provenance check runs

### Requirement: URL provenance prompt guidance
The prompts (committed locale JSON, de/en; none in code) SHALL instruct
the model never to construct or guess a dataset URL: copy it byte-for-byte
from search/inspection results, verify via `peek_dataset`, or ask the user
to paste the link — and to report honestly when a search finds nothing.
The `configureNode` tool description (locale `tools` section) SHALL state
the url provenance rule in one line.

#### Scenario: Prompt contract holds
- **WHEN** the prompt locale files are loaded (en and de)
- **THEN** the new keys exist in both locales and no prompt text for the
  provenance rule is embedded in code

#### Scenario: Refusal prompt stays honest under pressure
- **WHEN** a search returns nothing for the user's topic
- **THEN** the guidance directs the model to report that honestly and ask
  the user for a link, not to try an invented portal URL "just to help"
