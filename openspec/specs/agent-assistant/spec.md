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

The assistant SHALL talk to a configurable OpenAI-compatible
chat-completions endpoint (models, endpoints and keys held server-side),
SHALL keep credentials server-side where a server is available, and SHALL
work with native tool-calling and text-only backends (strict-JSON action
fallback). An optional reasoning_effort knob is forwarded only to
reasoning-model (mistral) endpoints; the shipped mistral reasoning
adaptations are part of the relay contract.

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

All prompts the assistant sends SHALL be loaded from committed locale JSON
files; code contains only the loader and the tool implementations keyed by
name, not prompt text. Strings the MODEL reads (system, stages, tools, cards, recipes, model
catalog) are single-language English and do not vary with the UI locale.
User-facing assistant strings stay localized and follow the UI locale; the
system prompt ends with the fixed answer-language instruction from the app
setting.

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

### Requirement: Deterministic plan execution

A presented plan card SHALL carry every step as one validated
write-tool call (`addNode`, `configureNode`, `connectNode`,
`removeNode` or `removeEdge`) with schema-shaped arguments. Pressing either approval chip
SHALL execute the plan deterministically in plain TypeScript through the
SAME validated tool paths — no model call or discovery call during
execution. The plan SHALL be validated before the first write (see
scenarios); each step renders one trace chip. Removal targets are
validated like every other reference: a removeNode step must reference a
node an earlier plan step created or an existing design node, and a
removeEdge step either an existing edge id or a from/to pair whose
endpoints exist, so multi-node removals ride the card (one step per
target) while single removals may stay one direct write.

#### Scenario: Plan steps are tool calls
- **WHEN** the model presents a plan card
- **THEN** each step names a write tool with schema-shaped arguments
  (e.g. addNode type loadcsv with the URL configured in the same or a
  later step), and prose-only steps are refused at validation

#### Scenario: Chip triggers plain execution
- **WHEN** the user presses either approval chip on a validated plan
- **THEN** the steps execute in TypeScript (one validated write per
  step, journal + undo preserved, one trace chip per step) and the
  harness appends one summary message — no model call, no discovery
  call during execution

#### Scenario: Invalid plan refuses before writing
- **WHEN** a plan references an unknown class, mismatches ports, or
  configures a node a previous step never created
- **THEN** the executor refuses the whole plan before the first write,
  naming the offending step, and the canvas is unchanged

#### Scenario: Step failure stops and reports
- **WHEN** a validated step fails during execution (e.g. a refused or
  errored write)
- **THEN** execution stops, the summary message names step + tool +
  arguments + the error, the already-applied steps stay undoable via
  the journal, and the user corrects in chat

#### Scenario: Corrections ride the next model run
- **WHEN** the user reports a correction after reviewing the canvas
- **THEN** the next model run reads the flow state and answers with a
  correction plan card (executed the same way on its chip) or a single
  direct write

#### Scenario: Edge removal plan executes on the chip
- **WHEN** the plan card carries removeEdge steps (by edge id or a from/to
  pair) and the user presses the chip
- **THEN** the executor removes those edges through the same validated
  removeEdge tool path; a step whose id or endpoints do not exist refuses
  the whole plan before the first write

#### Scenario: Removal plan executes on the chip
- **WHEN** the model presents a plan card whose steps include removeNode
  steps with existing design node ids and the user presses the chip
- **THEN** the executor removes those nodes through the same validated
  removeNode tool path (journal + undo preserved, one trace chip per
  step, stop at the first failing step)

#### Scenario: Removal target validated before any write
- **WHEN** a removeNode step references an id no earlier step creates and
  no design node carries
- **THEN** the executor refuses the whole plan before the first write,
  naming the offending step

### Requirement: Interactive build flow

Multi-step build requests SHALL run as staged, user-stepped turns —
dataset search and scoping cards, the plan card, the chip-driven
deterministic executor, review — and the assistant SHALL end its turn
after plan presentation (execution is harness work, not model turns).

#### Scenario: Dataset choice before scoping
- **WHEN** a request starts from a topic
- **THEN** the assistant searches, presents ranked candidate cards and
  ends its turn; it proceeds after the user picks one or asks for more

