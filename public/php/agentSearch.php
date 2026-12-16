<?php
declare(strict_types=1);

// agentSearch.php (phase 08, search pg-migration): the semantic dataset-
// search endpoint — JWT gated like agentChat.php. Embeds the query with
// the configured BGE-M3 endpoint ([LOCAL]/[REMOTE] emburl; Ollama
// /api/embed or hosted /v1/embeddings), then runs ONE hybrid Postgres
// query: pgvector cosine (HNSW-indexed) combined with pg_trgm similarity
// over title/notes_description. Ranking = (wv*vectorSim + wt*trigramSim) /
// (wv + wt), weights per deployment in [SEARCH] (vectorWeight/
// trigramWeight, defaults 1). Connection: [DB] dbname/dbuser/dbpass
// (+ optional dbhost/dbport, default 127.0.0.1:5432) in the deployment
// config.ini — Postgres is the ONLY semantic backend now; the former
// python flat service (tools/flatSearch.py) is never consulted (search
// pg-migration; DB down -> 502, the client degrades to CKAN keyword
// search). Body: {query, portal?, rows?, tags?}; answer: {status:'ok',
// results:[{portal, package, title, notes (combined notes_description,
// truncated), mimetype, url, group, license, license_label, location, geo,
// crawled_at, date, latest, dataset_id, similarity, vector_score,
// trigram_score}]}, bounded (metadata keys always present, null when unset
// — license search metadata, owner request 2026-12-16; dataset_id = the
// CKAN dataset uuid for by-id package_show update checks, owner request
// 2026-12-16; 'notes' response key unchanged for the client). Column semantics per owner review (2026-12-15): the
// harvest's `url` column holds a format/mimetype string and its `file`
// column the real resource link — the table + response therefore expose
// mimetype + url (no legacy `file` key).

header("Access-Control-Allow-Headers: *");
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: POST, OPTIONS');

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

// deployment configuration via accessLib: basedir-first (basedir.txt),
// ./-dev copies for local access only; fail safe: "no config path" 500
require_once __DIR__ . '/accessLib.php';
$__FILES = accessFiles();
if (!accessConfigOk($__FILES)) {
    http_response_code(500);
    exit('no config path: provide basedir.txt + access.ini (JTI) + public.pem + users.csv in the basedir');
}
$CONFIG['jti_claim'] = $__FILES['jti'];
$CONFIG['public_pem'] = $__FILES['public'];

if (!is_file(accessConfigIniFile())) {
    http_response_code(500);
    exit('Agent not configured: copy config.ini.example to config.ini');
}
$INI = parse_ini_file(accessConfigIniFile(), true, INI_SCANNER_TYPED);
$SEARCH = is_array($INI['SEARCH'] ?? null) ? $INI['SEARCH'] : [];

$jti_claim = $CONFIG['jti_claim'];
// public key via accessLib basedir-first resolution (no localhost dev
// hard-code: a deployed basedir governs local runs too)
$public_file = $CONFIG['public_pem'] ?? '';
$publicKey = file_get_contents($public_file);

function authCheck($token): void
{
    global $publicKey, $jti_claim;
    $parser = new Parser(new JoseEncoder());
    try {
        $tok = $parser->parse($token);
    } catch (CannotDecodeContent | InvalidTokenStructure | UnsupportedHeaderFound $e) {
        http_response_code(401);
        exit('Unauthorized');
    }
    assert($tok instanceof UnencryptedToken);
    $check = InMemory::plainText($publicKey);
    $validator = new Validator();
    if (!$validator->validate($tok, new SignedWith(new Sha256(), $check))) {
        http_response_code(401);
        exit('Unauthorized');
    }
    if (!$validator->validate($tok, new IdentifiedBy($jti_claim))) {
        http_response_code(401);
        exit('Unauthorized');
    }
    $clock = new SystemClock(new DateTimeZone(date_default_timezone_get()));
    if (!$validator->validate($tok, new LooseValidAt($clock))) {
        http_response_code(401);
        exit('Unauthorized');
    }
}

