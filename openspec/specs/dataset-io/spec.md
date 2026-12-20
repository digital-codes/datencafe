# dataset-io Specification

## Purpose

Defines how datencafe obtains external datasets — open-data URLs, spreadsheet
files and other sources — including the two supported ways of overcoming
browser CORS restrictions, so that learners can load real open data with or
without a server.

## Requirements

### Requirement: Excel ingestion via in-house reader
The application SHALL read Excel (.xlsx) files using the in-house xlsxReader
library, replacing the SheetJS `xlsx` package, and SHALL support worksheet
selection and shared-string resolution. Worksheet selection SHALL resolve the
worksheet part through the workbook relationships (sheet `r:id` -> package
relationship target) so that the data returned always corresponds to the
requested sheet, even when sheet ids and worksheet file names disagree.

#### Scenario: Read worksheet
- **WHEN** the user loads an .xlsx file and selects a worksheet
- **THEN** its rows are parsed with correct header and cell values

#### Scenario: Missing SheetJS
- **WHEN** the runtime dependency manifest is reviewed
- **THEN** the `xlsx` package is absent and xlsxReader is used instead

#### Scenario: Sheet id differs from worksheet file name
- **WHEN** an .xlsx file contains a sheet whose `sheetId` does not match the
  ordinal of its worksheet package part (e.g. `sheetId="3"` with data in
  `sheet1.xml`, as in the RegioMovePort POI 2023 export with sheet `POI Liste`)
- **THEN** the named sheet's own data is read from the part named in the
  workbook relationships, with no error

#### Scenario: Non-first sheet selected in multi-sheet workbook
- **WHEN** the user selects a non-first sheet whose relationship target does
  not match the `sheetId`-derived file name (e.g. `public/data/bad.xlsx`,
  sheet `Kohlendioxid-Daten`, `sheetId="17"`, target `sheet2.xml`)
- **THEN** the returned table is the selected sheet's data, not another
  sheet's data and not an error

#### Scenario: Relationships mapping unavailable
- **WHEN** an .xlsx package has no `xl/_rels/workbook.xml.rels` entry for the
  sheet's `r:id` (or the relationships part is missing entirely)
- **THEN** worksheet reading falls back to the legacy
  `xl/worksheets/sheet<sheetId>.xml` path instead of failing outright

### Requirement: Dataset load strategy
The application SHALL attempt to load a dataset directly (browser fetch), and
when direct load fails due to CORS SHALL offer, in order, a login+proxy path
(when available) and a manual download/upload path (always available).

#### Scenario: Direct load succeeds
- **WHEN** a dataset URL is reachable under normal CORS rules
- **THEN** the data is loaded in the browser without a proxy

#### Scenario: Direct load blocked
- **WHEN** a dataset URL cannot be loaded directly because of CORS
- **THEN** the application offers the proxy path when the user is logged in, otherwise the manual download/upload path

### Requirement: Authenticated proxy path
When a login is available, the application SHALL fetch external resources
through a same-origin proxy that authenticates the request with a signed token,
and SHALL reject requests whose token signature or validity cannot be verified.

#### Scenario: Authenticated proxy fetch
- **WHEN** a logged-in user loads a CORS-blocked dataset
- **THEN** the proxy returns the resource using a token whose signature and expiry are verified server-side

#### Scenario: Invalid or forged token
- **WHEN** a request carries a token with an invalid signature or expired claims
- **THEN** the proxy rejects it with an authentication error and returns no data

#### Scenario: Server-side request forgery blocked
- **WHEN** a proxy request targets a non-allow-listed host or an internal/private address
- **THEN** the proxy refuses to fetch it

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

### Requirement: Upload filename convention
The download/upload bridge SHALL tag every serverless download with the
requesting node's id using the fixed pattern `datencafe-<nodeId>-<originalName>`
so that a later upload can be matched back to that node automatically.

#### Scenario: Round trip by filename
- **WHEN** a file downloaded for a node is uploaded unchanged
- **THEN** its name is sufficient to identify the waiting node, with no user input required

#### Scenario: Preserved extension and type
- **WHEN** the download/upload name is produced
- **THEN** the original file extension is preserved so the content is parsed with the correct reader (csv/json/xlsx)

### Requirement: Live data via WebSocket (streaming source)
The application SHALL keep its experimental real-time source: a node that streams
live data into a pipeline over a WebSocket, subscribing to a topic on a
configurable endpoint with per-node credentials, appending each received message
as a row (with a relative timestamp) to its output, and re-signalling downstream
nodes so attached views update per message.

#### Scenario: Connect and stream
- **WHEN** the user enables the real-time node with an endpoint, topic, device and password
- **THEN** it subscribes and appends each incoming message as a new row, and connected views update

#### Scenario: Configurable endpoint
- **WHEN** the real-time node's endpoint is configured
- **THEN** it uses that endpoint rather than a hardcoded host, so the demo is not tied to one server

#### Scenario: Stop and teardown
- **WHEN** the user disables the node or removes it
- **THEN** it unsubscribes, closes the connection and releases its provider

