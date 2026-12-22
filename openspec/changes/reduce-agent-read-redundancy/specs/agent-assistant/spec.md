# Spec Delta

## MODIFIED Requirements

### Requirement: Operation history and revert

The application SHALL keep the journal as the history of assistant-
applied and manual changes within the session (toolbar undo preserved),
and the ASSISTANT surface SHALL handle reverts through precise removals:
the assistant operates removeNode/removeEdge by id or exact node name
and configureNode for option fixes — the assistant-side bounded revert
tool is retired, and the state answer carries no journal entries.

#### Scenario: Revert via chat
- **WHEN** the user asks in chat to revert or remove applied steps
- **THEN** the assistant plans or executes precise removals
  (removeNode/removeEdge/configureNode referencing real ids/names from
  the state anchor), each write traced and journalled with undo preserved

#### Scenario: Revert is bounded and honest
- **WHEN** a removal targets more nodes than exist or an id is dangling
- **THEN** the executor/validation refuses the whole action before the
  first write and names the offending reference

#### Scenario: Revert gated like a write
- **WHEN** the assistant issues removals without an approved plan during
  a plan presentation
- **THEN** they are gated like every other write (single direct op or
  plan card)

#### Scenario: Journal stays app-level
- **WHEN** the user uses the toolbar undo or an executor runs
- **THEN** the journal records and reverses as before; the model-facing
  state answer carries no journal entries

#### Scenario: Reverted state is re-read
- **WHEN** a removal plan or a toolbar undo is applied
- **THEN** the next assistant request receives the fresh design state
  (ids/nodes), so the assistant cannot operate on the removed nodes

#### Scenario: Modify a feature
- **WHEN** the user asks the assistant to change a part it built earlier
- **THEN** the assistant plans the modification against the current
  design state (the state anchor + getState) and applies it like any
  build

### Requirement: Small-model run discipline

The agent loop SHALL keep every run protocol-conformant and honest for
small models, enforced client-side: a bounded per-turn tool-call salvo,
a per-run store-read budget with cached per-class contracts, the strict
read-repeat and loop guards, honest stops and pauses, and compact
generic harness messages.

#### Scenario: Tool salvo capped
- **WHEN** a model turn carries write calls, or more read calls than the
  configured per-turn read cap
- **THEN** un-executed calls are refused with the actionable skip note
  while all calls within the cap execute and are traced, and the wire
  keeps one response per issued call id

#### Scenario: Unchanged-design store reads refused
- **WHEN** the model re-issues getState or getPreview without an
  intermediate design write after the configured per-run budget
- **THEN** the call is refused with a short note stating the design is
  unchanged since the last read, the run continues, and the budget
  resets on the next successful write

#### Scenario: Per-class contract fetched once
- **WHEN** the model calls getCatalog with a classid whose full contract
  was already served earlier in the run
- **THEN** the call is refused with a short note pointing at the
  existing contract in the history, without re-answering the fn: text

#### Scenario: Read budget resets after a write
- **WHEN** a write tool executes successfully
- **THEN** the unchanged-design read counter resets, so reads that
  verify the change execute normally

#### Scenario: User modifications refresh the model state
- **WHEN** the user edits the canvas asynchronously while the pane is
  signed in (add/remove/configure by hand)
- **THEN** the harness detects the design delta before the next model
  turn, injects ONE fresh slim state snapshot into the wire, and resets
  the unchanged-design read counter

#### Scenario: A write tool executes successfully (counter reset)
- **WHEN** a write tool executes successfully
- **THEN** the unchanged-design read counter resets, so post-change
  reads execute normally

#### Scenario: Deterministic-read repeat refused
- **WHEN** the model repeats a deterministic read with unchanged
  arguments
- **THEN** the duplicate call is refused with an honest note instead of
  consuming more of the run

#### Scenario: Consecutive tool errors stop the run
- **WHEN** tool calls fail in consecutive turns beyond the configured
  limit
