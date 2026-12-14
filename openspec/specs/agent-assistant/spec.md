# agent-assistant Specification

## Purpose

Defines the agentic interface in datencafe: an interactive, graph-aware chat
assistant that discovers open-data datasets, proposes pipelines, and edits
the node design step by step through the application's validated paths —
so transparently that a learner can follow (and undo) every change.

## Requirements

### Requirement: Chat assistant surface
The application SHALL provide a chat assistant surface that is available in
the workbench on wide screens — as a collapsible bottom-docked drawer with a
scrollable message list, an input, a model/tier badge and a mode chip — and
on its own screen/tab on mobile, sharing the same pipeline state as the
canvas.

#### Scenario: Desktop placement
- **WHEN** the workbench is shown on a wide screen
- **THEN** a collapsible bottom-docked agent drawer with scrollbar is available in the workpane

#### Scenario: Mobile placement
- **WHEN** the workbench is used on a narrow/mobile screen
- **THEN** the assistant opens on its own screen (e.g. a modal route) without leaving the app

#### Scenario: Agent identification
- **WHEN** the assistant is in use
- **THEN** the pane identifies the active model and the caller's access tier

### Requirement: OpenAI-compatible provider
The assistant SHALL talk to a configurable OpenAI-compatible chat-completions
endpoint (models, endpoints and keys held in a `config.ini`-style server
configuration), SHALL keep credentials server-side where a server is
available, and SHALL work with backends that support native tool-calling as
well as those that only return plain text (strict-JSON action fallback,
validated per step).

#### Scenario: Configured endpoint
- **WHEN** an endpoint and model are configured
- **THEN** the assistant sends chat-completions requests to it and renders the reply

#### Scenario: Credential handling
- **WHEN** the app runs with a server
- **THEN** the API keys stay server-side (via the existing proxy pattern) and are not exposed to the client

#### Scenario: Text-only backend
- **WHEN** the configured backend does not implement native tool-calling
- **THEN** the assistant still works by requesting one validated JSON action or message payload per turn

#### Scenario: Configuration hygiene
- **WHEN** the repository is inspected
- **THEN** a committed `config.ini.example` documents the settings (per model: endpoint, key, id, and which access tier may use it), while the runtime config holding real keys is git-ignored and never shipped to the client

#### Scenario: Conversation continuity
- **WHEN** the user sends a follow-up message
- **THEN** the backend receives the client-managed conversation history so replies refer to previous turns, while the server proxy stays stateless

### Requirement: Access tiers and model selection
Access SHALL be tiered: an unauthenticated/default user ("any", authenticated
with a shared password) SHALL be limited to a local model (e.g. a local
Ollama), while a fully authenticated user MAY use a remote model (e.g.
Mistral Small). Which models each tier may use SHALL come from
configuration, and the proxy SHALL enforce the tier limits.

#### Scenario: Default user
- **WHEN** a user is on the default/"any" tier and starts a chat
- **THEN** the assistant uses only the local model allowed for that tier

#### Scenario: Authenticated user
- **WHEN** a fully authenticated user selects a remote model
- **THEN** the assistant uses that remote model

#### Scenario: Tier limits enforced server-side
- **WHEN** a request asks for a model not permitted for the caller's tier
- **THEN** the proxy refuses it

#### Scenario: No server available
- **WHEN** the app runs as a static site without the proxy
- **THEN** the assistant is disabled with a clear message while the rest of the workbench works

### Requirement: Prompts from locale files
All prompts the assistant sends — system prompt, per-stage instructions
(search/scope/plan/build/review), tool descriptions, message-card templates
and canned replies — SHALL be loaded from committed locale JSON files
(de/en); code SHALL contain only the loader and the tool implementations
keyed by name, not prompt text.

#### Scenario: Locale file holds the prompts
- **WHEN** the assistant is invoked
- **THEN** every prompt string originates from the committed JSON locale files and none is embedded verbatim in code

#### Scenario: Language follows the UI
- **WHEN** the user switches the UI locale
- **THEN** the assistant's prompts and replies follow the locale (de/en)