#### Scenario: All-of-one-dataset covers every resource
- **WHEN** the user asks for all files/groups of one dataset (e.g.
  "alle Altersgruppen von Altersstruktur der Bevölkerung")
- **THEN** the plan contains ONE loader step per data resource the
  dataset detail lists (zero gaps), not a sample or a single example

#### Scenario: Plan before build
- **WHEN** the assistant prepares a multi-step change
- **THEN** it presents one plan card that names the real nodes, columns
  and arguments as validated tool-call steps, and writes nothing until
  the user presses a chip

#### Scenario: Transparent execution
- **WHEN** an approved plan is executed
- **THEN** each step appears as a trace chip (tool + outcome) while the
  deterministic executor runs, and the summary message names applied
  and failed steps

#### Scenario: Mid-flight manual change
- **WHEN** the user modifies the design manually between agent stages
- **THEN** the change is traced and the assistant's subsequent planning
  reflects the actual state read at run start

#### Scenario: State-aware correction
- **WHEN** the user reports that a built part is wrong
- **THEN** the next model run reads the flow state and answers with a
  correction plan card (executed on its chip) or applies the single
  direct fix

#### Scenario: Bounded card set
- **WHEN** the user's data interest matches catalog candidates
- **THEN** at most a handful of cards are shown (bounded to one tool
  result) with provenance already seeded by the url/portal identity

#### Scenario: Card correction gates the build
- **WHEN** the user presses a chip on the presented plan card
- **THEN** the deterministic executor runs the steps (no model turns),
  and the trace row marks the build per step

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

Multi-step writes SHALL only run after the plan card is approved — no
chat message is an approval. The approval arrives through one of the
two plan-card chips: "Plan freigeben" or "Ausprobieren" (the
review-on-canvas flavor). One unique direct operation per unapproved
run MAY apply immediately; a second write attempt within the same run
SHALL be refused. An "advanced" setting SHALL additionally require
per-step review of applied writes. Read-only actions always apply
immediately.

#### Scenario: Single-step direct
- **WHEN** the user asks for one trivial change
- **THEN** the assistant applies it directly and traces it

#### Scenario: Plan approval required for builds
- **WHEN** the assistant is about to execute an approved multi-step plan
- **THEN** nothing is written until the user confirmed the plan card

#### Scenario: Try chip opens the same gate
- **WHEN** the user presses the "Ausprobieren" chip on a presented plan
  card
- **THEN** the build runs exactly as with "Plan freigeben" (the same
  write gate flips), and the assistant treats the canvas as the reviewer
  — it awaits the user's canvas-side corrections instead of
  re-presenting plan cards for amendments

#### Scenario: Second unapproved write refused
- **WHEN** the assistant attempts a second write without an approved plan in the same run
- **THEN** the write is refused with a note naming the plan-card requirement and the design is unchanged

#### Scenario: Refusal teaches the card once
- **WHEN** a second-write refusal happens
- **THEN** exactly one hidden reminder pushes the plan-card contract so the model presents the remaining steps as a card

#### Scenario: Expert per-step review
- **WHEN** the advanced setting is on
- **THEN** each validated write within a plan is confirmed step by step
  before it applies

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

### Requirement: Catalog fidelity

The node catalog texts SHALL state each node class's real capability and
limits (`grpitems`: distinct-value list helper, no aggregation; `joindata`:
the single two-input combine node with both methods' real semantics, no
aggregation, no constant or literal columns); all texts are served to the
model in English only, localized texts stay user-facing. The catalog is
TWO-TIER: the brief digest (anchor lines and the getCatalog answer) keeps
a SHORT per-class description bounded by the anchor budget (factor 3-5
smaller than the full contract); the full `function` (fn:) contract
travels per CLASS on demand — `getCatalog` with a classid answers that
one class's entry with every option id, default, limit and port kind, so
the model fetches the detail before configuring or planning a class.

#### Scenario: No invented aggregation capability
- **WHEN** the catalog digest for `grpitems` or `joindata` is read
- **THEN** it states the actual semantics (distinct values; combine node)
  and their limits instead of implying aggregation or literal-column
  creation

