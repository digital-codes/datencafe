<?php

declare(strict_types=1);

// SSRF guard (phase 05) — shared by corsProxyExec2.php.
// Refuse non-http(s) schemes, hosts outside the configured allow-list and
// ANY private/reserved address (unconditional, independent of the
// allow-list). Literal IP URLs skip DNS but run through the same check;
// resolvable hostnames have every DNS answer checked. Redirects are not
// followed (see curl options in corsProxyExec2.php), so the check cannot be
// bypassed by a redirect.
//
// The allow-list comes from access.ini [PROXY] (via accessLib), NOT from
// the removed config.php. access.ini lives in the basedir (outside the web
// root); hosts are matched exactly, dot-prefixed entries match subdomains.

require_once __DIR__ . '/accessLib.php';

// allow-list from access.ini [PROXY] allowedHosts[] ; default like phase 05:
// '*' = any public host (private addresses are ALWAYS refused regardless)
function accessProxyAllowList(): array
{
    $sec = accessIni()['PROXY'] ?? [];
    if (is_array($sec) && !empty($sec['allowedHosts'])) {
        $list = is_array($sec['allowedHosts']) ? $sec['allowedHosts'] : [$sec['allowedHosts']];
        return $list;
    }
    return ['*'];
}

// ---- domain gate (add-proxy-domain-gate) --------------------------------
// deny side: basedir/blacklist.txt, ONLY when the file is present. One
// hostname per line ('hostname' or '.hostname' for subdomains), '#'
// comments and blank lines skipped. A listed host is refused by every
// outbound /php/ relay even when the allow-list would pass it.
function proxyDenyList(?string $file = null, ?string $basedir = null): array
{
    $path = $file ?? (($basedir ?? accessBasedir()) . 'blacklist.txt');
    if (!is_file($path) || !is_readable($path)) {
        return [];
    }
    $deny = [];
    foreach ((file($path, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES) ?: []) as $line) {
        $line = strtolower(trim($line));
        if ($line === '' || $line[0] === '#') continue;
        // tolerate scheme/path noise — keep the host part only; a leading
        // dot marks the subdomain form (strip it BEFORE the hostname
        // filter, which rejects leading dots)
        $rest = preg_replace('#^[a-z0-9+.\-]+://#i', '', $line);
        $sub = $rest !== '' && $rest[0] === '.';
        $rest = ltrim($rest, '.');
        $host = strtolower((string) (parse_url('//' . $rest, PHP_URL_HOST) ?: ''));
        if ($host !== '' && filter_var($host, FILTER_VALIDATE_DOMAIN, FILTER_FLAG_HOSTNAME)) {
            $deny[] = ($sub ? '.' : '') . $host;
        }
    }
    return $deny;
}

function deniesHost(array $deny, string $host): bool
{
    $host = strtolower(trim($host, '[]'));
    foreach ($deny as $entry) {
        if ($entry[0] === '.') {
            if (str_ends_with($host, $entry) || $host === substr($entry, 1)) {
                return true;
            }
        } elseif ($host === $entry) {
            return true;
        }
    }
    return false;
}

// config for the domain gate — same precedence as every /php endpoint;
// $override replaces the WHOLE ini (test harness: [DOMAINS] + credential
// sections in one array, no real config file read)
function domainConfigIni(?array $override = null): array
{
    if (is_array($override)) {
        return $override;
    }
    $iniFile = accessConfigIniFile();
    return is_file($iniFile) ? (@parse_ini_file($iniFile, true, INI_SCANNER_TYPED) ?: []) : [];
}

