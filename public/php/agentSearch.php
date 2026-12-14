<?php
declare(strict_types=1);

// agentSearch.php (phase 08): the semantic dataset-search endpoint — JWT
// gated like agentChat.php. Embeds the query with the configured BGE-M3
// endpoint ([EMBED]; Ollama /api/embed or hosted /v1/embeddings), then runs
// backend 'pg' (PDO + Postgres/pgvector HNSW) or 'flat' (POST to the
# tools/flatSearch.py service). Body: {query, portal?, rows?, tags?};
# answer: {status:'ok', results:[{portal, package, title, notes, url, file,
# group, similarity}]}, bounded. No [EMBED] configured -> 500 (the tool
# degrades to keyword search client-side).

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
$EMBED = is_array($INI['EMBED'] ?? null) ? $INI['EMBED'] : null;
$SEARCH = is_array($INI['SEARCH'] ?? null) ? $INI['SEARCH'] : [];
if (!$EMBED) {
    http_response_code(500);
    exit(json_encode(['status' => 'error', 'error' => 'semantic search not configured']));
}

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
$timeoutSec = (int) ($EMBED['embtimeout'] ?? 120);
try {
    $vec = embedQuery((string) $EMBED['emburl'], (string) ($EMBED['embmdl'] ?? 'BAAI/bge-m3'), (string) ($EMBED['embkey'] ?? ''), $query, $timeoutSec);
} catch (RuntimeException $e) {
    http_response_code(502);
    exit(json_encode(['status' => 'error', 'error' => $e->getMessage()]));
}
$vecLit = '[' . implode(',', array_map(fn($v) => sprintf('%.6f', $v), $vec)) . ']';

// ---- 2. run the configured backend
$backend = (string) ($SEARCH['backend'] ?? 'flat');
$results = [];

if ($backend === 'pg') {
    $dsn = (string) ($SEARCH['dsn'] ?? '');
    if ($dsn === '' || !in_array('pdo_pgsql', PDO::getAvailableDrivers(), true)) {
        http_response_code(500);
        exit(json_encode(['status' => 'error', 'error' => 'pg backend unavailable (dsn or pdo_pgsql missing)']));
    }
    try {
        $pdo = new PDO($dsn, null, null, [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);
        $stmt = $pdo->prepare('SELECT portal, package, title, notes, url, file, group_name, 1 - (embedding <=> :vec::vector) AS similarity FROM agent_docs ORDER BY embedding <=> :vec::vector LIMIT :rows');
        $stmt->bindValue(':vec', $vecLit);
        $stmt->bindValue(':rows', $rows, PDO::PARAM_INT);
        $stmt->execute();
        $results = $stmt->fetchAll(PDO::FETCH_ASSOC);
    } catch (PDOException $e) {
        http_response_code(502);
        exit(json_encode(['status' => 'error', 'error' => 'pg backend failed']));
    }
} else {
    // flat backend (tools/flatSearch.py)
    $flatUrl = (string) ($SEARCH['flatUrl'] ?? '');
    if ($flatUrl === '') {
        http_response_code(500);
        exit(json_encode(['status' => 'error', 'error' => 'flat backend not configured (SEARCH.flatUrl)']));
    }
    $ch = curl_init($flatUrl);
    curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
    curl_setopt($ch, CURLOPT_POST, true);
    curl_setopt($ch, CURLOPT_FOLLOWLOCATION, false);
    curl_setopt($ch, CURLOPT_CONNECTTIMEOUT, 5);
    curl_setopt($ch, CURLOPT_TIMEOUT, 30);
    curl_setopt($ch, CURLOPT_HTTPHEADER, ['Content-Type: application/json']);
    curl_setopt($ch, CURLOPT_POSTFIELDS, json_encode(['vector' => $vec, 'limit' => $rows]));
    $response = curl_exec($ch);
    $code = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);
    if ($code !== 200 || $response === false) {
        http_response_code(502);
        exit(json_encode(['status' => 'error', 'error' => 'flat backend failed']));
    }
    $flat = json_decode((string) $response, true);
    foreach (($flat['results'] ?? []) as $hit) {
        $m = $hit['meta'] ?? [];
        $results[] = [
            'portal' => $m['portal'] ?? '',
            'package' => $m['package'] ?? '',
            'title' => $m['title'] ?? '',
            'notes' => $m['notes'] ?? '',
            'group' => $m['group'] ?? '',
            'url' => $m['url'] ?? '',
            'file' => $m['file'] ?? '',
            'similarity' => $hit['similarity'] ?? 0,
        ];
    }
}

// ---- 3. bounded answer (card-shaped for the chat pane)
debugLog("search backend=$backend results=" . count($results) . " titles=" . json_encode(array_slice(array_map(fn($r) => $r['title'] ?? '', $results), 0, 3)));
$results = array_slice($results, 0, $rows);
foreach ($results as &$r) {
    $r["notes"] = function_exists("mb_substr") ? mb_substr((string) ($r["notes"] ?? ""), 0, 200) : substr((string) ($r["notes"] ?? ""), 0, 200);
}
unset($r);

echo json_encode(['status' => 'ok', 'backend' => $backend, 'results' => $results], JSON_UNESCAPED_UNICODE);
