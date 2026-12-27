# Spec Delta

## ADDED Requirements

### Requirement: Anonymous search path

The search endpoint SHALL accept search-only requests without a valid
JWT: missing or invalid credentials are served as anonymous searches
with the normal contract instead of 401. JWT-present requests keep
byte-identical behavior; every other endpoint (model relay, proxy,
genesis) keeps its JWT gate; facet body validation applies identically
to anonymous requests.

#### Scenario: Anonymous search succeeds
- **WHEN** a POST without any Authorization header sends a search body
  (query, rows, optional facet filters)
- **THEN** the endpoint answers the full search contract (results with
  all bounded metadata keys, facet object when requested) exactly like
  an authorized request

#### Scenario: Invalid credentials fall back to the public path
- **WHEN** a request carries a malformed or expired JWT plus a valid
  search body
- **THEN** the endpoint answers as an anonymous search (200) instead of
  401, treating the body as search-only

#### Scenario: Authorized requests unchanged
- **WHEN** a request carries a valid JWT
- **THEN** the answer is byte-identical to the pre-change behavior
  (page bounds, facet caps and metadata keys, no added note)

#### Scenario: Other endpoints stay JWT-gated
- **WHEN** an anonymous request hits the model relay or the proxy
  without credentials
- **THEN** it is refused 401 exactly as before; only the search
  endpoint answers publicly

#### Scenario: Facet validation applies anonymously
- **WHEN** an anonymous request sends malformed facet filters
- **THEN** the endpoint answers 400 before any embedding or database
  work, like an authorized malformed request

### Requirement: Anonymous rows bound

Anonymous requests SHALL be bounded by a deployment-configurable rows
cap (config `[SEARCH]`, default 25); a capped answer SHALL state the
bound via an explicit response note. Authorized requests are never
capped or annotated by it.

#### Scenario: Capped answer names the bound
- **WHEN** an anonymous request asks for more rows than the configured
  cap (default 25)
- **THEN** the answer returns at most the capped row count AND carries
  an explicit note naming the cap, so the client can state the bound

#### Scenario: Authorized answers untied from the cap
- **WHEN** an authorized request asks for more rows than the
  anonymous cap
- **THEN** the existing page bounds apply and no cap note is added

### Requirement: Hourly embedding budget for anonymous searches

Anonymous search requests SHALL stay under an hourly embedding budget
(config `[SEARCH] embHourlyCap`, default 100 per UTC clock hour, enforced
before the embedding call); over the budget answers 429 with an explicit
error. Valid-JWT clients SHALL keep unlimited embedding calls. The
facets-only bootstrap (no embedding) is unaffected. If the budget counter
cannot be maintained, anonymous searches fail closed with 503.

#### Scenario: Anonymous spend is bounded per hour
- **WHEN** anonymous searches exceed the configured hourly embedding cap
  within one UTC clock hour
- **THEN** the request over the budget answers 429 naming the limit
  before any embedding call, and the next hour resets the budget

#### Scenario: Logged-in clients are unlimited
- **WHEN** a request carries a valid JWT after the anonymous budget is
  exhausted
- **THEN** the search embeds and answers normally (no budget applies)

#### Scenario: Facets-only bootstrap skips the budget
- **WHEN** an facets-only request (no embedding call) runs
- **THEN** the budget counter neither gates nor increments