// protected side: config.ini [DOMAINS] "host = MECHANISM:SECTION" — exact
// host first, then leading-dot subdomain entries. null = host is not
// protected (relays exactly as before).
function domainMechanismFor(string $host, ?array $configOverride = null): ?array
{
    $host = strtolower(trim($host, '[]'));
    if ($host === '') return null;
    $dom = domainConfigIni($configOverride)['DOMAINS'] ?? [];
    if (!is_array($dom) || $dom === []) return null;
    foreach ($dom as $pattern => $value) {
        $pattern = strtolower(trim((string) $pattern));
        $value = trim((string) $value);
        if ($pattern === '' || $value === '') continue;
        if ($pattern[0] === '.') {
            $hit = str_ends_with($host, $pattern) || $host === substr($pattern, 1);
        } else {
            $hit = $host === $pattern;
        }
        if ($hit) {
            $pos = strpos($value, ':');
            if ($pos === false) {
                return ['host' => $host, 'pattern' => $pattern, 'mechanism' => $value, 'section' => '', 'malformed' => true];
            }
            return ['host' => $host, 'pattern' => $pattern, 'mechanism' => substr($value, 0, $pos), 'section' => substr($value, $pos + 1), 'malformed' => false];
        }
    }
    return null;
}

// resolve the credentials for a resolved mechanism. userpass = the
// GENESIS-Online transport: HTTP headers username/password from the
// named config section; bearer = Authorization header from the section's
// token key. Verdict-style return; ok=false is a FAIL-CLOSED config
// error (the caller must refuse the relay, never send it uncredentialed).
function domainCredentials(array $mech, ?array $configOverride = null): array
{
    if (!empty($mech['malformed']) || $mech['section'] === '') {
        return ['ok' => false, 'code' => 500, 'msg' => 'malformed [DOMAINS] entry for ' . ($mech['host'] ?? '?') . ': expected "mechanism:section"'];
    }
    if (!in_array($mech['mechanism'], ['userpass', 'bearer'], true)) {
        return ['ok' => false, 'code' => 500, 'msg' => 'unknown credential mechanism "' . $mech['mechanism'] . '" for ' . $mech['host'] . ' (section ' . $mech['section'] . ')'];
    }
    $ini = domainConfigIni($configOverride);
    $sec = is_array($ini[$mech['section']] ?? null) ? $ini[$mech['section']] : [];
    if ($mech['mechanism'] === 'userpass') {
        $user = (string) ($sec['username'] ?? $sec['user'] ?? '');
        $pass = (string) ($sec['password'] ?? '');
        if ($user === '' || $pass === '') {
            return ['ok' => false, 'code' => 500, 'msg' => 'credential section [' . $mech['section'] . '] incomplete (username/password missing) for ' . $mech['host']];
        }
        return ['ok' => true, 'headers' => ['username: ' . $user, 'password: ' . $pass]];
    }
    $token = (string) ($sec['token'] ?? '');
    if ($token === '') {
        return ['ok' => false, 'code' => 500, 'msg' => 'credential section [' . $mech['section'] . '] incomplete (token missing) for ' . $mech['host']];
    }
    return ['ok' => true, 'headers' => ['Authorization: Bearer ' . $token]];
}

// ---- SSRF guard (phase 05) --------------------------------------------
// Refuse non-http(s) schemes, hosts outside the configured allow-list and
// ANY private/reserved address (unconditional, independent of the
// allow-list). Literal IP URLs skip DNS but run through the same check;
// resolvable hostnames have every DNS answer checked. Redirects are not
// followed (see curl options below), so the check cannot be bypassed by a
// redirect.

function refusesHost(string $ip): bool
{
    // hoisted ranges as (subnet, mask bits):
    $blocked = [
        ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10],
        ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12],
        ['192.0.0.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15],
        ['224.0.0.0', 4], ['240.0.0.0', 4],
    ];
    foreach ($blocked as [$net, $bits]) {
        if (ip_in_subnet($ip, $net, $bits)) {
            return true;
        }
    }
    // (::1, fc00::/7 ULA, fe80::/10 link-local) + IPv4-mapped IPv6
    if (filter_var($ip, FILTER_VALIDATE_IP, FILTER_FLAG_IPV6)) {
        $packed = @inet_pton($ip);
        if ($packed === false) return true;
        $hex = bin2hex($packed);
        if (preg_match('/^0{30}01$/', $hex)) return true;                             // ::1
        if (preg_match('/^f[cd]/', $hex)) return true;                                // fc00::/7 ULA
        if (preg_match('/^fe[89ab]/', $hex)) return true;                             // fe80::/10 link-local
        if (preg_match('/^0{20}ffff/', $hex)) {                                       // IPv4-mapped
            // embedded v4: check against blocked ranges
            $v4 = long2ip(unpack('N', substr($packed, 12, 4))[1]);
            return refusesHost($v4);
        }
    }
    return false;
}

