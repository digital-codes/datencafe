# Delta spec — dataset-io (add-proxy-domain-gate)

## ADDED Requirements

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
