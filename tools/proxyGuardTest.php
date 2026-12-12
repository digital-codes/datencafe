<?php
declare(strict_types=1);

// CLI harness for the proxy SSRF guard (phase 05). Not web-served.
// Run: php tools/proxyGuardTest.php
// Uses no curl — only the guard functions from public/php/proxyGuard.php.
// Exit code 0 = whole matrix green.

require __DIR__ . '/../public/php/proxyGuard.php';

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

echo "all guard matrix cases passed\n";
