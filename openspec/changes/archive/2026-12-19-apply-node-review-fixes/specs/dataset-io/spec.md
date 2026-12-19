# Spec Delta

## MODIFIED Requirements

### Requirement: Manual download and upload bridge
Without a server, the application SHALL let the user download a dataset and
later upload the resulting file, and SHALL route the uploaded file to the node
that requested it, without the user choosing a target node. A failed direct
load SHALL trigger exactly ONE bridge signal per load trigger, carrying the
`{id, url}` object payload from the shared 3-step load helper; the bridge SHALL
verify the payload shape (a malformed payload is ignored without a click, and
the loader-side duplicate signals are gone), and after offering the download it
SHALL show a visible hint naming the requesting node and the suggested bridge
filename so the user knows where to upload the file.

#### Scenario: Tagged download
- **WHEN** a node needs a dataset that cannot be loaded directly
- **THEN** the application offers the file for download named with the convention `datencafe-<nodeId>-<originalName>`

#### Scenario: Automatic routing on upload
- **WHEN** the user uploads a file whose name follows `datencafe-<nodeId>-<originalName>`
- **THEN** the application parses the node id from the filename, delivers the file to that node and resumes the pipeline

#### Scenario: Unmatched upload
- **WHEN** the user uploads a file whose name does not match the convention or no node is waiting for that id
- **THEN** the application reports that the file could not be assigned and takes no further action

#### Scenario: Single bridge signal with the node id
- **WHEN** a loader's fetch fails (direct and proxy attempts exhausted) and the
  manual bridge opens
- **THEN** exactly one bridge signal per trigger is emitted — the shared load
  helper's `{id, url}` object — and the loaders emit no duplicate second signal

#### Scenario: Malformed bridge payload ignored
- **WHEN** the bridge handler receives a payload without a usable url
- **THEN** the handler ignores it (no download click, no overlay) instead of
  clicking an undefined href

#### Scenario: Upload hint after the offer
- **WHEN** the bridge has offered the download for a requesting node
- **THEN** a visible hint names the node and the suggested bridge filename so
  the user can complete the download-then-upload round trip