### Requirement: Graph-aware reading
The assistant SHALL be able to read the current node structure as context:
the available node types with a compact configuration digest, the current
nodes and their option values, the edges, the per-port data schemas
(columns/types, via the serialised node `specs`), and a bounded data preview
(at most five rows per relevant node).

#### Scenario: Explain the pipeline
- **WHEN** the user asks what the current pipeline does
- **THEN** the assistant answers from the actual node types, options, edges and schemas

#### Scenario: Reason about data
- **WHEN** the assistant is asked to join or rename columns
- **THEN** it uses the nodes' data schemas (and a preview) to name the real columns

#### Scenario: Empty workspace
- **WHEN** the user asks with no pipeline loaded
- **THEN** the assistant says so and offers to help start one

### Requirement: Dataset and operation recommendations
The assistant SHALL be able to recommend datasets (from a configurable
catalogue and from open-data portal search — CKAN `package_search`/
`package_show` tools) and to suggest operations such as joins and renames
that are valid for the current data, explaining each suggestion.

#### Scenario: Recommend a dataset
- **WHEN** the user asks for a dataset on a topic
- **THEN** the assistant proposes candidate datasets as choice cards (title, description, license, format, resource) with one recommendation and its reasoning, and can turn a choice into the corresponding load node

#### Scenario: Portal search tools
- **WHEN** the assistant searches an open-data portal
- **THEN** it does so through named discovery tools returning a bounded result set (not free-form scraping)

#### Scenario: Suggest an operation
- **WHEN** the user asks how to combine or clean two loaded tables
- **THEN** the assistant proposes concrete operations (e.g. a join on a named key, a column rename) valid for those schemas

#### Scenario: Explain a suggestion
- **WHEN** the assistant proposes an operation
- **THEN** it states which nodes/columns it refers to and why

#### Scenario: Catalogue template
- **WHEN** the dataset catalogue is configured
- **THEN** it is provided as a committed template (e.g. `datasets.template.json`) to be filled per deployment, not hard-coded in the app

### Requirement: Interactive build flow
Multi-step build requests SHALL run as staged, user-steered turns — dataset
search, scoping, planning, building, review — in which the assistant
presents intermediate results as choice cards and plan cards and the user
selects or confirms before the assistant applies the next stage. Each tool
call and each applied write SHALL appear as a trace entry in the chat, so
the learner can follow what the agent did.

#### Scenario: Dataset choice before scoping
- **WHEN** a request starts from a topic
- **THEN** the assistant searches, presents ranked candidates and ends its turn; it proceeds only after the user picks one

#### Scenario: Plan before build
- **WHEN** the assistant prepares a multi-step change
- **THEN** it presents a numbered plan naming the real nodes and columns and writes nothing until the user approves (or edits) it

#### Scenario: Transparent execution
- **WHEN** an approved plan is executed
- **THEN** every write and tool call appears as a trace entry in the chat while it happens

#### Scenario: Mid-flight manual change
- **WHEN** the user modifies the design manually between agent stages
- **THEN** the change is traced and the assistant's subsequent planning reflects the actual state

### Requirement: Editing the node structure
The assistant SHALL be able to edit the node structure — add, configure,
connect and remove nodes — only through the application's validated node
creation/configuration paths, so agent-made graphs behave exactly like
hand-made ones. A scope action to inspect a candidate resource's schema or
first rows (without creating a node) SHALL use the application's read stack.

#### Scenario: Populate input nodes
- **WHEN** the user accepts a proposal to load a dataset and apply an operation
- **THEN** the corresponding nodes are created, configured and wired via the validated paths

#### Scenario: Inspect before loading
- **WHEN** the assistant scopes a chosen dataset
- **THEN** it can show the column schema and a few sample rows fetched through the app's existing load/parse stack, without adding a node

#### Scenario: Invalid action rejected
- **WHEN** an action names an unknown node type, an option/port that does not exist, or an incompatible connection
- **THEN** the action is rejected with a message and the graph is left unchanged