if (($_SERVER['REQUEST_METHOD'] ?? '') === 'OPTIONS') {
    http_response_code(204);
    exit();
}
function parseTokenFull($token): array
{
    // local copy of agentChat.php's helper (agentSearch must run standalone):
    // validates via the local authCheck and returns uid/role claims
    global $publicKey;
    $parser = new Parser(new JoseEncoder());
    $tok = null;
    try {
        $tok = $parser->parse($token);
    } catch (CannotDecodeContent | InvalidTokenStructure | UnsupportedHeaderFound $e) {
        http_response_code(401);
        exit('Unauthorized');
    }
    assert($tok instanceof UnencryptedToken);
    authCheck($token);
    return [
        'user' => (string) $tok->claims()->get('uid', ''),
        'role' => (string) $tok->claims()->get('role', 'user'),
    ];
}
$authHeader = $_SERVER['HTTP_AUTHORIZATION']
    ?? (function_exists('apache_request_headers') ? (apache_request_headers()['Authorization'] ?? null) : null)
    ?? $_SERVER['REDIRECT_HTTP_AUTHORIZATION'] ?? null;
if (!$authHeader) {
    http_response_code(401);
    exit('Unauthorized');
}
$claims = parseTokenFull(str_replace('Bearer ', '', $authHeader));
if ($claims['user'] === '') {
    http_response_code(401);
    exit('Unauthorized');
}
require_once __DIR__ . '/accessLib.php';

$data = json_decode(file_get_contents('php://input'), true);
$query = (string) ($data['query'] ?? '');
$rows = max(1, min((int) ($data['rows'] ?? 6), 25));
if ($query === '') {
    http_response_code(400);
    exit(json_encode(['status' => 'error', 'error' => 'missing query']));
}
debugLog("search user=" . (isset($data['portal']) ? $data['portal'] : '') . " query=" . $query);

// ---- 1. embed the query (BGE-M3)
function embedQuery(string $url, string $model, string $key, string $query, int $timeout): array
{
    $body = json_encode(['model' => $model, 'input' => [$query]]);
    $ch = curl_init($url);
    curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
    curl_setopt($ch, CURLOPT_POST, true);
    curl_setopt($ch, CURLOPT_FOLLOWLOCATION, false);
    curl_setopt($ch, CURLOPT_PROTOCOLS, CURLPROTO_HTTP | CURLPROTO_HTTPS);
    curl_setopt($ch, CURLOPT_CONNECTTIMEOUT, 10);
    curl_setopt($ch, CURLOPT_TIMEOUT, $timeout);
    $headers = ['Content-Type: application/json'];
    if ($key !== '') {
        $headers[] = 'Authorization: Bearer ' . $key;
    }
    curl_setopt($ch, CURLOPT_HTTPHEADER, $headers);
    curl_setopt($ch, CURLOPT_POSTFIELDS, $body);
    $response = curl_exec($ch);
    curl_close($ch);
    if ($response === false) {
        throw new RuntimeException('embedding endpoint unreachable');
    }
    $json = json_decode((string) $response, true);
    if (is_array($json) && isset($json['embeddings'][0])) {
        return $json['embeddings'][0]; // ollama
    }
    if (is_array($json) && isset($json['data'][0]['embedding'])) {
        return $json['data'][0]['embedding']; // openai-compatible
    }
    throw new RuntimeException('unexpected embedding response');
}

$EMBED = embedTier($claims);
if (!$EMBED || (string) ($EMBED['emburl'] ?? '') === '') {
    http_response_code(500);
    exit(json_encode(['status' => 'error', 'error' => 'semantic search not configured for this tier']));
}
function embedTier(array $claims): ?array
{
    // tier routing like agentChat.php: user "any" / role "dummy" -> [LOCAL],
    // role "user" -> [REMOTE]; the embedding endpoint of this tier embeds
    // the query and MUST be the same model family the index was built with
    global $INI;
    $uid = (string) ($claims['user'] ?? '');
    $role = (string) ($claims['role'] ?? 'user');
    $section = ($uid === 'any' || $role === 'dummy') ? 'LOCAL' : 'REMOTE';
    return is_array($INI[$section] ?? null) ? $INI[$section] : null;
}
$timeoutSec = (int) ($EMBED['embtimeout'] ?? 120);
try {
    $vec = embedQuery((string) $EMBED['emburl'], (string) ($EMBED['embmdl'] ?? 'BAAI/bge-m3'), (string) ($EMBED['embkey'] ?? ''), $query, $timeoutSec);
} catch (RuntimeException $e) {
    http_response_code(502);
    exit(json_encode(['status' => 'error', 'error' => $e->getMessage()]));
}
$vecLit = '[' . implode(',', array_map(fn($v) => sprintf('%.9f', $v), $vec)) . ']';

