<?php
declare(strict_types=1);
require_once __DIR__ . '/generatedConstants.php';

// agentRelated.php (faceted-dataset-search change): related-dataset
// endpoint — JWT gated like agentSearch.php, same auth tiering and [DB]
// connection resolution, NO embedding endpoint (uses the seed row's
// stored embedding). Given a seed document id from a previous search
// result it returns related documents for one mode:
//   siblings    other resources of the same CKAN dataset (same
//               dataset_id, falling back to same portal+package when no
//               uuid), ranked by cosine distance to the seed embedding —
//               complementary formats of one dataset
//   similar     nearest embedding neighbors (cosine >= [SEARCH]
//               relatedMinSimilarity, default 0.55) excluding the seed's
//               own dataset and duplicate group — topical alternates
//   equivalents exact copies via dup_groups FIRST, then title twins
//               (word_similarity(title, seedTitle) >= committed 0.55,
//               blended 0.5x vector similarity) in a DIFFERENT portal or
//               a different location, best match per portal + location
//               (DISTINCT ON) — copies and cross-location counterparts,
//               the core teaching use case
// Body: {id, mode, rows? (1..6), portals?/locations?/groups?/packages?
// (optional area context)}. Optional area filters MUST NOT exclude the
// seed document (400 naming the contradiction); without them relations
// cross portals and locations by design. Answer: {status:'ok',
// results:[<search result shape via searchRowLib.php + related +
// related_score>]}; seed missing -> 404, DB unreachable -> 502, malformed
// input -> 400 (all JSON {status:error,...}). Response shaping mirrors
// agentSearch.php (notes key, null-normalized metadata, geo decode,
// notes truncated 200 chars) — the two endpoint headers must stay in
// sync.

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

// shared search-row column list (faceted-dataset-search): ONE definition
// with public/php/agentSearch.php so both endpoints render identical
// result-row shapes
require_once __DIR__ . '/searchRowLib.php';

// deployment configuration via accessLib: identical resolution to
// agentSearch.php (local helpers kept in sync with it)
require_once __DIR__ . '/accessLib.php';
$__FILES = accessFiles();
if (!accessConfigOk($__FILES)) {
    http_response_code(Shared::S_HTTP_SERVER_ERROR);
    exit('no config path: provide basedir.txt + access.ini (JTI) + public.pem + users.csv in the basedir');
}
$CONFIG['jti_claim'] = $__FILES['jti'];
$CONFIG['public_pem'] = $__FILES['public'];

if (!is_file(accessConfigIniFile())) {
    http_response_code(Shared::S_HTTP_SERVER_ERROR);
    exit('Agent not configured: copy config.ini.example to config.ini');
}
$INI = parse_ini_file(accessConfigIniFile(), true, INI_SCANNER_TYPED);
$SEARCH = is_array($INI['SEARCH'] ?? null) ? $INI['SEARCH'] : [];

$jti_claim = $CONFIG['jti_claim'];
$public_file = $CONFIG['public_pem'] ?? '';
$publicKey = file_get_contents($public_file);

function authCheck($token): void
{
    global $publicKey, $jti_claim;
    $parser = new Parser(new JoseEncoder());
    try {
        $tok = $parser->parse($token);
    } catch (CannotDecodeContent | InvalidTokenStructure | UnsupportedHeaderFound $e) {
        http_response_code(Shared::S_HTTP_UNAUTHORIZED);
        exit('Unauthorized');
    }
    assert($tok instanceof UnencryptedToken);
    $check = InMemory::plainText($publicKey);
    $validator = new Validator();
    if (!$validator->validate($tok, new SignedWith(new Sha256(), $check))) {
        http_response_code(Shared::S_HTTP_UNAUTHORIZED);
        exit('Unauthorized');
    }
    if (!$validator->validate($tok, new IdentifiedBy($jti_claim))) {
        http_response_code(Shared::S_HTTP_UNAUTHORIZED);
        exit('Unauthorized');
    }
    $clock = new SystemClock(new DateTimeZone(date_default_timezone_get()));
    if (!$validator->validate($tok, new LooseValidAt($clock))) {
        http_response_code(Shared::S_HTTP_UNAUTHORIZED);
        exit('Unauthorized');
    }
}