### Requirement: Write policy (interactive default, single-op direct)
Multi-step writes SHALL only run after the plan-card chip is approved — no
chat message is an approval. One unique direct operation per unapproved run
MAY apply immediately; a second write attempt within the same run SHALL be
refused and SHALL teach the plan card once (a hidden reminder). An
"advanced" setting SHALL additionally require per-step review of applied
writes. Read-only actions always apply immediately.

#### Scenario: Single-step direct
- **WHEN** the user asks for one trivial change
- **THEN** the assistant applies it directly and traces it

#### Scenario: Plan approval required for builds
- **WHEN** the assistant is about to execute an approved multi-step plan
- **THEN** nothing is written until the user confirmed the plan card

#### Scenario: Second unapproved write refused
- **WHEN** the assistant attempts a second write without an approved plan in the same run
- **THEN** the write is refused with a note naming the plan-card requirement and the design is unchanged

#### Scenario: Refusal teaches the card once
- **WHEN** a second-write refusal happens
- **THEN** exactly one hidden reminder pushes the plan-card contract so the model presents the remaining steps as a card

#### Scenario: Expert per-step review
- **WHEN** the advanced setting is on
- **THEN** each validated write within a plan is confirmed step by step before it applies
### Requirement: Single change journal with undo-by-step
The application SHALL trace all design modifications — agent-applied and
manual — in one ordered, actor-labelled journal, and SHALL provide an undo
affordance in the agent pane that reverses entries one by one in reverse
order.

#### Scenario: Undo by step
- **WHEN** the user presses undo in the agent pane
- **THEN** the most recent journal entry is reversed (regardless of whether the agent or the user made it), and it stays in the journal as a trace entry

#### Scenario: Captured inverses
- **WHEN** an entry is applied
- **THEN** it captures its inverse (including provider-item snapshots for removals so a re-add does not need network access)

#### Scenario: Manual changes traced
- **WHEN** the user adds, configures, connects or removes a node manually
- **THEN** the journal records the change with the "user" actor and it is undoable like agent changes

#### Scenario: Removed node restored offline
- **WHEN** an undo restores a removed load node
- **THEN** its captured data/schema are restored without a network fetch

#### Scenario: Positions excluded
- **WHEN** the user moves a node on the canvas
- **THEN** the move is not journalled as an undoable entry

#### Scenario: Import as snapshot entry
- **WHEN** a design document is imported via loadFlow
- **THEN** the import appears as a single journal entry reverting to the captured pre-import snapshot

### Requirement: Operation history and revert
The application SHALL keep the journal as the history of assistant-applied
and manual changes within the session — reverting records a new entry
("nothing discarded") — and SHALL let the assistant perform reverts itself:
a bounded revert tool reverses the requested number of entries in reverse
order through the same validated paths, is gated like every other write,
and reports honestly what was reversed or refused. The undo affordance in
the agent pane keeps its current behavior.

#### Scenario: Revert via chat
- **WHEN** the user asks in chat to revert the last step or the whole build
- **THEN** the assistant calls the revert tool with the matching step count and the matching journal entries are reversed in reverse order, each reversal traced in the chat

#### Scenario: Revert is bounded and honest
- **WHEN** the assistant asks to revert more entries than are undoable
- **THEN** only the available entries are reversed and the tool reports exactly which labels were undone and which request exceeded the journal tip

#### Scenario: Revert gated like a write
- **WHEN** the assistant calls the revert tool without an approved plan during a plan presentation
- **THEN** the call is refused like other write tools and nothing in the design changes

#### Scenario: Reverted state is re-read
- **WHEN** a reversal is applied
- **THEN** the next assistant request receives the fresh design state (ids/nodes), so the assistant cannot operate on the reverted-away nodes

#### Scenario: Modify a feature
- **WHEN** the user asks the assistant to change a part it built earlier
- **THEN** the assistant plans the modification against the current journaled state and applies it like any build

### Requirement: Small-model run discipline
The agent loop SHALL keep a run protocol-conformant and honest regardless of
model size by enforcing, client-side, the documented compensations for small
models: a bounded tool-call salvo per turn, a deterministic-read repeat
guard, a consecutive tool-error stop, a pause-without-pollution on backend
failure wrappers and relay busy answers, a user stop, fence-tolerant card and
action envelopes, and automatic recipe context surfacing on trigger nodes.

