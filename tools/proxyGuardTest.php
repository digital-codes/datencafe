<?php
declare(strict_types=1);

// CLI harness for the proxy SSRF guard (phase 05). Not web-served.
// Run: php tools/proxyGuardTest.php
// Uses no curl — only the guard functions from the php endpoints dir
// (server: <repo>/php deployed bundle; repo: public/php dev copy).
// Exit code 0 = whole matrix green.

$PHPDIR = is_dir(__DIR__ . '/../php') ? __DIR__ . '/../php' : __DIR__ . '/../public/php';
require $PHPDIR . '/proxyGuard.php';

function expectVerdict(string $url, bool $okExpected, int $codeExpected, string $label, array $overrides = []): void {
    // allow-list override (proxyGuard accepts an explicit list because the
    // production list comes from access.ini [PROXY] via accessLib)
    $allowList = $overrides['allowed_hosts'] ?? null;
    $v = verifyProxyTarget($url, $allowList);
    $ok = ($v['ok'] === $okExpected) && (!$okExpected || $v['code'] === 200) && ($okExpected || $codeExpected === 0 || $v['code'] === $codeExpected);
    printf("%-58s %s (code %d, %s)\n", $label, $ok ? 'PASS' : 'FAIL', $v['code'], $v['msg']);
    if (!$ok) {
        fwrite(STDERR, "expected ok=" . var_export($okExpected, true) . " code=$codeExpected for $url\n");
        exit(1);
    }
}

// --- private/reserved/internal: refused unconditionally (even with ['*']) ---
expectVerdict('http://127.0.0.1/secret',        false, 403, 'loopback refused');
expectVerdict('http://localhost/x',             false, 403, 'localhost by name refused (resolves to loopback)');
expectVerdict('http://10.1.2.3/x',              false, 403, 'RFC1918 10/8 refused');
expectVerdict('http://192.168.178.5/x',         false, 403, 'RFC1918 192.168/16 refused');
expectVerdict('http://172.16.9.9/x',            false, 403, 'RFC1918 172.16/12 refused');
expectVerdict('http://169.254.169.254/meta',    false, 403, 'link-local metadata refused');
expectVerdict('http://0.0.0.0/x',               false, 403, '0/8 refused');
expectVerdict('http://[::1]/x',                 false, 403, 'IPv6 loopback refused');
expectVerdict('http://[fe80::1]/x',             false, 403, 'IPv6 link-local refused');
expectVerdict('http://[fd00::1]/x',             false, 403, 'IPv6 ULA refused');
expectVerdict('http://[::ffff:10.0.0.1]/x',     false, 403, 'IPv4-mapped IPv6 refused');
expectVerdict('http://192.168.x.y',             false, 400, 'garbage host refused (does not resolve)');

// --- schemes ---
expectVerdict('file:///etc/passwd',             false, 400, 'file:// scheme refused');
expectVerdict('ftp://example.com/file',         false, 400, 'ftp:// scheme refused');
expectVerdict('data://text/plain,x',            false, 400, 'data:// scheme refused');

// --- public hosts allowed with the shipped default ['*'] ---
expectVerdict('https://example.com/data.csv',   true, 200, 'public https OK (default allow-list)');
expectVerdict('http://example.com:8080/a.json', true, 200, 'public http OK');

// --- allow-list pinning ---
$pin = ['allowed_hosts' => ['example.com', '.karlsruhe.de']];
expectVerdict('https://example.com/x',          true, 200, 'pinned exact host OK', $pin);
expectVerdict('https://transparenz.karlsruhe.de/x', true, 200, 'pinned subdomain OK', $pin);
expectVerdict('https://evil.example.net/x',     false, 403, 'off-allow-list host refused', $pin);
expectVerdict('https://notexample.com/x',       false, 403, 'prefix lookalike refused', $pin);

// --- private range refused EVEN when explicitly allow-listed ---
$bad = ['allowed_hosts' => ['*']];
expectVerdict('http://10.0.0.1/x',              false, 403, 'allow-list cannot override private refusal', $bad);

// ====================================================================
// domain gate (add-proxy-domain-gate): deny file + [DOMAINS] mechanisms
// ====================================================================

