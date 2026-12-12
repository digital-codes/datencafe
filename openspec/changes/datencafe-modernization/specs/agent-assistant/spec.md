# Spec Delta

## Purpose

Defines the agentic interface in datencafe: a chat assistant, running against
OpenAI-compatible remote models, that understands the node graph and can edit
it — recommending datasets and operations (joins, renames, …) and populating
the input nodes accordingly — while keeping the learner in control.

## ADDED Requirements

### Requirement: Chat assistant surface
The application SHALL provide a chat window for the assistant that is visible
adjacent to the workbench on wide screens and available on its own screen/tab on
mobile, sharing the same pipeline state.

#### Scenario: Desktop placement
- **WHEN** the workbench is shown on a wide screen
- **THEN** a collapsible chat panel is available next to the canvas

#### Scenario: Mobile placement
- **WHEN** the workbench is used on a narrow/mobile screen
- **THEN** the assistant opens on its own screen (e.g. a modal route) without leaving the app

### Requirement: OpenAI-compatible provider
The assistant SHALL talk to a configurable OpenAI-compatible chat-completions
endpoint (models, endpoints and keys held in a `config.ini`-style server
configuration), SHALL keep credentials server-side where a server is available,
and SHALL work with backends that support native tool-calling as well as those
that only return plain text (strict-JSON action fallback).

#### Scenario: Configured endpoint
- **WHEN** an endpoint and model are configured
- **THEN** the assistant sends chat-completions requests to it and renders the reply

#### Scenario: Credential handling
- **WHEN** the app runs with a server
- **THEN** the API keys stay server-side (via the existing proxy pattern) and are not exposed to the client

#### Scenario: Text-only backend
- **WHEN** the configured backend does not implement native tool-calling
- **THEN** the assistant still works by requesting one validated JSON action per turn

#### Scenario: Configuration hygiene
- **WHEN** the repository is inspected
- **THEN** a committed `config.ini.example` documents the settings (per model: endpoint, key, id, and which access tier may use it), while the runtime config holding real keys is git-ignored and never shipped to the client

### Requirement: Access tiers and model selection
Access SHALL be tiered: an unauthenticated/default user ("any", authenticated
with a shared password) SHALL be limited to a local model (e.g. a local Ollama),
while a fully authenticated user MAY use a remote model (e.g. a hosted
OpenAI-compatible endpoint). Which models each tier may use SHALL come from
configuration.

#### Scenario: Default user
- **WHEN** a user is on the default/"any" tier and starts a chat
- **THEN** the assistant uses only the local model allowed for that tier

#### Scenario: Authenticated user
- **WHEN** a fully authenticated user selects a remote model
- **THEN** the assistant uses that remote model

#### Scenario: Tier limits enforced server-side
- **WHEN** a request asks for a model not permitted for the caller's tier
- **THEN** the proxy refuses it

### Requirement: Graph-aware reading
The assistant SHALL be able to read the current node structure as context: the
available node types with their configuration schema, the current nodes and
their option values, the edges, the per-port data schemas (columns/types), and a
bounded data preview (a few rows — e.g. at most five — per relevant node).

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
The assistant SHALL be able to recommend datasets (from a configurable/indexed
catalogue) and to suggest operations such as joins and renames that are valid
for the current data, explaining each suggestion.

#### Scenario: Recommend a dataset
- **WHEN** the user asks for a dataset on a topic
- **THEN** the assistant proposes candidate datasets and can turn a choice into the corresponding load node

#### Scenario: Suggest an operation
- **WHEN** the user asks how to combine or clean two loaded tables
- **THEN** the assistant proposes concrete operations (e.g. a join on a named key, a column rename) valid for those schemas

#### Scenario: Explain a suggestion
- **WHEN** the assistant proposes an operation
- **THEN** it states which nodes/columns it refers to and why

#### Scenario: Catalogue template
- **WHEN** the dataset catalogue is configured
- **THEN** it is provided as a committed template (e.g. `datasets.template.json`) to be filled per deployment, not hard-coded in the app

### Requirement: Editing the node structure
The assistant SHALL be able to edit the node structure — add, configure,
connect and remove nodes — only through the application's validated node
creation/configuration paths, so agent-made graphs behave exactly like
hand-made ones.

#### Scenario: Populate input nodes
- **WHEN** the user accepts a proposal to load a dataset and apply an operation
- **THEN** the corresponding nodes are created, configured and wired via the validated paths

#### Scenario: Invalid action rejected
- **WHEN** an action names an unknown node type, an option/port that does not exist, or an incompatible connection
- **THEN** the action is rejected with a message and the graph is left unchanged

### Requirement: Write mode (direct or review)
Writes SHALL apply directly by default; an "advanced" setting SHALL switch to a
review mode in which writes are presented as a change-set (an ordered, validated
plan) that the user applies or rejects. Read-only actions always apply immediately.

#### Scenario: Default direct write
- **WHEN** the advanced/review setting is off and the assistant produces changes
- **THEN** the changes are applied directly to the graph

#### Scenario: Review mode
- **WHEN** the advanced/review setting is on and the assistant produces changes
- **THEN** they are shown as a numbered, validated plan and nothing is written until the user applies it

#### Scenario: Reject a plan
- **WHEN** the user rejects a plan in review mode
- **THEN** the graph is unchanged

### Requirement: Operation history and revert
The application SHALL record a history of assistant-applied changes so the user
can ask, in chat or UI, to revert it or to modify a specific part.

#### Scenario: Revert
- **WHEN** the user says "revert" (or requests undo) after changes were applied
- **THEN** the design returns to the state before those changes, recorded as a new history entry (nothing is silently discarded)

#### Scenario: Nothing to revert
- **WHEN** the user says "revert" and nothing has been applied yet
- **THEN** the assistant says so and leaves the design unchanged

#### Scenario: Modify a feature
- **WHEN** the user asks to "modify <feature>" (e.g. a named node or setting)
- **THEN** the assistant identifies the referenced element from the history/current graph and applies a scoped change

### Requirement: Educational transparency
The assistant SHALL stay grounded in the current design and cite the nodes,
columns and data it refers to, and SHALL say when it cannot determine an answer
rather than inventing details.

#### Scenario: Grounded answer
- **WHEN** the assistant refers to columns or values
- **THEN** it names the node and column involved

#### Scenario: Unknown information
- **WHEN** the assistant cannot determine an answer from the current design
- **THEN** it says so instead of inventing node or data details

#### Scenario: Answer language
- **WHEN** the application locale is German or English
- **THEN** the assistant answers in that locale

### Requirement: Availability and cost guard
The assistant SHALL degrade gracefully when no provider is configured or the
provider errors, and SHALL bound a run (a conservative default cap on assistant
turns/steps and tokens) to control cost.

#### Scenario: No provider configured
- **WHEN** no assistant provider is configured
- **THEN** the assistant UI is disabled/hidden and the rest of the app is unaffected

#### Scenario: Provider error
- **WHEN** the provider is unreachable or errors
- **THEN** the failure is reported without breaking the pipeline editor

#### Scenario: Step budget reached
- **WHEN** a run reaches its configured step/token limit
- **THEN** it stops and reports the limit instead of continuing
