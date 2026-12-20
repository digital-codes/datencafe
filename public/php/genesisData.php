<?php
declare(strict_types=1);

// genesisData.php (add-genesis-live-search): read-only bridge to the
// GENESIS-Online RESTful/JSON API of the Statistische Bundesamt
// (https://genesis.destatis.de/genesisWS/rest/2020 — POST-only,
// x-www-form-urlencoded bodies; the credentials ride as HTTP HEADERS
// username/password on every gated service, find/find is open).
// The deployment config.ini [GENESIS] section (username/password, optional
// api/cachedir/csvttl) never leaves the server.
//
// Services (GET ?service=..., JSON body like agentSearch):
//   find  (JWT): anonymous passthrough to find/find — {term, category,
//          pagelength (1..200, default 50), language (de|en)}; the API
//          ignores any page parameter and reports no total — the browser
//          search sends one bounded request (bound note client-side).
//   data  (JWT): {code (e.g. 61241-0001), language?} — calls data/table
//          (default datencsv: Object.Content carries the whole table as
//          CSV text) and answers a bounded preview + counts + loaderUrl
//          + attribution; the live download is serialized (flock) and the
//          preview cache rides the CSV cache (csvttl seconds, default
//          86400) because the server policy (logincheck text) terminates
//          >3 parallel / >15-min requests.
//   meta  (JWT): {code, language?} — passthrough to metadata/statistic.
//   file  (NO JWT): GET-only loader bridge ?service=file&name=<code>&
//          language=de|en — unzips the data/tablefile ZIP attachment,
//          strips the 6 flat-file head lines (line 5 column header +
//          line 6 caption merge into one header row) and serves a clean
//          CSV (text/csv, CORS *). Deliberately open like every other
//          public CSV resource: it streams only cached PUBLIC destatis
//          data, contains no credentials, and the code/language params
//          are strictly whitelisted (no proxy/SSRF surface). A cache
//          miss without configured credentials answers 503.
// Answers: {status:'ok', ...} or {status:'error', error:'<de message>'};
// the gated services require the standard JWT (agentSearch pattern).

header("Access-Control-Allow-Headers: *");
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, POST, OPTIONS');

use Lcobucci\JWT\Token\Parser;
use Lcobucci\JWT\Validation\Validator;
use Lcobucci\JWT\Encoding\JoseEncoder;
use Lcobucci\JWT\Validation\Constraint\IdentifiedBy;
use Lcobucci\JWT\Validation\Constraint\LooseValidAt;
use Lcobucci\JWT\Encoding\CannotDecodeContent;
use Lcobucci\JWT\Token\InvalidTokenStructure;
use Lcobucci\JWT\Token\UnsupportedHeaderFound;
use Lcobucci\JWT\UnencryptedToken;
use Lcobucci\Clock\SystemClock;
use Lcobucci\JWT\Signer\Key\InMemory;
use Lcobucci\JWT\Signer\Rsa\Sha256;
use Lcobucci\JWT\Validation\Constraint\SignedWith;

require 'vendor/autoload.php';

require_once __DIR__ . '/accessLib.php';

function genesisOut(array $payload, int $code = 200): void
{
    http_response_code($code);
    header('Content-Type: application/json; charset=UTF-8');
    exit(json_encode($payload, JSON_UNESCAPED_UNICODE));
}

function genesisError(string $message, int $code = 502): void
{
    genesisOut(['status' => 'error', 'error' => $message], $code);
}

$__FILES = accessFiles();
if (!accessConfigOk($__FILES)) {
    genesisError('Server-Datenkohorte fehlt: basedir.txt + access.ini (JTI) + public.pem + users.csv im Basedir anlegen', 500);
}
$CONFIG['jti_claim'] = $__FILES['jti'];
$CONFIG['public_pem'] = $__FILES['public'];