- **THEN** the run stops with an honest failure message instead of
  looping on

#### Scenario: Backend failure wrapper pauses cleanly
- **WHEN** the backend answers HTTP 200 with a wrapped failure text or
  the relay reports busy/timeout after its bounded retry
- **THEN** the run pauses with the locale busy note and the failure text
  never enters the conversation history

#### Scenario: User stop
- **WHEN** the user presses stop while the agent runs
- **THEN** the in-flight request is aborted, the run ends with the
  locale stop note and the design is unchanged

#### Scenario: Fenced or prose-wrapped envelope extracted
- **WHEN** the model wraps a plan card or strict-JSON action in a
  markdown fence or embeds it in surrounding prose
- **THEN** the JSON is extracted and the card renders or the action
  executes like the clean envelope

#### Scenario: Build stage rides the wire
- **WHEN** the user approves the plan card
- **THEN** the requests of the build run carry the build-stage
  instruction in the system content

#### Scenario: Recap card during an approved build
- **WHEN** the model re-presents a plan card after the chip approval
- **THEN** the run treats it as a recap and continues executing the
  remaining steps instead of halting

#### Scenario: Typed text is not an approval
- **WHEN** the user types a confirmation (e.g. "ok") without clicking
  the plan-card chip
- **THEN** no write is unlocked and a write attempt is refused while the
  plan stays pending

#### Scenario: Recipe autosurfaced
- **WHEN** a trigger node (e.g. the dataset-descriptor node) is added
- **THEN** its matching recipe is pushed as a hidden context message
  without requiring a model tool call

#### Scenario: Unknown tool call names the registered tools
- **WHEN** the model issues a call whose name is not registered
- **THEN** the tool result is an English error naming the registered
  tool names, and the run continues so the model can self-correct

#### Scenario: Text-only fallback states its limits
- **WHEN** the client falls back to text-only turns (tools detached)
- **THEN** the wire carries a short English system note that tools are
  unavailable in this turn, and the run ends the fallback honestly

#### Scenario: Harness messages are compact and generic
- **WHEN** a coverage or plan gate re-presents resources to the model
- **THEN** the message reuses the dataset envelope lines and never
  quotes a configured bound as a verbatim count

### Requirement: Bounded context and budget

The assistant SHALL operate with a bounded read context (at most five
preview rows per node, a compact catalog digest) and SHALL bound each
run with a conservative step/token cap, reporting gracefully when a cap
stops a run. The state answer is model-facing slim (empty arrays and
display strings omitted, bounded journal tail); history eviction stays
ACTIVE in read-heavy runs so stale tool payloads never ride every later
request; tool results are never truncated mid-text.

#### Scenario: Bounded preview
- **WHEN** the assistant reads node data
- **THEN** it receives at most five rows per node and a compact
  catalogue digest

#### Scenario: State answer omits non-model-facing weight
- **WHEN** a node carries no stored data or signals, or an option has
  the standard ui metadata only
- **THEN** the getState answer omits the empty signal/spec arrays and
  the per-option label/type display strings, keeps every option id and
  its current value, and carries NO journal entries (the journal remains
  app-level undo/toolbox history) — count-bounded, never mid-text
  truncated

#### Scenario: Stale read payloads evict from the wire
- **WHEN** a read-heavy run keeps tool results well under the char
  budget
- **THEN** the read context still evicts by message count (history
  window), so unchanged store reads do not ride every later request

#### Scenario: Step cap
- **WHEN** a run would exceed the configured step/token cap
- **THEN** the assistant stops gracefully and reports what it achieved

#### Scenario: No provider
- **WHEN** no model provider is configured or reachable
- **THEN** the pane shows a degradation message and the workbench
  continues unaffected

#### Scenario: Provider error surfaces
- **WHEN** the backend fails mid-run
- **THEN** the error is surfaced in the pane without leaving the design
  half-configured
