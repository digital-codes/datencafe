<?php
declare(strict_types=1);

// genesisData.php (add-genesis-live-search; domain-gate + cache removal;
// add-genesis-json-out: data-driven head parsing + JSON loader):
// read-only bridge to the GENESIS-Online RESTful/JSON API of the
// Statistische Bundesamt (https://genesis.destatis.de/genesisWS/rest/2020
// — POST-only, x-www-form-urlencoded bodies; the credentials ride as HTTP
// HEADERS username/password on every gated service, find/find is open).
// The target host runs through the shared domain gate (proxyGuard.php):
// a basedir/blacklist.txt entry refuses the bridge, and a config.ini
// [DOMAINS] entry (e.g. "genesis.destatis.de = userpass:GENESIS") feeds
// the credential section — a host WITHOUT a [DOMAINS] entry keeps the
// previous direct [GENESIS] read, a configured-but-broken mechanism fails
// closed (500 config error). NO disk cache: every gated call downloads
// live (serialized under flock because the destatis policy terminates
// >3 parallel requests).
//
// Services (GET ?service=..., JSON body like agentSearch):
//   find  (JWT): anonymous passthrough to find/find — {term, category,
//          pagelength (1..200, default 50), language (de|en)}; the API
//          ignores any page parameter and reports no total — the browser
//          search sends one bounded request (bound note client-side).
//   data  (JWT): {code (e.g. 61241-0001), language?} — calls data/table
//          (Object.Content carries the whole table as flat CSV text)
//          and answers a bounded preview + counts + loaderUrl
//          + attribution.
//   meta  (JWT): {code, language?} — passthrough to metadata/statistic.
//   json  (NO JWT): GET-only loader bridge ?service=json&name=<code>&
//          language=de|en — unzips the data/tablefile ZIP attachment and
//          normalizes the flat file with a DATA-DRIVEN head algorithm:
//          the ';'-led line run IS the head (any length — wide-Merkmal
//          tables render an extra label row), data begins after it. A
//          head row with exactly ONE distinct non-empty value beyond
//          the label column is a Merkmal/category row whose value
//          prefixes the labels of the last head row (wide tables like
//          82111-0010 keep ALL 16 Länder), else the names+captions
//          merge covers the two-row shape. Answers a BARE RECORD ARRAY
//          (one JSON object per row, column names as keys) so the
//          standard loadjson node ingests it directly with zero loader
//          changes (dflib's DataFrame(parsed) record input); metadata
//          (title/attribution) rides the gated data service. This is
//          the ONLY file-emitting service (the former CSV
//          ?service=file retired — owner decision "nur json für
//          genesis"). Deliberately open like every other public
//          derived resource: it carries only PUBLIC destatis data,
//          contains no credentials, and the code/language params are
//          strictly whitelisted (no proxy/SSRF surface). Without
//          configured credentials a live download answers 503.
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
// shared domain gate (add-proxy-domain-gate)
require_once __DIR__ . '/proxyGuard.php';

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

// domain gate (add-proxy-domain-gate): the API host deny-checks, then
// optionally resolves a [DOMAINS] mechanism. No mechanism -> the direct
// [GENESIS] read stays (the previous credential path); a configured
// mechanism rides its resolved headers.
$GHOST = strtolower((string) (parse_url($API, PHP_URL_HOST) ?: 'genesis.destatis.de'));
if (deniesHost(proxyDenyList(), $GHOST)) {
    genesisError('domain denied: ' . $GHOST, 403);
}
$GMECH = domainMechanismFor($GHOST);
$GCRED = null;
if ($GMECH !== null) {
    $cred = domainCredentials($GMECH);
    if (!$cred['ok']) {
        genesisError('GENESIS-Domain-Konfiguration: ' . $cred['msg'], 500);
    }
    $GCRED = $cred['headers'];
}

// ---- request + param validation (strict whitelist, no proxy surface)

$service = (string) ($_GET['service'] ?? '');
$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
if ($method === 'OPTIONS') {
    http_response_code(204);
    exit();
}
if ($service !== 'json' && $method !== 'POST') {
    genesisError('nur GET ?service=json ist offen; die anderen Dienste brauchen POST + JWT', 405);
}
$language = ($method === 'POST' ? (string) ($_GET['language'] ?? '') : (string) ($_GET['language'] ?? ''));
$language = $language === 'en' ? 'en' : 'de';