if (!is_file(accessConfigIniFile())) {
    genesisError('Agent nicht konfiguriert: config.ini.example nach config.ini kopieren', 500);
}
$INI = parse_ini_file(accessConfigIniFile(), true, INI_SCANNER_TYPED);
$GENESIS = is_array($INI['GENESIS'] ?? null) ? $INI['GENESIS'] : [];
$API = preg_replace('#/$#', '', (string) ($GENESIS['api'] ?? 'https://genesis.destatis.de/genesisWS/rest/2020'));
$GUSER = (string) ($GENESIS['username'] ?? '');
$GPASS = (string) ($GENESIS['password'] ?? '');
$CACHE_DIR = rtrim((string) ($GENESIS['cachedir'] ?? ''), '/') ?: (accessBasedir() . 'genesis_cache');
$CSV_TTL = max(0, (int) ($GENESIS['csvttl'] ?? 86400));

// ---- request + param validation (strict whitelist, no proxy surface)

$service = (string) ($_GET['service'] ?? '');
$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
if ($method === 'OPTIONS') {
    http_response_code(204);
    exit();
}
if ($service !== 'file' && $method !== 'POST') {
    genesisError('nur GET ?service=file ist offen; die anderen Dienste brauchen POST + JWT', 405);
}
$language = ($method === 'POST' ? (string) ($_GET['language'] ?? '') : (string) ($_GET['language'] ?? ''));
$language = $language === 'en' ? 'en' : 'de';

// JWT gate (agentSearch pattern) — NOT applied to the open file bridge
if ($service !== 'file') {
    $authHeader = $_SERVER['HTTP_AUTHORIZATION']
        ?? (function_exists('apache_request_headers') ? (apache_request_headers()['Authorization'] ?? null) : null)
        ?? null;
    if (!$authHeader) {
        http_response_code(401);
        exit('Unauthorized');
    }
    $parser = new Parser(new JoseEncoder());
    try {
        $tok = $parser->parse(str_replace('Bearer ', '', $authHeader));
    } catch (CannotDecodeContent | InvalidTokenStructure | UnsupportedHeaderFound $e) {
        http_response_code(401);
        exit('Unauthorized');
    }
    assert($tok instanceof UnencryptedToken);
    $publicKey = file_get_contents($CONFIG['public_pem']);
    $check = InMemory::plainText($publicKey);
    $validator = new Validator();
    $ok = $validator->validate($tok, new SignedWith(new Sha256(), $check))
        && (string) ($CONFIG['jti_claim']) !== ''
        && $validator->validate($tok, new IdentifiedBy((string) $CONFIG['jti_claim']));
    if (!$ok) {
        http_response_code(401);
        exit('Unauthorized');
    }
    try {
        $validator->validate($tok, new LooseValidAt(new SystemClock(new DateTimeZone(date_default_timezone_get()))));
    } catch (\Throwable $e) {
        http_response_code(401);
        exit('Unauthorized');
    }
}

$body = $method === 'POST' ? (json_decode((string) file_get_contents('php://input'), true) ?? []) : [];

// one live call at a time: the destatis policy terminates >3 parallel
// requests per account — serialize the data/meta/file fetches with a lock
function genesisLock(): array
{
    global $CACHE_DIR;
    if (!is_dir($CACHE_DIR) && !@mkdir($CACHE_DIR, 0775, true) && !is_dir($CACHE_DIR)) {
        genesisError('Cache-Verzeichnis nicht anlegbar: ' . $CACHE_DIR, 500);
    }
    $fh = fopen($CACHE_DIR . '/.lock', 'c');
    $deadline = microtime(true) + 20.0;
    while (!flock($fh, LOCK_EX | LOCK_NB)) {
        if (microtime(true) > $deadline) {
            genesisError('GENESIS-Brückendienst beschäftigt — kurz warten und erneut aufrufen', 503);
        }
        usleep(250000);
    }
    return [$fh];
}

function genesisUnlock(array $lock): void
{
    if (isset($lock[0]) && is_resource($lock[0])) {
        flock($lock[0], LOCK_UN);
        fclose($lock[0]);
    }
}

