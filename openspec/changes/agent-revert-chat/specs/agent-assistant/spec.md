# Spec Delta

## MODIFIED Requirements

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