#### Scenario: Restored design does not auto-connect
- **WHEN** a saved design containing a real-time node is loaded
- **THEN** its configuration is restored but it does not connect until the user enables it

### Requirement: No committed secrets or host paths
The server-side proxy components SHALL NOT contain committed credentials,
private keys, or hardcoded absolute filesystem paths, and SHALL be configurable
per deployment.

#### Scenario: Repository scan
- **WHEN** the repository is scanned for secrets and hardcoded paths
- **THEN** no credential, key material or deployment-specific absolute path is present

### Requirement: Excel loader publishes library-stripped tables
The Excel loader SHALL publish tables without fully-empty rows and columns,
relying on xlsxReader's strip semantics (fully-empty rows and columns are
removed upstream; empty cells within retained rows and columns are kept),
and SHALL NOT publish a loader-level empty-row warning or expose a
row-cleaning toggle.

#### Scenario: Styled-but-empty rows are gone upstream
- **WHEN** a sheet ends with rows that carry no value-bearing cells (e.g.
  styled placeholders) between or after content rows, possibly with a
  units row retained
- **THEN** the published table contains only the content rows in order,
  no empty-row warning rides meta, and no dropEmpty option exists on the
  node

#### Scenario: Fully-empty column dropped, empty cells kept
- **WHEN** a sheet carries a column that holds no value in any row while
  neighbouring columns do
- **THEN** that column is absent from the published table and empty cells
  inside retained rows and columns still come through as empty values

#### Scenario: Clean sheet still loads without warnings
- **WHEN** a sheet without any fully-empty rows or columns is loaded
- **THEN** the published table matches the sheet's content and metadata
  carries no empty-row warning

### Requirement: Multi-sheet workbook selection in the loader config
The Excel loader configuration dialog SHALL show the loaded workbook's
worksheet names as a selectable value list (blank stays the pick-first-sheet
fallback); a stored value that no longer exists SHALL resolve to the first
sheet; a loader without a loaded workbook SHALL keep the free-text fallback.

#### Scenario: Multi-sheet workbook
- **WHEN** a workbook with several worksheets is loaded (URL or file) and the
  config dialog opens
- **THEN** the sheet option offers the worksheet names from the loaded
  workbook as choices (e.g. the six Bruchsal sheet names from the warning
  alert)

#### Scenario: Stale stored value
- **WHEN** the stored sheet name no longer matches any worksheet
- **THEN** the dialog resolves the option to the first worksheet

#### Scenario: No workbook loaded
- **WHEN** the config dialog opens before any file was loaded
- **THEN** the sheet option stays a free-text field

### Requirement: Proxy domain gate

Every outbound relay of the same-origin read stack (`corsProxyExec2.php`
and the GENESIS bridge) SHALL resolve its target hostname through a
shared domain gate in `proxyGuard.php` that applies, in order: the
scheme + allow-list + private-address SSRF verdict (existing), then the
deny file `basedir/blacklist.txt`, then the optional protected-domain
mechanism from `config.ini` `[DOMAINS]` where the value
`mechanism:section` names a credential mechanism:

- `userpass:<SECTION>` attaches the `username` and `password` HTTP
  headers from that config section (the GENESIS-Online transport
  shape),
- `bearer:<SECTION>` attaches the `Authorization: Bearer <token>`
  header from that section's `token` key,
- an unknown mechanism value MUST fail closed (500 config error, no
  credential-less relay of a protected host), and a host WITHOUT a
  `[DOMAINS]` entry relays exactly as before.

`blacklist.txt` is consulted only when it exists: one hostname per line,
`#` comments and blank lines skipped, optional leading dot matches
subdomains; a listed host is refused with 403 from every outbound relay
even when the allow-list would pass it.

#### Scenario: Blacklisted domain is refused

- **WHEN** `blacklist.txt` in the basedir lists `genesis.destatis.de`
  and the proxy receives a target URL on that host
- **THEN** the relay stops with 403 before any outbound request and the
  answer names the refusal (the allow-list is never reached)

#### Scenario: Blacklist file absent

- **WHEN** the basedir carries no `blacklist.txt`
- **THEN** every relay proceeds under the existing SSRF verdict alone
  (deny side is opt-in)

#### Scenario: Protected domain gets its credentials attached

- **WHEN** `[DOMAINS]` maps `genesis.destatis.de = userpass:GENESIS`
  and the relay targets a URL on that host
- **THEN** the outbound curl carries the `username`/`password` headers
  from `[GENESIS]` and the credential values appear in no response,
  log line, or loader URL

#### Scenario: Protected domain with unknown mechanism fails closed

- **WHEN** `[DOMAINS]` maps a host to an unknown value (neither
  `userpass:` nor `bearer:` prefix)
- **THEN** the relay answers a 500 config error naming the section/
  mechanism and performs NO outbound request

#### Scenario: Redirect cannot bypass the gate

- **WHEN** a relayed target answers an HTTP redirect to another host
- **THEN** the proxy does not follow it (existing behavior) and returns
  the redirect target bytes/headers only as far as curl already does