// POST urlencoded to destatis; header credentials only where granted
function genesisCall(string $path, array $form, bool $withCreds): array
{
    global $API, $GUSER, $GPASS;
    $url = $API . $path;
    $ch = curl_init($url);
    $headers = ['Content-Type: application/x-www-form-urlencoded'];
    if ($withCreds) {
        if ($GUSER === '' || $GPASS === '') {
            genesisError('GENESIS-Konto nicht konfiguriert: [GENESIS] username/password in der Deployment-Config (config.ini) setzen — ohne Server nur die anonyme Suche', 503);
        }
        $headers[] = 'username: ' . $GUSER;
        $headers[] = 'password: ' . $GPASS;
    }
    curl_setopt_array($ch, [
        CURLOPT_POST => true,
        CURLOPT_POSTFIELDS => http_build_query($form),
        CURLOPT_HTTPHEADER => $headers,
        CURLOPT_USERAGENT => 'datencafe-workbench (info@datencafe.de)',
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_FOLLOWLOCATION => true,
        CURLOPT_TIMEOUT => 90,
    ]);
    $res = curl_exec($ch);
    $code = (int) curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
    $ct = (string) curl_getinfo($ch, CURLINFO_CONTENT_TYPE);
    $err = curl_error($ch);
    curl_close($ch);
    if ($res === false) {
        genesisError('GENESIS-Webservice nicht erreichbar: ' . $err, 502);
    }
    return ['body' => (string) $res, 'code' => $code, 'ctype' => $ct];
}

function genesisStatusCheck(array $env): array
{
    $st = is_array($env['Status'] ?? null) ? $env['Status'] : [];
    if (($st['Type'] ?? '') === 'ERROR') {
        genesisError('GENESIS-Fehler (Code ' . ($st['Code'] ?? '?') . '): ' . ($st['Content'] ?? 'unbekannt'), 502);
    }
    return $st;
}

function genesisCodeValid(string $code): void
{
    if (!preg_match('/^[0-9]{5}(?:-[0-9]{4,6})?$/', $code)) {
        genesisError('ungültiger Tabellen-Code "' . $code . '" (erwartet z.B. 61241-0001)', 400);
    }
}

function genesisCachePath(string $code, string $language): string
{
    global $CACHE_DIR;
    return $CACHE_DIR . '/flat_' . preg_replace('/[^0-9]/', '_', $code) . '_' . $language . '.csv';
}

// unzip the one flat-file CSV out of the tablefile attachment
function genesisFlatfileFromZip(string $zipBytes): string
{
    $tmp = tempnam(sys_get_temp_dir(), 'gen');
    if ($tmp === false || file_put_contents($tmp, $zipBytes) === false) {
        genesisError('Temporärdatei für den GENESIS-Download fehlgeschlagen', 502);
    }
    $csv = '';
    if (class_exists('ZipArchive')) {
        $z = new ZipArchive();
        if ($z->open($tmp) === true) {
            for ($i = 0; $i < $z->numFiles; $i++) {
                $name = (string) $z->getNameIndex($i);
                if (str_ends_with(strtolower($name), '.csv')) {
                    $csv = (string) $z->getFromIndex($i);
                    break;
                }
            }
            $z->close();
        }
    }
    @unlink($tmp);
    if ($csv === '') {
        genesisError('GENESIS-Antwort enthielt keine CSV-Flatfile (ZIP)', 502);
    }
    return $csv;
}