#### Scenario: No combine ambiguity in the catalog
- **WHEN** the catalog digest lists the two-input combine node
- **THEN** the entry names `keys` mode (merge on selected key columns,
  inner/left/outer) and `index` mode (row-aligned combination over the
  row position, identical row counts AND key order required), and
  `addcols` no longer appears as a separate class

#### Scenario: Brief digest fits the context budget
- **WHEN** the NODE CATALOG anchor is built for all implemented classes
- **THEN** every line carries id, group, label and a SHORT description
  (no fn text), and the whole anchor stays within its line cap (~6000
  chars) with history room left in the wire budget

#### Scenario: Full per-class contract on demand
- **WHEN** the model calls getCatalog with a classid
- **THEN** the answer carries that one class's entry with its bounded
  full `function` description (every option id, default, limit) and port
  kinds; an unknown classid fails with the registered class ids

### Requirement: Multi-file totals recipe
The curated recipe set SHALL include a recipe for totals across several
schema-identical files: loading each file, stacking them with addrows
chains, and aggregating with the aggregation node using explicit
per-column roles. Recipe texts SHALL NOT teach combine patterns that rely
on removed node capabilities (the former addcols arithmetic chains);
row-aligned column combination SHALL be taught as the `joindata` index
mode and keyed row matching as the `keys` mode.

#### Scenario: Recipe available with precondition warning
- **WHEN** a task asks for totals across several schema-identical files
- **THEN** list_recipes offers the recipe whose steps load per file, stack
  via addrows, aggregate via the aggregation node with explicit roles, and
  the notes teach that row-aligned combination (identical row counts and
  key order required) is the `joindata` index mode while differing key
  sets belong to the `keys` mode

### Requirement: Facet-aware search tool surface
The `search_datasets` tool SHALL accept the facet filters `portal` /
`portals`, `locations`, `groups` and `packages` (mirroring the search
endpoint contract) and a boolean `facets` flag whose result adds the
facet object (portal/location/group arrays with counts, package typeahead
via a match string under the same tool call). Tool-level facet requests
SHALL NOT embed the live-portal keyword fallback (`where="portal"`) —
facets only answer over the indexed corpus. The tool description
(locale JSON) SHALL document the filters and the facets flag.

#### Scenario: Agent asks for facet values
- **WHEN** the assistant calls search_datasets with query "Wald",
  locations ["karlsruhe"] and facets true
- **THEN** the result carries both the filtered ranked results and the
  facet arrays (e.g. which portals hold how many "Wald" documents in
  karlsruhe), so the model can name narrowing options without guessing

#### Scenario: Facet request never falls back to portal keyword search
- **WHEN** the search endpoint is unreachable during a facets request
- **THEN** the tool reports the degradation error instead of executing a
  portal keyword search (facet counts cannot come from the live portal)