// JWT gate (agentSearch pattern) — NOT applied to the open json bridge
if ($service !== 'json') {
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
    $path = accessBasedir() . 'genesis.lock';
    $fh = fopen($path, 'c');
    if ($fh === false) {
        genesisError('Sperrdatei nicht anlegbar: ' . $path, 500);
    }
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

// POST urlencoded to destatis; the mechanism headers ([DOMAINS]) take
// precedence, the direct [GENESIS] read stays as the legacy path
function genesisCall(string $path, array $form, bool $withCreds): array
{
    global $API, $GUSER, $GPASS, $GCRED;
    $url = $API . $path;
    $ch = curl_init($url);
    $headers = ['Content-Type: application/x-www-form-urlencoded'];
    if ($withCreds) {
        if ($GCRED !== null) {
            $headers = array_merge($headers, $GCRED);
        } else {
            if ($GUSER === '' || $GPASS === '') {
                genesisError('GENESIS-Konto nicht konfiguriert: [GENESIS] username/password in der Deployment-Config (config.ini) setzen — ohne Server nur die anonyme Suche', 503);
            }
            $headers[] = 'username: ' . $GUSER;
            $headers[] = 'password: ' . $GPASS;
        }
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

// data-driven flat-file normalization (add-genesis-json-out): destatis
// renders the COLUMN Merkmal as a run of ';'-led rows under the title
// block — the variable name repeated in every names cell (wide Merkmal:
// "Bundesländer" x16) or the two-row names/captions shape — and puts the
// real value labels into the LAST ';'-led row. The head length is
// therefore NOT fixed at 6 lines: parse it structurally.
//   0. lines; the title block = everything after the "Tabelle:" line
//      that does NOT start with ';' (the first ';'-led line ends it)
//   1. head = the contiguous run of ';'-led lines (>=1)
//   2. data starts right after it; footer is cut at blank/©/Stand:/___
//   3. header: last head row = value labels; when the row BEFORE it has
//      exactly ONE distinct non-empty value beyond the label column
//      (the wide Merkmal), that value prefixes each label
//      ("Bundesländer (Baden-Württemberg)" …); otherwise names+captions
//      merge ("Verbraucherpreisindex (2020=100)"). The empty label
//      column stays "Zeile". Deterministic dedupe suffixes duplicates.
// Returns {title, columns, rows}; rows stay raw strings (decimal comma).
function genesisParseFlatfile(string $csv): array
{
    // tablefile ZIPs carry a UTF-8 BOM before "Tabelle:" (the data/table
    // Object.Content text does not) — strip it before structural parsing
    if (str_starts_with($csv, "\xEF\xBB\xBF")) {
        $csv = substr($csv, 3);
    }
    $lines = preg_split('/\r\n|\r|\n/', trim($csv)) ?: [];
    if ($lines === [] || !str_starts_with($lines[0], 'Tabelle:')) {
        genesisError('GENESIS-Flatfile beginnt nicht mit "Tabelle:"', 502);
    }
    $title = trim((string) (str_getcsv($lines[1] ?? '', ';')[0] ?? ''));
    $headIdx = [];
    $i = 1;
    while ($i < count($lines) && !str_starts_with($lines[$i], ';')) {
        $i++; // title/meta block
    }
    while ($i < count($lines) && str_starts_with($lines[$i], ';')) {
        $headIdx[] = $i;
        $i++;
    }
    if ($headIdx === [] || $i >= count($lines)) {
        genesisError('GENESIS-Flatfile enthält keinen Kopf-/Datenblock', 502);
    }
    $head = array_map(fn ($l) => str_getcsv($lines[$l], ';'), $headIdx);
    $labels = $head[count($head) - 1];
    // category/Merkmal detection on the row(s) BEFORE the labels
    $category = '';
    if (count($head) >= 2) {
        $distinct = [];
        foreach (array_slice($head[count($head) - 2], 1) as $v) {
            $v = trim((string) $v);
            if ($v !== '') {
                $distinct[$v] = true;
            }
        }
        if (count($distinct) === 1) {
            $category = (string) array_key_first($distinct);
        }
    }
    $header = [];
    $dedupe = [];
    foreach ($labels as $k => $rawLabel) {
        if ($k === 0) {
            $label = trim((string) $rawLabel);
            $header[] = $label !== '' ? $label : 'Zeile';
            continue;
        }
        $cap = trim((string) ($head[count($head) - 2][$k] ?? ''));
        $label = trim((string) $rawLabel);
        $name = $category !== '' ? $category : $cap;
        if ($label === '' && ($name === '' || $name === $category)) continue;
        $col = $name !== '' && $label !== '' && $name !== $label ? $name . ' (' . $label . ')' : ($label !== '' ? $label : $name);
        // deterministic dedupe: repeated names collapse in loaders —
        // suffix the repeats instead (first occurrence stays clean)
        if (isset($dedupe[$col])) {
            $dedupe[$col]++;
            $col = $col . ' (' . $dedupe[$col] . ')';
        } else {
            $dedupe[$col] = 1;
        }
        $header[] = $col;
    }
    $rows = [];
    foreach (array_slice($lines, $i) as $line) {
        $t = trim($line);
        if ($t === '' || str_starts_with($t, '©') || str_starts_with($t, 'Stand:') || str_starts_with($t, '___')) {
            break; // footnotes — flat files end deterministically
        }
        $rows[] = str_getcsv($line, ';');
    }
    if ($rows === []) {
        genesisError('GENESIS-Flatfile enthält keine Datenzeilen', 502);
    }
    // flat files carry stray trailing ';' cells — align every row to the
    // header length (danfo refuses {data, columns} on ragged rows)
    $width = count($header);
    foreach ($rows as $k => $row) {
        if (count($row) > $width) {
            $rows[$k] = array_slice($row, 0, $width);
        } elseif (count($row) < $width) {
            $rows[$k] = array_pad($row, $width, '');
        }
    }
    return ['title' => $title, 'columns' => $header, 'rows' => $rows];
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
            if ($GCRED === null && ($GUSER === '' || $GPASS === '')) {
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
            $parse = genesisParseFlatfile($csv);
        } finally {
            genesisUnlock([$fh]);
        }
        $preview = array_slice(array_map(fn ($row) => array_slice($row, 0, 8), $parse['rows']), 0, 3);
        $base = (isset($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== '' ? 'https' : 'http')
            . '://' . ($_SERVER['HTTP_HOST'] ?? 'localhost')
            . preg_replace('#/[^/]*$#', '', (string) ($_SERVER['REQUEST_URI'] ?? '/php/genesisData.php'));
        $loader = $base . '/genesisData.php?service=json&name=' . rawurlencode($code) . '&language=' . $language;
        genesisOut([
            'status' => 'ok',
            'code' => $code,
            'language' => $language,
            'title' => (string) ($env['Object']['Structure']['Head']['Content'] ?? ''),
            'rows' => count($parse['rows']),
            'columns' => array_slice($parse['columns'], 0, 12),
            'rowSample' => $preview,
            'attribution' => (string) ($env['Copyright'] ?? '© Statistisches Bundesamt (Destatis), ' . date('Y')),
            'loaderUrl' => $loader,
            'url' => $loader,
            'statusNote' => (string) ($env['Status']['Content'] ?? ''),
        ]);

    case 'json':
        if ($method !== 'GET') genesisError('nur GET', 405);
        $code = trim((string) ($_GET['name'] ?? ''));
        genesisCodeValid($code);
        $fh = genesisLock()[0];
        try {
            $call = genesisCall('/data/tablefile', [
                'name' => $code, 'area' => 'all', 'compress' => 'false', 'transpose' => 'false',
                'contents' => 'false', 'format' => 'datencsv', 'quality' => 'upToDate', 'language' => $language,
            ], true);
            if ($call['ctype'] === '') genesisError('GENESIS-Download leer antwortet', 502);
            if (str_contains($call['ctype'], 'application/json')) {
                $env = json_decode($call['body'], true);
                genesisError('GENESIS-Download abgelehnt: ' . ($env['Content'] ?? $env['Status']['Content'] ?? 'unbekannt'), 502);
            }
            $parse = genesisParseFlatfile(genesisFlatfileFromZip($call['body']));
        } finally {
            genesisUnlock([$fh]);
        }
        // loader payload = a bare record array (one object per row):
        // dflib's DataFrame(records) constructor ingests it natively with
        // zero loader changes (LoadJson does DataFrame(parsed)) — an
        // envelope object would mis-parse as a column map
        $out = [];
        foreach ($parse['rows'] as $row) {
            $rec = [];
            foreach ($parse['columns'] as $k => $name) {
                $rec[$name] = $row[$k] ?? null;
            }
            $out[] = $rec;
        }
        genesisOut($out, 200);

    case 'file':
        genesisError('unbekannter Dienst: file (erlaubt: find, data, meta, json — der CSV-Lader-Pfad wurde ersetzt; loaderUrl ist jetzt service=json)', 400);

    default:
        genesisError('unbekannter Dienst: ' . $service . ' (erlaubt: find, data, meta, json)', 400);
}