// strip the 6 head lines + footer: line 5 (column names) and line 6
// (caption) merge into ONE header row, data rows only afterwards
function genesisCleanFlatfile(string $csv): string
{
    $lines = preg_split('/\r\n|\r|\n/', trim($csv)) ?: [];
    if (count($lines) < 7) {
        genesisError('GENESIS-Flatfile kürzer als erwartet (Kopfzeilen fehlen)', 502);
    }
    $names = str_getcsv($lines[4], ';');
    $captions = str_getcsv($lines[5], ';');
    $header = [];
    foreach ($names as $i => $n) {
        $cap = trim((string) ($captions[$i] ?? ''));
        $name = trim((string) $n);
        if ($name === '' && $i === 0) {
            // the flat-file row-label column carries no header name — call
            // it "Zeile" so header and data columns stay aligned
            $header[] = $cap !== '' ? 'Zeile (' . $cap . ')' : 'Zeile';
            continue;
        }
        if ($name === '' && $cap === '') continue;
        $header[] = $cap !== '' ? ($name !== '' ? $name . ' (' . $cap . ')' : $cap) : $name;
    }
    $rows = [];
    foreach (array_slice($lines, 6) as $line) {
        $t = trim($line);
        if ($t === '' || str_starts_with($t, '©') || str_starts_with($t, 'Stand:') || str_starts_with($t, '___')) {
            break; // footnotes — flat files end deterministically
        }
        $rows[] = $line;
    }
    if ($rows === []) {
        genesisError('GENESIS-Flatfile enthält keine Datenzeilen', 502);
    }
    $out = implode(';', $header) . "\n" . implode("\n", $rows) . "\n";
    return $out;
}

