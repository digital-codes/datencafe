# Spec Delta

## ADDED Requirements

### Requirement: Printable story carries the full agent protocol
The printable story (PDF/HTML round trip) SHALL render the complete
Assistenz-Protokoll as Du/Assistenz pairs — every recorded user query AND
the assistant's full textual reply — instead of a task-only list, and the
reply text kept in the story SHALL be long enough to hold the assistant's
real summaries (no mid-sentence clipping of normal weekly-report replies).

#### Scenario: Full protocol in the PDF
- **WHEN** the user exports the story to PDF after an assistant session
  (assessment + build + final summary)
- **THEN** the printed protocol section contains each user message and the
  complete assistant replies, not just two task lines

#### Scenario: Replies sized for real summaries
- **WHEN** the assistant's final textual summary exceeds the old reply bound
  (e.g. a multi-paragraph weekly report)
- **THEN** the story keeps the text in full (bounded at a size that holds
  such summaries) and the print renders it without clipping