### Requirement: Related-datasets tool
A read tool `find_related_datasets` SHALL accept `id` (document id from a
prior search result), `mode` (siblings | similar | equivalents) and
`rows` (clamped to the endpoint's 1..6) and SHALL call the related
endpoint, returning results in the dataset-card-preparable shape
(related kind + related_score + result metadata). The tool SHALL be a
read tool (no write gate) and its description (locale JSON) SHALL state
when each mode helps: siblings for complementary resources of one
dataset, similar for topical alternates, equivalents for copies and
cross-location counterparts.

#### Scenario: Combination proposal grounded in the tool
- **WHEN** the user asks to visualize data several ways from one dataset
- **THEN** the assistant can call find_related_datasets(mode="siblings")
  to enumerate the other resources (e.g. CSV + GeoJSON of the same
  dataset) and propose loading both, instead of promising resources it
  has not read

#### Scenario: Unknown mode refused honestly
- **WHEN** the tool is called with mode "compare" or a missing id
- **THEN** the call fails with a clear error naming the valid modes and
  the id requirement (no silent empty result)

### Requirement: Dataset discovery lock

Accepted search results SHALL become a harness run contract: the
discovery stage ends with a selection card whose lock chip stores the
resource set; while locked, discovery searches are refused honestly,
dataset details are served cached, plan coverage binds to the locked
urls, and the user can discard or replace the lock at any time. The
lock never writes the design; the pane-session reset clears it; the
standalone search surface's selection establishes the same contract.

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
  so a fresh pipeline starts without a stale run contract AND the
  standalone search surface's selection tray clears with it

### Requirement: Standalone selection establishes the lock

A selection made in the standalone search surface (one or more
datasets) SHALL establish the same discovery lock without any
conversation-side card or search call: the pane shows it compactly
(count, portals, compact titles) with the existing discard control,
locked details are served per dataset, and the coverage gate binds to
the selected datasets' combined resource set.

#### Scenario: Lock established from the standalone search
- **WHEN** the user checks one or more datasets in the standalone
  search surface (outside any agent run)
- **THEN** the harness stores the selection (every selected dataset's
  resource urls) as the same discovery lock, the pane shows it
  compactly with the existing discard control, and the next run plans
  from that contract without any overhead search

#### Scenario: Multi-dataset detail served cached
- **WHEN** the model calls get_dataset for ANY dataset of the locked
  selection while the lock stands
- **THEN** that dataset's detail is served from its cached selection
  envelope (marked as cached) and a dataset outside the selection
  answers honestly that it is not part of the locked selection

#### Scenario: Coverage binds across the selection
- **WHEN** the user asks to load all files of the locked selection
- **THEN** the plan must contain one loader step per locked resource
  across ALL selected datasets (zero gaps, grouped per dataset), with
  the same honest exhaustion on failure

### Requirement: Filter chips in the agent pane

The agent pane SHALL render one compact scope-chip row above the
assistant input: one kategorie chip per search scope (Portal (aus
Datenbank) = indexed corpus and default, GovData (live) = live CKAN,
Genesis = destatis live), a structured-data chip, the reset chip, and
the kept DB location/group facet rows. Chip state SHALL live in the
dedicated reactive store (no import cycle into the agent loop) with
scope + structured fields under the deterministic injection contract of
the scenarios, SHALL state the active scope/structured filter in the
chat context anchor (one bounded line), and SHALL stay plain CSS chips
consistent with the trace-chip style (no new dependency) with de/en
locale labels.

#### Scenario: Chip constrains the next search

- **WHEN** the user activates the "Genesis" chip and asks a table query
  without naming a portal
- **THEN** the resulting search_datasets call carries
  `portal: "genesis"` (client-injected) even though the model omitted
  it, while "GovData (live)" maps to the established live scope and
  "Portal (aus Datenbank)" runs the plain DB search

#### Scenario: Explicit argument wins over chips

- **WHEN** the "GovData (live)" chip is active but the model explicitly
  passes portal "ka-tp" (user asked for Karlsruhe's portal in prose)
- **THEN** the ka-tp scope is used (explicit argument beats chips) and
  the agent is expected to say so — the chip stays visually active until
  the user changes it

#### Scenario: Chip values come from the corpus

- **WHEN** the pane opens on a deployment whose corpus maps the
  documented locations/groups
- **THEN** exactly those (capped) values appear as the kept
  location/group chips with their counts, fetched once per session
  after login from the facets endpoint

#### Scenario: Compact chip row replaces the large facet area

- **WHEN** the chip row renders
- **THEN** at most the scope chips, the structured chip, the reset chip
  plus the kept location/group rows appear — the former GovData live
  toggle, the live format chips, the live organization chips and the DB
  portal-value facet row are gone

#### Scenario: Structured chip narrows per scope

- **WHEN** the structured chip is active and a search runs
- **THEN** the scope determines the filtering: GovData narrows by the
  loader-backed formats, Portal (aus Datenbank) narrows DB results to
  loader-backed mimetypes, Genesis results are tables and pass
  regardless (dataset-search: structured-data scope chip)

#### Scenario: Anonymous/offline state

- **WHEN** no user is logged in or the search backend is unreachable
- **THEN** the chip row shows a disabled/hint state (no chips, no error
  spam), and chat downgrade paths behave as specified previously

### Requirement: Pane session follows the design lifecycle

The agent pane conversation SHALL belong to the current flow design:
clearing the flow with the wastebin tool and loading a flow from JSON
SHALL reset the agent store (abort an in-flight run first with the
manual stop semantics, clear messages/plan/trace state) and the
search-filter store to defaults. Agent-driven writes and the pane undo
SHALL NOT reset the conversation; only real design replacements do. The
pane greets afresh after a reset.

#### Scenario: Wastebin clear resets the pane

- **WHEN** the user clears the flow via the toolbar wastebin tool and
  then asks the assistant something
- **THEN** the conversation, plan cards, undo chips and trace rows are
  empty, an in-flight run was aborted before the reset, and the search
  filters start from their defaults

#### Scenario: Design import resets the pane

- **WHEN** a flow is loaded from JSON (file upload, story start, or the
  failed-import fallback)
- **THEN** the pane conversation was reset the same way before the new
  design renders

#### Scenario: Agent edits do not reset the conversation

- **WHEN** the assistant completes a build or the user steps back via
  the pane undo chip
- **THEN** the conversation history stays intact (prompting continues
  over the evolving design)

### Requirement: Combination-proposal guidance in prompts
The search-stage prompt (locale JSON, de/en) SHALL instruct the assistant
to (a) acknowledge/confirm active chip filters before searching and
suggest chip narrowing when results are broad ("narrow with the locations
chips or tell me the portal"), (b) propose combinations via
find_related_datasets: load several sibling resources of the same dataset
when formats complement (e.g. table + geodata), contrast a chosen dataset
with a similar one for validity checks, and compare equivalent datasets
across different locations as the core teaching use case (e.g. the same
municipal indicator for karlsruhe vs bruchsal), and (c) keep presenting
all candidates as dataset cards — extended with location and copy hints —
never claiming resources without having read them (peek/scope tools
before building). Prompt changes SHALL ride the committed locale files
only (no prompt text in code), per the established loader contract.

#### Scenario: Prompt steers a location comparison
- **WHEN** the user says "Vergleich mal Agenturdaten von zwei Städten"
  with no dataset chosen
- **THEN** the assistant searches, uses equivalents (or facet chips for
  the second city) to surface the same dataset in other locations, and
  presents the candidates as cards marked with their locations — teaching
  the comparison framing rather than silently loading one file

#### Scenario: Breadth triggers narrowing advice
- **WHEN** a broad query (e.g. "Daten") returns wide-spread results across
  portals and groups
- **THEN** the assistant's reply mentions the chip row (or asks for the
  portal/city) as the narrowing step before presenting cards, grounding
  the advice in the facet counts it received

#### Scenario: Requested metric does not exist exactly
- **WHEN** the derived question uses a term the data does not carry
  verbatim (e.g. "Personen unter 12 Jahren" while the corpus stores age
  bands <3 / 3–6 / 6–15 — see docs/mockups/mockup-02-combine.html)
- **THEN** the assistant names the approximation it would apply (pro-rata
  6/9 for the 6–15 band), offers honest alternatives before building, and
  the chosen definition appears in the plan — never silently substituted

### Requirement: Dataset cards carry facet metadata
The chat dataset cards SHALL additionally surface per result: location
when present, the copy hint (dup_count > 0, e.g. "2 copies elsewhere")
and — for the first card of a related-dataset result batch — the related
mode/score. Sibling resources of ONE dataset SHALL be grouped into a
single card: the candidate list stays one card per CKAN dataset, with the
number of resources (or their distinct formats) named inside the card, so
chat results cannot be crowded by near-identical rows of the same package
(agent.log evidence 2026-12-15: "Points of Interest - Schulen" presented
three times in one turn). Card data remains bounded (notes truncation as
before); the wire remains the existing bounded JSON, grouping is a client
rendering rule keyed by dataset_id/package.

#### Scenario: Copy hint on a duplicated resource
- **WHEN** a card is built from a result with dup_count = 2
- **THEN** the meta line or hint line mentions the copies (portal list
  when derivable from the batch) so the learner understands equivalence
  across portals at a glance

#### Scenario: Location in the meta line
- **WHEN** a result carries location "karlsruhe"
- **THEN** the card meta reads like `<license · format · portal ·
  karlsruhe>` (missing entries simply drop out of the join)

#### Scenario: Siblings stay one card
- **WHEN** a search returns three rows of one dataset (same package,
  different resources) plus one row of another dataset
- **THEN** the chat shows TWO cards: the first names the dataset and its
  3 resources (formats listed), the second the other dataset — never
  three near-identical cards

### Requirement: Explorative questions get facet overviews
When a request asks what data exists at all (no topic, or only a
portal/city named — e.g. "was gibt es für daten", "was hat Karlsruhe"),
the assistant SHALL answer from facet metadata (groups, portals,
locations with counts) plus a short clarifying question about the
learner's interest, NOT from an unscoped best-match search whose three
highest-scored rows answer an unanswerable question arbitrarily
(agent.log evidence 2026-12-15: "was gibt es für daten" → "Wetterdaten
13 Monate rückwirkend", "Haushaltsplan 2017/2018"). If a topic emerges
from the reply, the next search uses it. The behavior is prompt text
(stage guidance) plus the facets mode already specified for
dataset-search.

#### Scenario: Explorative question answered by facets
- **WHEN** the user asks "was gibt es für daten?" on the seeded corpus
- **THEN** the reply summarises the theme groups (region 6,694 ·
  environment 905 · transport 771 … with counts), the portals and
  location chips, and asks what topic interests the learner — it does
  not present a three-card best-match dump

#### Scenario: Topic extraction limits stay honest
- **WHEN** the corpus facets carry no discrimination for the question
  (e.g. single-word "x" queries observed in the log)
- **THEN** the assistant says which overview it shows and asks for the
  actual topic instead of searching blindly

### Requirement: Catalog states geocreate two-port contract
The node catalog texts SHALL state the `geocreate` two-port contract: port A
takes the properties frame whose columns become the feature properties, port
B takes the coordinate frame whose columns feed the lat/lon selects, rows are
paired positionally, and the lat/lon select choices stay empty until port B
carries data.

#### Scenario: geocreate two-port contract is stated
- **WHEN** the catalog digest for `geocreate` is read
- **THEN** it states that port A carries the properties frame (its columns
  become feature properties), port B the coordinate frame (its columns appear
  in the lat/lon selects once connected), and that both ports must carry data
  before the selects can be configured

### Requirement: Catalog anchor renders port formats
The pre-warmed NODE CATALOG anchor SHALL render every node's input ports as
`<port>:<kind>` and its output kind as `out:<kind>` (never raw objects), and
SHALL decode the kind vocabulary (dataframe = table, featureset = GeoJSON
FeatureCollection) in the anchor text.

#### Scenario: Anchor line for a two-input node
- **WHEN** the catalog anchor is rendered for `geocreate`
- **THEN** its line contains `inputs: A:dataframe, B:dataframe` and
  `out:featureset`, with no `[object Object]` placeholder

#### Scenario: Kind legend in the anchor
- **WHEN** the system content is built
- **THEN** the anchor text explains dataframe (table produced by loaders and
  processing nodes, feeds dataframe inputs) and featureset (GeoJSON
  FeatureCollection from loadgeo, feeds pointmap)

### Requirement: Points from table recipe
The curated recipe set SHALL include a recipe for point maps from tabular
coordinate data: it SHALL preview the source(s) first (which columns hold
latitude/longitude, units-row trap, row-count pairing), wire the properties
frame to geocreate port A and the coordinate frame to port B, configure
`lat`, `lon` and `crs` only after both inputs carry data, and finish with
the pointmap node.

#### Scenario: Recipe covers both data shapes
- **WHEN** the properties and coordinates sit either in ONE table (e.g.
  an Excel sheet with `X`/`Y` plus `NAME`) or in separate files
- **THEN** the recipe wires the same source node to both ports for the
  single-table variant and two loader nodes (one per port) for the two-file
  variant, and states that rows pair positionally with truncation on
  differing row counts (visible as the node's warning)

#### Scenario: Recipe avoids the empty-select rejection
- **WHEN** the recipe is executed as written
- **THEN** the lat/lon configureNode calls happen only after both geocreate
  inputs carry data, so the select value lists are populated and no
  configureNode call is rejected with "invalid option"

### Requirement: Agent feedback for unfed geocreate inputs
The assistant tool surface SHALL guide the model toward feeding BOTH geocreate
inputs. `configureNode` SHALL name unfed selects (empty choice lists still) as
the rejection cause, and a `connectNode` call that wires the first geocreate
input SHALL return a tip stating that the coordinates input (port B) is still
missing and that connecting the same source to both ports is allowed.

#### Scenario: Unfed dynamic select named in the error
- **WHEN** the assistant configures a fresh geocreate lat/lon select before
  the coordinate input carries data
- **THEN** the error states that the select has no choices yet and to connect
  the input first, instead of only listing option ids

#### Scenario: First geocreate connect returns the two-port tip
- **WHEN** the assistant connects a source to geocreate while its coordinate
  input (port B) is still unattached
- **THEN** the connectNode tool result carries a tip naming port B as the
  missing coordinates input and that connecting the same source to both
  ports is fine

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

### Requirement: Node function descriptions
Every implemented node class in the node catalog SHALL carry an English
`function` field describing the implementation in an operational pandas-like,
SQL-like or NumPy-like style — inputs/outputs, options with defaults and
constraints, and edge-case behaviour — derived from the actual class
implementation with no invented capability. Classes that resist those styles
SHALL be flagged in a dedicated review document. Classes with
`implemented: false` SHALL NOT carry a `function` field.

#### Scenario: Function text mirrors implementation
- **WHEN** a `function` text for an implemented class (e.g. `selrows`,
  `aggvalues`, `renamecols`) is read
- **THEN** it states the class's real semantics (pandas/SQL/NumPy operational
  form), its option ids with defaults, and its open limitations — consistent
  with the class implementation, not the UI tooltip wording

#### Scenario: Not-implemented classes carry no function text
- **WHEN** a catalog entry with `implemented: false` is inspected
- **THEN** it has no `function` field (empty or absent), and the per-class
  review of expressibility is recorded in the review document rather than
  invented here

#### Scenario: Inexpressible classes are flagged for review
- **WHEN** a class cannot be honestly described in the pandas/SQL-like style
  (streaming, pure renderers, side-effecting loaders)
- **THEN** a dedicated review document lists that class with the reason and the
  closest faithful function text (or none), so the owner can decide the wording

### Requirement: Prompts direct the model to the function descriptions
The committed locale prompt files (en/de) SHALL instruct the assistant that the
per-node `function` text (as delivered by the catalog digest) is the semantic
source of truth for node behaviour and option usage, and that plans and
configuration arguments SHALL be derived from it instead of guessed semantics.

#### Scenario: Prompt wording references the function text
- **WHEN** the en or de locale prompt set is inspected
- **THEN** the system/stage or `getCatalog` wording names the `function`
  description as the source for node semantics and option usage

### Requirement: Recipes stay consistent with function descriptions
The curated recipe set (en/de) SHALL not paraphrase node semantics in ways that
contradict the class `function` texts; steps and notes describing node
behaviour SHALL use the same facts (semantics, option defaults, limits), and
the en/de step parity of every recipe SHALL be preserved.

#### Scenario: Recipe wording matches function semantics
- **WHEN** a recipe step or note restates what a node does (e.g. selvalues
  distinct list, addrows stacking, linregress own-scatter rendering)
- **THEN** the statement agrees with that node's `function` text, and the
  recipe still has the same number of steps in both locales

### Requirement: Write-progress and oscillation guards
The agent loop SHALL detect write tool calls that do not change the design
state: each write is surrounded by a cheap design fingerprint (node classes,
configured option currents, edges — journal excluded), unchanged results count
as no-progress, and a bounded count of such writes SHALL refuse further writes
with an honest escalation note. Consecutive no-progress turns SHALL stop the
run like the existing tool-error stop, and a fingerprint that re-appears after
intermediate states (A→B→A oscillation) SHALL be refused and stop the run. The
limits SHALL come from the agent config (locale JSON, identical en/de).

#### Scenario: No-progress write refused
- **WHEN** a `configureNode`/`addNode`/`connectNode` write completes with a
  design fingerprint identical to the state before it, repeatedly up to the
  configured limit
- **THEN** the next write of that kind is refused with a note that the writes
  are not changing the design, naming the ignored tool result

#### Scenario: Oscillation stops the run
- **WHEN** a design fingerprint recurs within the bounded per-run memory after
  intermediate changed states
- **THEN** the run stops honestly after the refusals instead of consuming the
  remaining step budget

#### Scenario: Real progress passes untouched
- **WHEN** a write changes node options, topology or edges (fingerprint
  differs)
- **THEN** the run continues normally with no extra guard message
