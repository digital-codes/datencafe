# Spec Delta

## ADDED Requirements

### Requirement: Dataset discovery lock

Accepted search results SHALL become a harness run contract: the
discovery stage ends with a dataset selection card whose lock chip
stores the resource set; while locked, discovery searches are refused
honestly and the dataset detail is served from the locked envelope;
the plan-coverage gate binds to the locked urls; the user can discard
or replace the lock at any time. Discovery locking never writes the
design.

#### Scenario: Selection card after discovery
- **WHEN** the discovery stage has answered (a search that found the
  dataset and the per-dataset detail with its resources)
- **THEN** the model presents ONE selection card naming the dataset
  (title + portal) with one line per resource (the dataset-envelope
  lines) and ends its turn without loaders or a plan card in that turn

#### Scenario: Lock chip stores the run contract
- **WHEN** the user presses the lock chip on the selection card
- **THEN** the harness stores the dataset's resource urls as the
  locked run contract, the pane shows the locked dataset compactly
  (title + resource count) with a discard control, and the kept
  conversation continues into the build planning

#### Scenario: Unauthorized re-search refused
- **WHEN** the model calls search_datasets while a dataset is locked
  and the newest user message does not instruct a re-search
- **THEN** the call is refused with a short note naming the locked
  dataset and the unlock paths (discard control or an explicit
  re-search request), and no upstream search query is spent

#### Scenario: User-instructed re-search unlocks
- **WHEN** the user asks to search again or for a different dataset
  (chat phrase or the card seed)
- **THEN** the harness clears the lock before the run so the search
  executes and a new selection card can replace the old lock

#### Scenario: Detail served from the locked envelope
- **WHEN** the model calls get_dataset for the locked dataset while
  the lock stands
- **THEN** the answer is served from the cached locked envelope
  (identical numeric-page resource lines, marked as cached) instead of
  re-querying the backend, so re-contract reads stay byte-stable and
  eviction-proof

#### Scenario: Coverage binds to the locked resource set
- **WHEN** the user asks for all of the locked dataset's files/groups
- **THEN** the plan must contain ONE loader step per locked resource
  (zero gaps); gapped plans get the bounded re-plan teaching and the
  exhausted budget ends the run honestly, sourcing the missing lines
  from the lock rather than a fresh detail query

#### Scenario: Subset picks stay unforced
- **WHEN** the user narrows the build to fewer locked resources (e.g.
  only two school types)
- **THEN** no full-coverage gate blocks the plan; the narrowed build
  proceeds like any other build and the lock stays in force for
  further discovery refusals

#### Scenario: Discard or replace the lock
- **WHEN** the user discards the locked dataset (pane control) or a
  new selection card is locked
- **THEN** the previous lock clears without touching the design, and
  discovery is available again in the next run

#### Scenario: Lock rides the pane session
- **WHEN** the agent pane session resets (clearFlow, design import)
- **THEN** the dataset lock clears with the rest of the session state,
  so a fresh pipeline starts without a stale run contract