if (($_SERVER['REQUEST_METHOD'] ?? '') === 'OPTIONS') {
    http_response_code(204);
    exit();
}
function parseTokenFull($token): array
{
    // local copy of agentSearch.php's helper (agentRelated must run
    // standalone); validates via the local authCheck and returns uid/role
    global $publicKey;
    $parser = new Parser(new JoseEncoder());
    $tok = null;
    try {
        $tok = $parser->parse($token);
    } catch (CannotDecodeContent | InvalidTokenStructure | UnsupportedHeaderFound $e) {
        http_response_code(Shared::S_HTTP_UNAUTHORIZED);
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
    http_response_code(Shared::S_HTTP_UNAUTHORIZED);
    exit('Unauthorized');
}
$claims = parseTokenFull(str_replace('Bearer ', '', $authHeader));
if ($claims['user'] === '') {
    http_response_code(Shared::S_HTTP_UNAUTHORIZED);
    exit('Unauthorized');
}
require_once __DIR__ . '/accessLib.php';

function jsonError(int $code, string $message): never
{
    http_response_code($code);
    exit(json_encode(['status' => 'error', 'error' => $message], JSON_UNESCAPED_UNICODE));
}

// ---- request parsing + validation (before any DB work)
$data = json_decode(file_get_contents('php://input'), true);
if (!is_array($data)) $data = [];
$seedId = trim((string) ($data['id'] ?? ''));
$mode = (string) ($data['mode'] ?? '');
$rows = max(1, min((int) ($data['rows'] ?? 6), 6));
if ($seedId === '') jsonError(400, 'missing id (document id of a previous search result)');
if (!in_array($mode, ['siblings', 'similar', 'equivalents'], true)) {
    jsonError(400, "invalid mode \"$mode\" — valid modes: siblings, similar, equivalents");
}

// ---- filter validation + query machinery live in relatedLib.php
// (shared verbatim with test harnesses); malformed filters answer 400
// naming the field, all before any DB work
require_once __DIR__ . '/relatedLib.php';
try {
    $F = searchFilters($data);
    // the legacy `portal` string is not part of the related contract — a
    // portal scope rides `portals`
    if (($data['portal'] ?? '') !== '') $F['portals'] = array_values(array_unique(array_merge($F['portals'], [(string) $data['portal']])));
} catch (UnexpectedValueException $e) {
    jsonError(400, 'invalid filter field: ' . $e->getMessage() . ' (array of non-empty strings, max 12)');
}
debugLog("related user={$claims['user']} mode=$mode seed=$seedId filters=" . json_encode($F));

// ---- DB connection (same [DB] handling as agentSearch.php)
$DBINI = is_array($INI['DB'] ?? null) ? $INI['DB'] : [];
$missing = [];
foreach (['dbname', 'dbuser', 'dbpass'] as $k) {
    if (!isset($DBINI[$k]) || (string) $DBINI[$k] === '') $missing[] = "DB.$k";
}
if ($missing !== []) {
    jsonError(500, 'DB configuration incomplete in config.ini: ' . implode(', ', $missing));
}
if (!in_array('pgsql', PDO::getAvailableDrivers(), true)) {
    jsonError(500, 'pdo_pgsql missing: enable the PHP extension');
}
$dbhost = (string) ($DBINI['dbhost'] ?? '127.0.0.1');
$dbport = (string) ($DBINI['dbport'] ?? '5432');
$dsn = 'pgsql:host=' . $dbhost . ';port=' . $dbport . ';dbname=' . (string) $DBINI['dbname'];
try {
    $pdo = new PDO($dsn, (string) $DBINI['dbuser'], (string) $DBINI['dbpass'], [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_TIMEOUT => 10,
    ]);
} catch (PDOException $e) {
    jsonError(502, "database unavailable (host=$dbhost port=$dbport, dbname={$DBINI['dbname']})");
}

// ---- seed resolution
try {
    $st = $pdo->prepare('SELECT id, portal, package, title, dataset_id, dup_group_id, location,'
        . " embedding::text AS emb FROM datasets WHERE id = :id");
    $st->execute([':id' => $seedId]);
    $seed = $st->fetch(PDO::FETCH_ASSOC);
} catch (PDOException $e) {
    jsonError(502, 'seed query failed');
}
if ($seed === false) {
    jsonError(404, "unknown document id \"$seedId\"");
}

// ---- optional area context: must not contradict the seed (design D3)
if ($conflict = seedFilterConflict($F, $seed)) {
    jsonError(400, "area filter $conflict contradicts the seed document (portal={$seed['portal']}, location=" . ($seed['location'] ?? 'null') . ')');
}

$minSim = is_numeric($SEARCH['relatedMinSimilarity'] ?? null) ? (float) $SEARCH['relatedMinSimilarity'] : 0.55;
try {
    $results = relatedQuery($pdo, $mode, $seed, $F, $rows, $minSim, 0.55);
} catch (PDOException $e) {
    jsonError(502, 'related query failed');
}
unset($r);
$results = array_map(function ($r) use ($mode) {
    $r['related'] = $mode;
    $r['related_score'] = (float) $r['related_score'];
    // response shaping mirrors agentSearch.php (keep the two headers in sync):
    // 'notes' response key, null-normalized metadata, decoded geo
    $r['notes'] = (string) ($r['notes_description'] ?? '');
    unset($r['notes_description']);
    foreach (['license', 'license_label', 'location', 'crawled_at', 'date', 'latest', 'dataset_id'] as $k) {
        $r[$k] = isset($r[$k]) && $r[$k] !== null && (string) $r[$k] !== '' ? (string) $r[$k] : null;
    }
    $r['dup_count'] = isset($r['dup_count']) && $r['dup_count'] !== null ? (int) $r['dup_count'] : null;
    $r['geo'] = isset($r['geo']) && is_string($r['geo']) && $r['geo'] !== '' ? (json_decode($r['geo'], true) ?? null) : null;
    return $r;
}, $results);

debugLog("related mode=$mode results=" . count($results));
foreach ($results as &$r) {
    $r['notes'] = function_exists('mb_substr') ? mb_substr((string) ($r['notes'] ?? ''), 0, 200) : substr((string) ($r['notes'] ?? ''), 0, 200);
}
unset($r);

echo json_encode(['status' => 'ok', 'mode' => $mode, 'results' => $results], JSON_UNESCAPED_UNICODE);