switch ($service) {
    case 'find':
        $term = mb_substr(trim(strip_tags((string) ($body['term'] ?? ''))), 0, 100);
        if ($term === '') genesisError('fehlender Suchbegriff: term', 400);
        $category = (string) ($body['category'] ?? 'Tabellen') === 'Statistiken' ? 'Statistiken' : 'Tabellen';
        $pagelength = (string) min(max((int) ($body['pagelength'] ?? 50), 1), 200);
        $call = genesisCall('/find/find', [
            'term' => $term, 'category' => $category, 'pagelength' => $pagelength, 'language' => $language,
        ], false);
        $env = json_decode($call['body'], true);
        if (!is_array($env)) genesisError('GENESIS-Suche antwortete ohne JSON', 502);
        genesisStatusCheck($env);
        genesisOut(['status' => 'ok', 'envelope' => $env]);

    case 'meta':
        $code = trim((string) ($body['code'] ?? ''));
        genesisCodeValid($code);
        $call = genesisCall('/metadata/statistic', ['name' => $code, 'area' => 'all', 'language' => $language], true);
        $env = json_decode($call['body'], true);
        if (!is_array($env)) genesisError('GENESIS-Metadaten antworteten ohne JSON', 502);
        genesisStatusCheck($env);
        genesisOut(['status' => 'ok', 'envelope' => $env]);

    case 'data':
        $code = trim((string) ($body['code'] ?? ''));
        genesisCodeValid($code);
        $fh = genesisLock()[0];
        try {
            $cache = genesisCachePath($code, $language);
            $cached = is_file($cache) && ($CSV_TTL === 0 || (time() - (int) filemtime($cache)) < $CSV_TTL);
            if (!$cached) {
                if ($GUSER === '' || $GPASS === '') {
                    genesisError('GENESIS-Konto nicht konfiguriert: [GENESIS] username/password in der Deployment-Config (config.ini) setzen — ohne Server nur die anonyme Suche', 503);
                }
                $call = genesisCall('/data/table', [
                    'name' => $code, 'area' => 'all',
                    'compress' => 'false', 'transpose' => 'false', 'job' => 'false', 'language' => $language,
                ], true);
                $env = json_decode($call['body'], true);
                if (!is_array($env)) genesisError('GENESIS-Tabelle antwortete ohne JSON', 502);
                genesisStatusCheck($env);
                $csv = (string) ($env['Object']['Content'] ?? '');
                if ($csv === '') genesisError('die Tabelle enthält keine Daten (Object.Content leer)', 502);
                @file_put_contents($cache, genesisCleanFlatfile($csv));
                @file_put_contents($cache . '.meta', (string) json_encode([
                    'code' => $code, 'language' => $language, 'code_status' => $env['Status'] ?? [],
                    'copyright' => (string) ($env['Copyright'] ?? ''), 'fetched' => date('c'),
                    'title' => (string) ($env['Object']['Structure']['Head']['Content'] ?? ''),
                ], JSON_UNESCAPED_UNICODE));
            } else {
                $env = json_decode((string) @file_get_contents($cache . '.meta'), true) ?: [];
            }
        } finally {
            genesisUnlock([$fh]);
        }
        // response fields always come from the sidecar (same keys for the
        // fresh-download and the cached path)
        $meta = json_decode((string) @file_get_contents($cache . '.meta'), true) ?: [];
        $clean = (string) file_get_contents($cache);
        $lines = preg_split('/\r\n|\r|\n/', trim($clean)) ?: [];
        $header = str_getcsv((string) ($lines[0] ?? ''), ';');
        $rows = array_slice($lines, 1);
        $preview = array_slice(array_map(fn ($l) => array_slice(str_getcsv($l, ';'), 0, 8), $rows), 0, 3);
        $base = (isset($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== '' ? 'https' : 'http')
            . '://' . ($_SERVER['HTTP_HOST'] ?? 'localhost')
            . preg_replace('#/[^/]*$#', '', (string) ($_SERVER['REQUEST_URI'] ?? '/php/genesisData.php'));
        genesisOut([
            'status' => 'ok',
            'code' => $code,
            'language' => $language,
            'title' => (string) ($meta['title'] ?? ''),
            'rows' => count($rows),
            'columns' => array_slice($header, 0, 12),
            'rowSample' => $preview,
            'attribution' => (string) ($meta['copyright'] ?? '© Statistisches Bundesamt (Destatis), ' . date('Y')),
            'loaderUrl' => $base . '/genesisData.php?service=file&name=' . rawurlencode($code) . '&language=' . $language,
            'url' => $base . '/genesisData.php?service=file&name=' . rawurlencode($code) . '&language=' . $language,
            'cached' => $cached,
            'statusNote' => (string) ($meta['code_status']['Content'] ?? ''),
        ]);

    case 'file':
        if ($method !== 'GET') genesisError('nur GET', 405);
        $code = trim((string) ($_GET['name'] ?? ''));
        genesisCodeValid($code);
        $cache = genesisCachePath($code, $language);
        $cached = is_file($cache) && ($CSV_TTL === 0 || (time() - (int) filemtime($cache)) < $CSV_TTL);
        if (!$cached) {
            [$fh] = genesisLock();
            try {
                $cached = is_file($cache) && ($CSV_TTL === 0 || (time() - (int) filemtime($cache)) < $CSV_TTL);
                if (!$cached) {
                    $call = genesisCall('/data/tablefile', [
                        'name' => $code, 'area' => 'all', 'compress' => 'false', 'transpose' => 'false',
                        'contents' => 'false', 'format' => 'datencsv', 'quality' => 'upToDate', 'language' => $language,
                    ], true);
                    if ($call['ctype'] === '') genesisError('GENESIS-Download leer antwortet', 502);
                    if (str_contains($call['ctype'], 'application/json')) {
                        $env = json_decode($call['body'], true);
                        genesisError('GENESIS-Download abgelehnt: ' . ($env['Content'] ?? $env['Status']['Content'] ?? 'unbekannt'), 502);
                    }
                    $csv = genesisCleanFlatfile(genesisFlatfileFromZip($call['body']));
                    @file_put_contents($cache, $csv);
                    @file_put_contents($cache . '.meta', (string) json_encode([
                        'code' => $code, 'language' => $language, 'copyright' => '', 'fetched' => date('c'), 'title' => '',
                    ], JSON_UNESCAPED_UNICODE));
                }
            } finally {
                genesisUnlock([$fh]);
            }
        }
        header('Content-Type: text/csv; charset=UTF-8');
        header('Content-Disposition: inline; filename="genesis-' . $code . '_' . $language . '.csv"');
        header('Content-Length: ' . (string) filesize($cache));
        exit((string) file_get_contents($cache));

    default:
        genesisError('unbekannter Dienst: ' . $service . ' (erlaubt: find, data, meta, file)', 400);
}