// ---- 2. hybrid pgvector + pg_trgm search (the only semantic backend:
//         the former python flat service is never consulted)
$DBINI = is_array($INI['DB'] ?? null) ? $INI['DB'] : [];
$missing = [];
foreach (['dbname', 'dbuser', 'dbpass'] as $k) {
    if (!isset($DBINI[$k]) || (string) $DBINI[$k] === '') $missing[] = "DB.$k";
}
if ($missing !== []) {
    http_response_code(500);
    exit(json_encode(['status' => 'error', 'error' => 'DB configuration incomplete in config.ini: ' . implode(', ', $missing)]));
}
if (!in_array('pgsql', PDO::getAvailableDrivers(), true)) {
    http_response_code(500);
    exit(json_encode(['status' => 'error', 'error' => 'pdo_pgsql missing: enable the PHP extension']));
}
$wv = is_numeric($SEARCH['vectorWeight'] ?? null) ? (float) $SEARCH['vectorWeight'] : 1.0;
$wt = is_numeric($SEARCH['trigramWeight'] ?? null) ? (float) $SEARCH['trigramWeight'] : 1.0;
if ($wv < 0 || $wt < 0 || ($wv + $wt) <= 0) {
    http_response_code(500);
    exit(json_encode(['status' => 'error', 'error' => 'SEARCH weights invalid in config.ini: vectorWeight/trigramWeight must be >= 0 and not both 0']));
}
$wvS = sprintf('%.6F', $wv);
$wtS = sprintf('%.6F', $wt);
$dbhost = (string) ($DBINI['dbhost'] ?? '127.0.0.1');
$dbport = (string) ($DBINI['dbport'] ?? '5432');
$dsn = 'pgsql:host=' . $dbhost . ';port=' . $dbport . ';dbname=' . (string) $DBINI['dbname'];
try {
    $pdo = new PDO($dsn, (string) $DBINI['dbuser'], (string) $DBINI['dbpass'], [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_TIMEOUT => 10,
    ]);
} catch (PDOException $e) {
    http_response_code(502);
    exit(json_encode(['status' => 'error', 'error' => "database unavailable (host=$dbhost port=$dbport, dbname={$DBINI['dbname']})"]));
}
function loadSearchBlacklist(string $file, string $portal): array
{
    // blacklist.json: {portals: [{name, url, words:[...]}]} — names match the
    // portal id stamped into datasets. Missing/invalid file -> no blacklist
    // (search keeps working, never fails because of it).
    if (!is_file($file)) return [];
    $j = json_decode((string) @file_get_contents($file), true);
    $want = mb_strtolower(trim($portal));
    $blk = [];
    foreach ((is_array($j['portals'] ?? null) ? $j['portals'] : []) as $e) {
        if (!is_array($e)) continue;
        $name = mb_strtolower(trim((string) ($e['name'] ?? '')));
        if ($want !== '' && $name !== $want) continue; // scoped: only that portal
        foreach ((array) ($e['words'] ?? []) as $w) {
            $w = mb_strtolower(trim((string) $w));
            if ($w !== '') $blk[] = $w;
        }
        if ($want !== '' && $name === $want) break;
    }
    return array_values(array_unique($blk));
}

function filterQueryWords(string $query, array $blacklist): string
{
    // words kept for the trigram signal = query words (lowercase, punctuation
    // stripped) that are NOT blacklisted for the scoped portal
    $words = preg_split('/[^[:alnum:]_]+/u', mb_strtolower(trim($query)), -1, PREG_SPLIT_NO_EMPTY) ?: [];
    $out = [];
    foreach ($words as $w) {
        if ($w !== '' && !in_array($w, $blacklist, true)) $out[] = $w;
    }
    return implode(' ', $out);
}

