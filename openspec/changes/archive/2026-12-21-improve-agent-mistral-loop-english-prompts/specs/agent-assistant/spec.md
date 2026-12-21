# Spec Delta

## MODIFIED Requirements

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
- **THEN** every prompt string originates from the committed JSON locale
  files and none is embedded verbatim in code

#### Scenario: Language follows the UI
- **WHEN** the user switches the UI locale
- **THEN** user-facing assistant texts (greeting, busy/stop/repair notes,
  trace labels) follow the locale, while the model-facing prompt surface
  stays English unchanged

#### Scenario: Model-facing prompt text is English regardless of UI locale
- **WHEN** the app runs with the de locale and the assistant builds the
  wire (system message, stage teachings, tool descriptions, recipes,
  catalog)
- **THEN** every model-facing string is English and identical to the en
  locale wire

#### Scenario: Answer language fixed by the app setting
- **WHEN** the app language is de and the user types a question in English
- **THEN** the system prompt instructs the model to write final answers in
  German, so the reply is German without per-question language
  interpretation

#### Scenario: English catalog for the model
- **WHEN** the catalog digest or NODE CATALOG anchor is built in a session
  running with the de UI locale
- **THEN** the class labels and info texts served to the model are the
  English entry texts (English `function` text unchanged), while the
  user-facing popovers keep showing the localized de texts

### Requirement: Small-model run discipline

The agent loop SHALL keep every run protocol-conformant and honest
regardless of model size, enforced client-side: a bounded per-turn
tool-call salvo (reads up to a configured read cap; writes one per turn,
plan-gated), deterministic-read repeat guard, no-progress and oscillation
stops, consecutive tool-error stop, clean backend-failure pauses, user
stop, fence-tolerant envelopes, recipe autosurfacing, recoverable
protocol notices, and compact generic harness messages.

#### Scenario: Tool salvo capped
- **WHEN** a model turn carries write calls, or more read calls than the
  configured per-turn read cap
- **THEN** un-executed calls are refused with the actionable skip note
  while all calls within the cap execute and are traced, and the wire
  keeps one response per issued call id

#### Scenario: Read salvo executes in parallel
- **WHEN** a model turn carries several read-tool calls within the
  configured read cap
- **THEN** all of them execute and are traced in one turn instead of
  refusing the excess calls

#### Scenario: Deterministic-read repeat refused
- **WHEN** the model repeats a deterministic read with unchanged arguments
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
- **THEN** the in-flight request is aborted, the run ends with the locale
  stop note and the design is unchanged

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
- **WHEN** the user types a confirmation (e.g. "ok") without clicking the
  plan-card chip
- **THEN** no write is unlocked and a write attempt is refused while the
  plan stays pending

#### Scenario: Recipe autosurfaced
- **WHEN** a trigger node (e.g. the dataset-descriptor node) is added
- **THEN** its matching recipe is pushed as a hidden context message
  without requiring a model tool call

#### Scenario: Unknown tool call names the registered tools
- **WHEN** the model issues a call whose name is not registered (e.g.
  `get_state` for `getState`)
- **THEN** the tool result is an English error naming the registered tool
  names, and the run continues so the model can self-correct in the same
  run

#### Scenario: Text-only fallback states its limits
- **WHEN** the client falls back to text-only turns (tools detached)
- **THEN** the wire carries a short English system note that tools are
  unavailable in this turn, and the run ends the fallback honestly
  instead of looping on a model that claims tools vanished

#### Scenario: Harness messages are compact and generic
- **WHEN** a coverage or plan gate re-presents resources to the model
- **THEN** the message reuses the dataset envelope lines and never quotes
  a configured bound as a verbatim count

### Requirement: Bounded context and budget

The assistant SHALL operate with a bounded read context (at most five
preview rows per node, a compact catalog digest) and SHALL bound each run
with a conservative step/token cap, reporting gracefully when a cap stops
a run. Tool results are never truncated mid-text: bounds are counts (rows,
resources, pages), every carried element stays whole, and oversized
answer surfaces paginate on a numeric page contract.

#### Scenario: Bounded preview
- **WHEN** the assistant reads node data
- **THEN** it receives at most five rows per node and a compact catalogue
  digest

#### Scenario: No mid-text truncation on tool results
- **WHEN** a tool answer exceeds a historical char budget (e.g. the
  multi-file dataset detail with 25+ resource URLs)
- **THEN** the tool result the model reads carries every listed element
  complete (no URL cut mid-string) and never a character-level truncated
  excerpt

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
- **THEN** the assistant sends chat-completions requests to it and
  renders the reply

#### Scenario: Credential handling
- **WHEN** the app runs with a server
- **THEN** the API keys stay server-side (via the existing proxy
  pattern) and are not exposed to the client

#### Scenario: Text-only backend
- **WHEN** the configured backend does not implement native tool-calling
- **THEN** the assistant still works by requesting one validated JSON
  action or message payload per turn

#### Scenario: Configuration hygiene
- **WHEN** the repository is inspected
- **THEN** a committed `config.ini.example` documents the settings (per
  model: endpoint, key, id, and which access tier may use it), while the
  runtime config holding real keys is git-ignored and never shipped to
  the client

#### Scenario: Conversation continuity
- **WHEN** the user sends a follow-up message
- **THEN** the backend receives the client-managed conversation history
  so replies refer to previous turns, while the server proxy stays
  stateless

#### Scenario: Reasoning effort knob
- **WHEN** the deployment config sets `reasoning_effort` on the remote
  section and the section url is a mistral endpoint
- **THEN** the relay forwards the configured effort on every request to
  that endpoint, non-mistral endpoints never receive the field, and an
  invalid configured value fails safe (field omitted)

#### Scenario: Reasoning models tolerate explicit sampling knobs
- **WHEN** a reasoning-model endpoint rejects an explicit temperature
  (error 3051) or answers content as typed blocks
- **THEN** the relay retries without temperature and normalizes the
  message to the plain-string client contract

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

