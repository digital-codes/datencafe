<?php
declare(strict_types=1);

// accessLib.php (phase 08 hand-over round): ONE auth/config resolution for
// every /php endpoint, adopting digital-codes/rag_demo's public/php model:
//   basedir.txt  (in this php dir): one line = deployment working dir OUTSIDE
//                the web root; default /var/www/files/
//   access.ini   (in basedir): JTI(token id secret), FORCECHECK=1 to forbid
//                the localhost ./-file fallback, optional LOGFILE
//   users.csv    (in basedir): name,<bcrypt>[,role[,durationMinutes]]
//   public/private .pem (in basedir)
// Localhost runs may use the files next to the php dir instead — unless
// FORCECHECK=1 is set. Existing config.php deployments keep working: values
// NOT present in access.ini fall back to config.php.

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
    // no static cache: config files are small; deployments reload by edit
    $forceCheck = ($_SERVER['SERVER_NAME'] ?? '') === 'localhost'
        || ($_SERVER['REMOTE_ADDR'] ?? '') === '127.0.0.1';
    if (!$forceCheck) {
        // remote callers always read the basedir copy
        $ini = @parse_ini_file(accessBasedir() . 'access.ini', false, INI_SCANNER_TYPED) ?: [];
        return $ini;
    }
    // localhost: prefer the ./-dev files unless FORCECHECK forbids them
    $local = @parse_ini_file(__DIR__ . '/access.ini', false, INI_SCANNER_TYPED) ?: [];
    $basedirIni = @parse_ini_file(accessBasedir() . 'access.ini', false, INI_SCANNER_TYPED) ?: [];
    $ini = !empty($local['FORCECHECK'])
        ? array_merge($basedirIni, ['FORCECHECK' => true])
        : array_merge($basedirIni, $local);
    return $ini;
}

// file map with the documented precedence:
// access.ini/basedir first, localhost ./-dev files second, config.php last
function accessFiles(): array
{
    $cfgFile = __DIR__ . '/config.php';
    $cfg = is_file($cfgFile) ? (require $cfgFile) : [];
    $forceCheck = ($_SERVER['SERVER_NAME'] ?? '') === 'localhost'
        || ($_SERVER['REMOTE_ADDR'] ?? '') === '127.0.0.1';
    $allowLocal = $forceCheck && empty(accessIni()['FORCECHECK']);
    $b = accessBasedir();

    $files = [
        'csv'     => $allowLocal ? (__DIR__ . '/users.csv') : ($b . 'users.csv'),
        'public'  => $allowLocal ? (__DIR__ . '/public.pem') : ($b . 'public.pem'),
        'private' => $allowLocal ? (__DIR__ . '/private.pem') : ($b . 'private.pem'),
        'access'  => $allowLocal ? (__DIR__ . '/access.ini') : ($b . 'access.ini'),
        'basedir' => $b,
    ];
    // config.php fallbacks for deployments that never wrote access.ini/basedir
    if (!empty($cfg['users_csv']) && !is_file($files['csv'])) $files['csv'] = (string) $cfg['users_csv'];
    if (!empty($cfg['public_pem']) && !is_file($files['public'])) $files['public'] = (string) $cfg['public_pem'];
    if (!empty($cfg['private_pem']) && !is_file($files['private'])) $files['private'] = (string) $cfg['private_pem'];
    // jti: access.ini JTI wins, else config.php
    $files['jti'] = (string) (accessIni()['JTI'] ?? ($cfg['jti_claim'] ?? ''));
    return $files;
}

// shared debug-file logging, configured in config.ini [DEBUG]:
//   debug = true|false (default false), logfile = absolute path OUTSIDE the
//   web root (default <basedir>agent.log). Never written when disabled.
function debugLog(string $message): void
{
    // re-read per call: the flag and path must follow config edits instantly
    $iniFile = __DIR__ . '/config.ini';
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