$portal = (string) ($data['portal'] ?? '');
$triWords = filterQueryWords($query, loadSearchBlacklist(__DIR__ . '/blacklist.json', $portal));
try {
    // trigram signal: per query word, the best fuzzy word-similarity against
    // title/notes (words split client-safe, punctuation dropped, portal
    // blacklist words removed above). Word-level
    // max beats whole-string similarity() on this corpus — a generic word
    // like "Karlsruhe" no longer outranks the topical word (owner review
    // 2026-12-15: "Schulen Karlsruhe" must surface school datasets).
    $triExpr = '(SELECT COALESCE(max(greatest(word_similarity(w, title), word_similarity(w, notes_description))), 0)'
        . ' FROM unnest(string_to_array(:QWORD, \' \')) AS w)';
    // ANN prefilter (design D1 escape hatch, live since govdata 2026-12-15):
    // on ~500k rows the trigram expression cannot full-scan anywhere near
    // interactive latency — the HNSW index picks a candidate pool (top ~10x
    // rows by cosine), the combined scoring reranks only that pool.
    // 2026-12-16: trigram signal over the renamed notes_description column
    // (notes + description combined); LEFT JOIN licenses exposes the
    // normalized license uri/label + provenance columns per result.
    $pool = max(200, $rows * 10);
    $sql = 'SELECT datasets.id, portal, package, title, notes_description, group_name, mimetype, url,'
        . ' location, geo, crawled_at, "date", "latest", dataset_id, licenses.uri AS license, licenses.label AS license_label,'
        . ' (CASE WHEN datasets.dup_group_id IS NULL THEN NULL ELSE (SELECT count(*) FROM datasets d2'
        . ' WHERE d2.dup_group_id = datasets.dup_group_id AND d2.id <> datasets.id) END) AS dup_count,'
        . ' (' . $wvS . ' * (1 - (embedding <=> :vec1::vector))'
        . ' + ' . $wtS . ' * ' . str_replace(':QWORD', ':q1', $triExpr) . ')'
        . ' / (' . $wvS . ' + ' . $wtS . ') AS similarity,'
        . ' 1 - (embedding <=> :vec2::vector) AS vector_score,'
        . str_replace(':QWORD', ':q2', $triExpr) . ' AS trigram_score'
        . ' FROM datasets LEFT JOIN licenses ON licenses.id = datasets.license_id'
        . ' WHERE datasets.id IN (SELECT datasets.id FROM datasets'
        . ($portal !== '' ? ' WHERE portal = :portal' : '')
        . ' ORDER BY embedding <=> :vec3::vector LIMIT ' . (int) $pool . ')'
        . ' ORDER BY similarity DESC LIMIT :rows';
    $stmt = $pdo->prepare($sql);
    $stmt->bindValue(':vec1', $vecLit);
    $stmt->bindValue(':vec2', $vecLit);
    $stmt->bindValue(':vec3', $vecLit);
    foreach ([':q1', ':q2'] as $p) $stmt->bindValue($p, $triWords, PDO::PARAM_STR);
    if ($portal !== '') $stmt->bindValue(':portal', $portal, PDO::PARAM_STR);
    $stmt->bindValue(':rows', $rows, PDO::PARAM_INT);
    $stmt->execute();
    $results = $stmt->fetchAll(PDO::FETCH_ASSOC);
} catch (PDOException $e) {
    http_response_code(502);
    exit(json_encode(['status' => 'error', 'error' => 'search query failed']));
}
$results = array_map(function ($r) {
    $r['similarity'] = (float) $r['similarity'];
    $r['vector_score'] = (float) $r['vector_score'];
    $r['trigram_score'] = (float) $r['trigram_score'];
    // response key stays 'notes' (client DatasetCard + prompts); it now
    // carries the combined notes_description text
    $r['notes'] = (string) ($r['notes_description'] ?? '');
    unset($r['notes_description']);
    // metadata (owner request 2026-12-16): always-present keys, null when
    // unset; geo arrives as a jsonb text and is decoded for the JSON answer
    foreach (['license', 'license_label', 'location', 'crawled_at', 'date', 'latest', 'dataset_id'] as $k) {
        $r[$k] = isset($r[$k]) && $r[$k] !== null && (string) $r[$k] !== '' ? (string) $r[$k] : null;
    }
    $r['dup_count'] = isset($r['dup_count']) && $r['dup_count'] !== null ? (int) $r['dup_count'] : null;
    $r['geo'] = isset($r['geo']) && is_string($r['geo']) && $r['geo'] !== '' ? (json_decode($r['geo'], true) ?? null) : null;
    return $r;
}, $results);
$backend = 'pg';

// ---- 3. bounded answer (card-shaped for the chat pane)
debugLog("search backend=$backend results=" . count($results) . " titles=" . json_encode(array_slice(array_map(fn($r) => $r['title'] ?? '', $results), 0, 3)));
$results = array_slice($results, 0, $rows);
foreach ($results as &$r) {
    $r["notes"] = function_exists("mb_substr") ? mb_substr((string) ($r["notes"] ?? ""), 0, 200) : substr((string) ($r["notes"] ?? ""), 0, 200);
}
unset($r);

echo json_encode(['status' => 'ok', 'backend' => $backend, 'results' => $results], JSON_UNESCAPED_UNICODE);
