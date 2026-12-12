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
    // strip bracketed IPv6 literal for the allow-list compare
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
        return ['ok' => false, 'code' => 403, 'msg' => 'Host not allowed'];
    }

    // literal IP: check directly; otherwise resolve and check every record
    $literal = filter_var($bare, FILTER_VALIDATE_IP);
    if ($literal !== false) {
        if (refusesHost($bare)) {
            return ['ok' => false, 'code' => 403, 'msg' => 'Internal address refused'];
        }
        return ['ok' => true, 'code' => 200, 'msg' => ''];
    }
    $records = @dns_get_record($host, DNS_A + DNS_AAAA);
    if ($records === false || count($records) === 0) {
        return ['ok' => false, 'code' => 400, 'msg' => 'Host does not resolve'];
    }
    $found = false;
    foreach ($records as $rec) {
        if (isset($rec['ip'])) {
            $found = true;
            if (refusesHost($rec['ip'])) {
                return ['ok' => false, 'code' => 403, 'msg' => 'Internal address refused'];
            }
        }
        if (isset($rec['ipv6'])) {
            $found = true;
            if (refusesHost($rec['ipv6'])) {
                return ['ok' => false, 'code' => 403, 'msg' => 'Internal address refused'];
            }
        }
    }
    if (!$found) {
        return ['ok' => false, 'code' => 400, 'msg' => 'Host does not resolve'];
    }
    return ['ok' => true, 'code' => 200, 'msg' => ''];
}

