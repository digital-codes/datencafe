<?php
declare(strict_types=1);

// accessLib.php (phase 08 hand-over round): ONE auth/config resolution for
// every /php endpoint, adopting digital-codes/rag_demo's public/php model:
//   basedir.txt  (in this php dir): one line = deployment working dir OUTSIDE
//                the web root; default /var/www/files/
//   access.ini   (in basedir): JTI(token id, public), FORCECHECK=1 to forbid
//                the localhost ./-file fallback, optional LOGFILE
//   users.csv    (in basedir): name,<bcrypt>[,role[,durationMinutes]]
//   public/private .pem (in basedir)
// Resolution rule (2026-12-12, owner requirement): when basedir.txt names a
// basedir that actually CONTAINS a file, that copy wins ALWAYS — access.ini,
// users.csv, .pem, config.ini alike, also on localhost. Otherwise, LOCAL
// access only, the ./-dev copies next to the php dir are used (unless
// FORCECHECK=1 forbids that fallback). Remote callers without a usable
// basedir get a fail-safe "no config path" 500. The former config.php
// fallback is REMOVED. Localhost detection covers ::1 (IPv6) as well as
// 127.0.0.1.

function accessIsLocalhost(): bool
{
    $ip = $_SERVER['REMOTE_ADDR'] ?? '';
    return ($_SERVER['SERVER_NAME'] ?? '') === 'localhost'
        || $ip === '127.0.0.1'
        || $ip === '::1';
}

function accessBasedir(): string
{
    static $basedir = null;
    if ($basedir !== null) return $basedir;
    $basedir = '/var/www/files/';
    $basedirFile = __DIR__ . '/basedir.txt';
    if (is_readable($basedirFile)) {
        $c = trim((string) @file_get_contents($basedirFile), "\"' \t\n\r\0\x0B");
        if ($c !== '') $basedir = $c;
    }
    $basedir = rtrim($basedir, "/\\") . '/';
    return $basedir;
}

function accessIni(): array
{
    // sectioned ([PROXY] etc.) + typed; no static cache: config files are
    // small; deployments reload by edit
    $b = accessBasedir();
    $basedirIni = @parse_ini_file($b . 'access.ini', true, INI_SCANNER_TYPED) ?: [];
    if (is_file($b . 'access.ini') || !accessIsLocalhost()) {
        // deployed basedir access.ini governs everywhere (local runs too)
        return $basedirIni;
    }
    // localhost without a basedir copy: ./-dev ini (its FORCECHECK entry
    // can forbid the ./-file fallback — accessFiles honours it)
    return @parse_ini_file(__DIR__ . '/access.ini', true, INI_SCANNER_TYPED) ?: [];
}

// config.ini (LOCAL/REMOTE tier + SEARCH/DEBUG settings): basedir copy wins when
// it exists; otherwise the ./-dev copy next to the php dir
function accessConfigIniFile(): string
{
    $b = accessBasedir() . 'config.ini';
    return is_file($b) ? $b : __DIR__ . '/config.ini';
}

// file map with the documented precedence:
//   1. basedir copy whenever basedir.txt is set and the file exists there
//      (access.ini, users.csv, .pem — ALWAYS, local runs included);
//   2. otherwise, LOCAL access only: the ./-dev copies next to the php dir
//      (unless access.ini FORCECHECK=1 forbids the dev fallback);
//   3. otherwise the canonical basedir path is returned and every endpoint
//      fails safe with a "no config path" 500 (the old config.php fallback
//      is REMOVED — see accessFiles() callers).
function accessFiles(): array
{
    $dev = accessIsLocalhost() && empty(accessIni()['FORCECHECK']);
    $b = accessBasedir();

    $names = [
        'csv'     => 'users.csv',
        'public'  => 'public.pem',
        'private' => 'private.pem',
        'access'  => 'access.ini',
    ];
    $files = ['basedir' => $b];
    foreach ($names as $key => $name) {
        if (is_file($b . $name)) {
            $files[$key] = $b . $name;
        } elseif ($dev && is_file(__DIR__ . '/' . $name)) {
            $files[$key] = __DIR__ . '/' . $name; // local dev convenience
        } else {
            $files[$key] = $b . $name; // triggers the endpoint fail-safe 500
        }
    }
    // jti comes from access.ini only
    $files['jti'] = (string) (accessIni()['JTI'] ?? '');
    return $files;
}

// fail-safe predicate shared by every endpoint: the deployment must provide
// a readable token-verifying setup, otherwise answer "no config path"
function accessConfigOk(array $files): bool
{
    return $files['jti'] !== '' && is_file($files['public']);
}

// shared debug-file logging, configured in config.ini [DEBUG]:
//   debug = true|false (default false), logfile = absolute path OUTSIDE the
//   web root (default <basedir>agent.log). Never written when disabled.
function debugLog(string $message): void
{
    // re-read per call: the flag and path must follow config edits instantly
    $iniFile = accessConfigIniFile();
    if (!is_file($iniFile)) return;
    $ini = @parse_ini_file($iniFile, true, INI_SCANNER_TYPED);
    $d = is_array($ini['DEBUG'] ?? null) ? $ini['DEBUG'] : [];
    if (empty($d['debug'])) return;
    $logFile = (string) ($d['logfile'] ?? '');
    if ($logFile === '') $logFile = accessBasedir() . 'agent.log';
    $dir = realpath(dirname($logFile)) ?: '';
    if ($dir === '' || str_starts_with($dir, realpath(__DIR__))) {
        // refuse in-web-root logs (phase-05 convention)
        return;
    }
    @file_put_contents($logFile, '[' . date('Y-m-d H:i:s') . '] ' . $message . "\n", FILE_APPEND | LOCK_EX);
}