function ip_in_subnet(string $ip, string $net, int $bits): bool
{
    if (filter_var($ip, FILTER_VALIDATE_IP, FILTER_FLAG_IPV4) === false) return false;
    return (ip2long($ip) & ~((1 << (32 - $bits)) - 1)) === (ip2long($net) & ~((1 << (32 - $bits)) - 1));
}

// returns ['ok' => bool, 'code' => int, 'msg' => string] instead of exiting,
// so it is callable from a CLI harness as well. $allowList overrides the
// access.ini list (tools/proxyGuardTest.php pins lists that way).
function verifyProxyTarget(string $url, ?array $allowList = null): array
{
    $parts = parse_url($url);
    if ($parts === false || !isset($parts['scheme'], $parts['host'])) {
        return ['ok' => false, 'code' => 400, 'msg' => 'Invalid URL'];
    }
    $scheme = strtolower($parts['scheme']);
    if ($scheme !== 'http' && $scheme !== 'https') {
        return ['ok' => false, 'code' => 400, 'msg' => 'Unsupported scheme'];
    }
    $host = strtolower($parts['host']);
    // strip bracketed IPv6 literal for the allow-list compare; the bare
    // host also rides the verdict (add-proxy-domain-gate) so relays can
    // run the deny/mechanism checks without a second parse
    $bare = trim($host, '[]');

    // allow-list (access.ini [PROXY]): '*' = any public host; dot prefix
    // matches subdomains; private addresses are refused later regardless.
    $allowed = $allowList ?? accessProxyAllowList();
    $ok = false;
    foreach ($allowed as $pattern) {
        $pattern = strtolower(trim($pattern));
        if ($pattern === '*') { $ok = true; break; }
        if ($pattern[0] === '.') {
            if (str_ends_with($bare, $pattern) || $bare === substr($pattern, 1)) { $ok = true; break; }
        } elseif ($bare === $pattern) { $ok = true; break; }
    }
    if (!$ok) {
        return ['ok' => false, 'code' => 403, 'msg' => 'Host not allowed', 'host' => $bare];
    }

    // literal IP: check directly; otherwise resolve and check every record
    $literal = filter_var($bare, FILTER_VALIDATE_IP);
    if ($literal !== false) {
        if (refusesHost($bare)) {
            return ['ok' => false, 'code' => 403, 'msg' => 'Internal address refused', 'host' => $bare];
        }
        return ['ok' => true, 'code' => 200, 'msg' => '', 'host' => $bare];
    }
    $records = @dns_get_record($host, DNS_A + DNS_AAAA);
    if ($records === false || count($records) === 0) {
        return ['ok' => false, 'code' => 400, 'msg' => 'Host does not resolve', 'host' => $bare];
    }
    $found = false;
    foreach ($records as $rec) {
        if (isset($rec['ip'])) {
            $found = true;
            if (refusesHost($rec['ip'])) {
                return ['ok' => false, 'code' => 403, 'msg' => 'Internal address refused', 'host' => $bare];
            }
        }
        if (isset($rec['ipv6'])) {
            $found = true;
            if (refusesHost($rec['ipv6'])) {
                return ['ok' => false, 'code' => 403, 'msg' => 'Internal address refused', 'host' => $bare];
            }
        }
    }
    if (!$found) {
        return ['ok' => false, 'code' => 400, 'msg' => 'Host does not resolve', 'host' => $bare];
    }
    return ['ok' => true, 'code' => 200, 'msg' => '', 'host' => $bare];
}