// temp deny file (exact + dot subdomain + comments + scheme tolerance)
$denyFile = tempnam(sys_get_temp_dir(), 'gd');
file_put_contents($denyFile, "# deny list\nexample.org\n.bad.io\n# comment line\n\nhttps://strip-scheme.io/path\n", LOCK_EX);
$deny = proxyDenyList($denyFile, '/tmp/');
expect(count($deny) === 3, 'deny file parsed: host, .sub, scheme/path entry stripped (count ' . count($deny) . ')');
expect(deniesHost($deny, 'example.org'), 'deny exact hit');
expect(deniesHost($deny, 'sub.bad.io'), 'deny dot-subdomain hit');
expect(!deniesHost($deny, 'example.com'), 'deny miss on lookalike');
expect(proxyDenyList('/tmp/no-such-blacklist-' . getmypid()) === [], 'absent deny file = empty list (deny side opt-in)');

// verdict-style checks stay intact: deny beats the allow-list, and a
// non-listed host still verifies under the pinned list
expectVerdict('https://example.org/x', true, 200, 'verdict itself still ok (deny acts at the relay layer)');

// [DOMAINS] mechanism resolution (override ini, no real config read —
// the override array replaces the FULL config: [DOMAINS] + sections)
$cfg = [
    'DOMAINS' => [
        'genesis.destatis.de' => 'userpass:GENESIS',
        'api.example.org' => 'bearer:TOK',
        'y.io' => 'userpass',
        'z.io' => 'userpass:EMPTY',
        't.io' => 'bearer:EMPTY',
    ],
    'GENESIS' => ['username' => 'u1', 'password' => 'p1'],
    'TOK' => ['token' => 'abc'],
    'EMPTY' => [],
];
$userpass = domainMechanismFor('genesis.destatis.de', $cfg);
expect($userpass !== null && $userpass['mechanism'] === 'userpass' && $userpass['section'] === 'GENESIS', 'userpass mechanism resolved');
$cred = domainCredentials($userpass, $cfg);
expect($cred['ok'] && $cred['headers'] === ['username: u1', 'password: p1'], 'userpass credentials attach as headers');
$bearer = domainMechanismFor('api.example.org', $cfg);
$bc = domainCredentials($bearer, $cfg);
expect($bc['ok'] && $bc['headers'] === ['Authorization: Bearer abc'], 'bearer mechanism attaches the token header');
expect(domainMechanismFor('other.example.net', $cfg) === null, 'unlisted host resolves no mechanism (relay as before)');
$dotMech = domainMechanismFor('subs.destatis.de', ['DOMAINS' => ['.destatis.de' => 'userpass:GENESIS']]);
expect($dotMech !== null && $dotMech['host'] === 'subs.destatis.de', 'leading-dot [DOMAINS] entry covers subdomains');
// fail-closed: unknown mechanism, malformed value, incomplete section
$unk = domainMechanismFor('x.io', ['DOMAINS' => ['x.io' => 'magic:SEC']]);
$unkC = domainCredentials($unk);
expect(!$unkC['ok'] && $unkC['code'] === 500 && str_contains($unkC['msg'], 'unknown credential mechanism'), 'unknown mechanism fails closed (500)');
$mal = domainMechanismFor('y.io', $cfg);
expect($mal['malformed'] === true && !domainCredentials($mal, $cfg)['ok'], 'malformed entry (no section) fails closed');
$inc = domainCredentials(domainMechanismFor('z.io', $cfg), $cfg);
expect(!$inc['ok'] && str_contains($inc['msg'], 'incomplete'), 'incomplete userpass section fails closed');
$incT = domainCredentials(domainMechanismFor('t.io', $cfg), $cfg);
expect(!$incT['ok'] && str_contains($incT['msg'], 'incomplete'), 'incomplete bearer section fails closed');

@unlink($denyFile);

function expect(bool $cond, string $label): void
{
    printf("%-58s %s\n", $label, $cond ? 'PASS' : 'FAIL');
    if (!$cond) {
        fwrite(STDERR, "failed: $label\n");
        exit(1);
    }
}

echo "all guard matrix cases passed\n";