#### Scenario: Tool salvo capped
- **WHEN** a model turn carries more tool calls than the configured per-turn cap
- **THEN** the excess calls are refused with a protocol note while all calls within the cap execute and are traced

#### Scenario: Deterministic-read repeat refused
- **WHEN** the model repeats a deterministic read with unchanged arguments
- **THEN** the duplicate call is refused with an honest note instead of consuming more of the run

#### Scenario: Consecutive tool errors stop the run
- **WHEN** tool calls fail in consecutive turns beyond the configured limit
- **THEN** the run stops with an honest failure message instead of looping on

#### Scenario: Backend failure wrapper pauses cleanly
- **WHEN** the backend answers HTTP 200 with a wrapped failure text or the relay reports busy/timeout after its bounded retry
- **THEN** the run pauses with the locale busy note and the failure text never enters the conversation history

#### Scenario: User stop
- **WHEN** the user presses stop while the agent runs
- **THEN** the in-flight request is aborted, the run ends with the locale stop note and the design is unchanged

#### Scenario: Fenced or prose-wrapped envelope extracted
- **WHEN** the model wraps a plan card or strict-JSON action in a markdown fence or embeds it in surrounding prose
- **THEN** the JSON is extracted and the card renders or the action executes like the clean envelope

#### Scenario: Build stage rides the wire
- **WHEN** the user approves the plan card
- **THEN** the requests of the build run carry the build-stage instruction in the system content (steps executed one call each, honest STOP after the last step)

#### Scenario: Recap card during an approved build
- **WHEN** the model re-presents a plan card after the chip approval
- **THEN** the run treats it as a recap and continues executing the remaining steps instead of halting

#### Scenario: Typed text is not an approval
- **WHEN** the user types a confirmation (e.g. "ok") without clicking the plan-card chip
- **THEN** no write is unlocked and a write attempt is refused while the plan stays pending

#### Scenario: Recipe autosurfaced
- **WHEN** a trigger node (e.g. the dataset-descriptor node) is added
- **THEN** its matching recipe is pushed as a hidden context message without requiring a model tool call

### Requirement: Bounded context and budget
The assistant SHALL operate with a bounded read context (≤5 preview rows per
node, a compact catalog digest) and SHALL bound each run with a conservative
step/token cap, reporting gracefully when a cap stops a run.

#### Scenario: Bounded preview
- **WHEN** the assistant reads node data
- **THEN** it receives at most five rows per node and a compact catalogue digest

#### Scenario: Step cap
- **WHEN** a run would exceed the configured step/token cap
- **THEN** the assistant stops gracefully and reports what it achieved

#### Scenario: No provider
- **WHEN** no model provider is configured or reachable
- **THEN** the pane shows a degradation message and the workbench continues unaffected

#### Scenario: Provider error surfaces
- **WHEN** the backend fails mid-run
- **THEN** the error is surfaced in the pane without leaving the design half-configured

### Requirement: Catalog fidelity
The node catalog texts SHALL state each node class's real capability,
including what it cannot do: `grpitems` SHALL be described as a
distinct-value list helper with no aggregation, and `addcols` as a
row-aligned two-input per-column combiner that cannot create constant or
literal columns.

#### Scenario: No invented aggregation capability
- **WHEN** the catalog digest for `grpitems` or `addcols` is read
- **THEN** it states the actual semantics (distinct values; row-aligned
  column combination) and their limits instead of implying aggregation or
  literal-column creation

### Requirement: Multi-file totals recipe
The curated recipe set SHALL include a recipe for totals across several
schema-identical files: loading each file, stacking them with addrows chains,
and aggregating with the aggregation node using explicit per-column roles.

#### Scenario: Recipe available with precondition warning
- **WHEN** a task asks for totals across several schema-identical files
- **THEN** list_recipes offers the recipe whose steps load per file, stack
  via addrows, aggregate via the aggregation node with explicit roles, and
  warn that addcols Add-chains are valid only when all inputs have identical
  row counts and identical key order
