<?php
declare(strict_types=1);
require_once __DIR__ . '/generatedConstants.php';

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
//
// agentSearch.php (faceted-dataset-search change): ADDITIVE on the same
// contract — (1) facet filters: request fields `portals`, `locations`,
// `groups`, `packages` (arrays of non-empty strings, <=12 values, OR per
// field, AND across fields) join the legacy `portal` string (which
// AND-joins `portals`); every filter is a hard WHERE condition inside the
// ANN pool subquery AND the outer rerank query; malformed input answers
// 400 before any DB/embedding work. (2) facet metadata: request
// `facets: true` adds a top-level `facets` object {portals, locations,
// groups, packages} where portal/location/group carry {value, count}
// arrays (cap 20, count-ordered, name-tiebreak) — counts honor all OTHER
// active filter fields but exclude the facet's own dimension, and are
// independent of the query text; `packages` is a bounded typeahead
// (word/prefix match string in the request's `facetPackage`, cap 10,
// each entry with a sample title; empty match -> []). `rows: 0` with
// facets:true is a facets-only request (no ANN query, empty results) —
// the pane bootstraps chip values that way. Legacy requests (three
// fields, no facets) behave byte-identically. Row shapes share the ONE
// column list from searchRowLib.php (required below).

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
// with public/php/agentRelated.php so both endpoints render identical
// result-row shapes
require_once __DIR__ . '/searchRowLib.php';

// deployment configuration via accessLib: basedir-first (basedir.txt),
// ./-dev copies for local access only; fail safe: "no config path" 500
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
// public key via accessLib basedir-first resolution (no localhost dev
// hard-code: a deployed basedir governs local runs too)
$public_file = $CONFIG['public_pem'] ?? '';
$publicKey = file_get_contents($public_file);

function authValid($token): bool
{
    // non-exiting credential check (decouple-agent-and-search): the search
    // endpoint falls back to the anonymous public path on invalid
    // credentials instead of 401; authCheck keeps the strict-gate behavior
    global $publicKey, $jti_claim;
    $parser = new Parser(new JoseEncoder());
    try {
        $tok = $parser->parse($token);
    } catch (CannotDecodeContent | InvalidTokenStructure | UnsupportedHeaderFound $e) {
        return false;
    }
    assert($tok instanceof UnencryptedToken);
    $check = InMemory::plainText($publicKey);
    $validator = new Validator();
    if (!$validator->validate($tok, new SignedWith(new Sha256(), $check))) {
        return false;
    }
    if (!$validator->validate($tok, new IdentifiedBy($jti_claim))) {
        return false;
    }
    $clock = new SystemClock(new DateTimeZone(date_default_timezone_get()));
    if (!$validator->validate($tok, new LooseValidAt($clock))) {
        return false;
    }
    return true;
}

function authCheck($token): void
{
    if (!authValid($token)) {
        http_response_code(Shared::S_HTTP_UNAUTHORIZED);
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
// public search path (decouple-agent-and-search): search-only requests are
// served WITHOUT credentials — missing/invalid/malformed JWT rides the
// anonymous search instead of 401; every other endpoint keeps its strict
// gate. Anonymous requests embed via the [LOCAL] tier (deployment-local
// spend) and are rows-capped with an explicit note (see below).
$claims = ['user' => '', 'role' => 'anon'];
if ($authHeader !== null && $authHeader !== '') {
    $cand = str_replace('Bearer ', '', $authHeader);
    if (authValid($cand)) {
        $tok = (new Parser(new JoseEncoder()))->parse($cand);
        assert($tok instanceof UnencryptedToken);
        $c = ['user' => (string) $tok->claims()->get('uid', ''), 'role' => (string) $tok->claims()->get('role', 'user')];
        if ($c['user'] !== '') $claims = $c;
    }
}
$isAnon = $claims['user'] === '';
require_once __DIR__ . '/accessLib.php';
// flock mutex (hourly embedding budget counter, task 1.5)
require_once __DIR__ . '/locking.php';

// ---- request parsing (faceted-dataset-search): facet filters validated
// BEFORE any embedding/DB work; malformed input answers 400 naming the
// field — never silently ignored (validation primitives live in
// searchRowLib.php, shared with agentRelated.php)
$data = json_decode(file_get_contents('php://input'), true);
if (!is_array($data)) $data = [];
$query = (string) ($data['query'] ?? '');
$wantFacets = ($data['facets'] ?? null) === true;
$facetPackage = trim((string) ($data['facetPackage'] ?? ''));
try {
    $F = searchFilters($data);
} catch (UnexpectedValueException $e) {
    http_response_code(Shared::S_HTTP_BAD_REQUEST);
    exit(json_encode(['status' => 'error', 'error' => 'invalid filter field: ' . $e->getMessage() . ' (array of non-empty strings, max 12)'], JSON_UNESCAPED_UNICODE));
}
// rows 0 + facets:true = facets-only request (pane bootstrap): no ANN
// query, no embedding call, empty results — every other value clamps as before
$facetsOnly = $wantFacets && ((int) ($data['rows'] ?? 6)) <= 0;
// explorative overview (agent search stage): facets=1 with an EMPTY query
// is a facets-only request too — the facet counts are query-independent,
// so the overview answers even without a term (2026-12-22 live finding:
// the nano session's first facets search answered 0 rows with no counts)
if ($wantFacets && $query === '') $facetsOnly = true;
// anonymous bound (decouple-agent-and-search): [SEARCH] anonRowsCap caps
// anonymous searches (default from generated constants) — capped answers
// carry an explicit note; authorized requests keep the pre-change clamp
$anonCap = max(1, min(
    (int) ($SEARCH['anonRowsCap'] ?? Shared::S_DATASET_SEARCH_ANON_ROWS_CAP),
    Shared::S_DATASET_PAGE_HARD_CAP
));
$rows = $facetsOnly
    ? 0
    : max(1, min((int) ($data['rows'] ?? 6), $isAnon ? $anonCap : 25));
$rowsCapNote = (!$facetsOnly && $isAnon && (int) ($data['rows'] ?? 6) > $anonCap && $rows === $anonCap)
    ? 'anonymous search answers at most ' . $anonCap . ' results (rowsCap ' . $anonCap . ')'
    : '';
if ($query === '' && !$facetsOnly) {
    http_response_code(Shared::S_HTTP_BAD_REQUEST);
    exit(json_encode(['status' => 'error', 'error' => 'missing query']));
}
debugLog("search user=" . (isset($data['portal']) ? $data['portal'] : '') . " query=" . $query
    . " filters=" . json_encode($F) . ($wantFacets ? " facets=1" : ""));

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
    http_response_code(Shared::S_HTTP_SERVER_ERROR);
    exit(json_encode(['status' => 'error', 'error' => 'semantic search not configured for this tier']));
}
function embedTier(array $claims): ?array
{
    // tier routing like agentChat.php: user "any" / role "dummy" / the
    // anonymous public path -> [LOCAL]; role "user" -> [REMOTE]; the
    // embedding endpoint of this tier embeds the query and MUST be the
    // same model family the index was built with. Anonymous spend stays
    // deployment-local, never a hosted key.
    global $INI;
    $uid = (string) ($claims['user'] ?? '');
    $role = (string) ($claims['role'] ?? 'user');
    $section = ($uid === 'any' || $uid === '' || $role === 'dummy' || $role === 'anon') ? 'LOCAL' : 'REMOTE';
    return is_array($INI[$section] ?? null) ? $INI[$section] : null;
}
$timeoutSec = (int) ($EMBED['embtimeout'] ?? 120);
// facets-only bootstraps skip the embedding endpoint entirely (cheap facet
// fetch — the pane requests them per session)
if ($facetsOnly) {
    $vecLit = null;
} else {
    // hourly embedding budget (decouple-agent-and-search tasks 1.5/1.6,
    // owner): [SEARCH] embHourlyCap bounds THIS endpoint's embedding calls
    // for ANONYMOUS clients, one window per clock hour (UTC YmdH),
    // flock-guarded counter in sys_get_temp_dir/agentLocks — valid-JWT
    // clients keep unlimited embedding. Over the budget -> 429 with an
    // explicit error BEFORE any embed spend.
    $embCap = $isAnon
        ? max(1, min(
            (int) ($SEARCH['embHourlyCap'] ?? Shared::S_DATASET_SEARCH_EMB_HOURLY_CAP),
            100000
        ))
        : 0; // 0 = unlimited (valid JWT)
    if ($embCap > 0) {
    ensureGroupWritableDir(sys_get_temp_dir() . '/agentLocks');
    $rateFile = sys_get_temp_dir() . '/agentLocks/agentSearchEmbRate.json';
    $rateOk = false;
    if (acquireLock('agentSearchEmbRate')) {
        $rate = ['hour' => gmdate('YmdH'), 'c' => 0];
        $raw = @file_get_contents($rateFile);
        $prev = $raw !== false ? json_decode((string) $raw, true) : null;
        if (is_array($prev) && ($prev['hour'] ?? '') === gmdate('YmdH') && isset($prev['c'])) {
            $rate['c'] = (int) $prev['c'];
        }
        if ($rate['c'] >= $embCap) {
            releaseLock('agentSearchEmbRate');
            http_response_code(Shared::S_HTTP_TOO_MANY_REQUESTS);
            exit(json_encode(['status' => 'error', 'error' => "hourly embedding limit reached ($embCap/h)"]));
        }
        $rate['c']++;
        file_put_contents($rateFile, json_encode($rate), LOCK_EX);
        if ((fileperms($rateFile) & 0o060) !== 0o060) {
            @chmod($rateFile, 0664); // group-writable (cross-account counter)
        }
        releaseLock('agentSearchEmbRate');
        $rateOk = true;
    }
    if (!$rateOk) {
        // the flock mutex could not be taken (path/mode trouble): fail
        // closed for the embed — an uncountable spend is refused, not sent
        http_response_code(Shared::S_HTTP_UNAVAILABLE);
        exit(json_encode(['status' => 'error', 'error' => 'embedding rate counter unavailable']));
    }
    }
    try {
        $vec = embedQuery((string) $EMBED['emburl'], (string) ($EMBED['embmdl'] ?? 'BAAI/bge-m3'), (string) ($EMBED['embkey'] ?? ''), $query, $timeoutSec);
    } catch (RuntimeException $e) {
        http_response_code(Shared::S_HTTP_BAD_GATEWAY);
        exit(json_encode(['status' => 'error', 'error' => $e->getMessage()]));
    }
    $vecLit = '[' . implode(',', array_map(fn($v) => sprintf('%.9f', $v), $vec)) . ']';
}

// ---- 2. hybrid pgvector + pg_trgm search (the only semantic backend:
//         the former python flat service is never consulted)
$DBINI = is_array($INI['DB'] ?? null) ? $INI['DB'] : [];
$missing = [];
foreach (['dbname', 'dbuser', 'dbpass'] as $k) {
    if (!isset($DBINI[$k]) || (string) $DBINI[$k] === '') $missing[] = "DB.$k";
}
if ($missing !== []) {
    http_response_code(Shared::S_HTTP_SERVER_ERROR);
    exit(json_encode(['status' => 'error', 'error' => 'DB configuration incomplete in config.ini: ' . implode(', ', $missing)]));
}
if (!in_array('pgsql', PDO::getAvailableDrivers(), true)) {
    http_response_code(Shared::S_HTTP_SERVER_ERROR);
    exit(json_encode(['status' => 'error', 'error' => 'pdo_pgsql missing: enable the PHP extension']));
}
$wv = is_numeric($SEARCH['vectorWeight'] ?? null) ? (float) $SEARCH['vectorWeight'] : 1.0;
$wt = is_numeric($SEARCH['trigramWeight'] ?? null) ? (float) $SEARCH['trigramWeight'] : 1.0;
if ($wv < 0 || $wt < 0 || ($wv + $wt) <= 0) {
    http_response_code(Shared::S_HTTP_SERVER_ERROR);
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
    http_response_code(Shared::S_HTTP_BAD_GATEWAY);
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

// ---- 2.5 facet filter application (faceted-dataset-search): every filter
//         is a hard WHERE condition, applied to the ANN pool subquery AND
//         the outer rerank query; portal (string) AND-joins portals.
//         The fragment builder (unique placeholders per occurrence) lives
//         in searchRowLib.php — shared with agentRelated.php.

// facet GROUP BY query for one dimension: counts honor every OTHER filter
// field (own dimension excluded), values non-empty, capped, count-ordered
// with a name-tiebreak — plain aggregations over the (indexed) partition,
// independent of the query text (design D2)
function facetCounts(PDO $pdo, string $dimExpr, array $F, array $skipFields): array
{
    $sub = $F;
    // skipped fields UNSET (not zeroed): `portal` is a scalar field — an
    // empty array would be truthy-matched by searchFilterFrag and leak an
    // equality condition into every facet count
    foreach ($skipFields as $sf) unset($sub[$sf]);
    $bind = [];
    $frag = searchFilterFrag($sub, 'fc', $bind);
    $sql = 'SELECT ' . $dimExpr . ' AS value, count(*) AS count FROM datasets d'
        . ' WHERE d.portal IS NOT NULL AND d.portal <> \'\''
        . ($frag !== '' ? ' AND ' . $frag : '')
        . ($dimExpr !== 'd.portal' ? ' AND ' . $dimExpr . ' IS NOT NULL AND ' . $dimExpr . ' <> \'\'' : '')
        . ' AND ' . structuredOnlyFrag('d.')
        . ' GROUP BY ' . $dimExpr . ' ORDER BY count(*) DESC, value ASC LIMIT 20';
    $stmt = $pdo->prepare($sql);
    foreach ($bind as $ph => $v) $stmt->bindValue($ph, $v, PDO::PARAM_STR);
    $stmt->execute();
    return array_map(fn($r) => ['value' => (string) $r['value'], 'count' => (int) $r['count']], $stmt->fetchAll(PDO::FETCH_ASSOC));
}

// package typeahead facet: word/prefix match under the remaining filters,
// capped at 10 with one representative title — packages are never listed
// unbounded (2,361 distinct values)
function facetPackages(PDO $pdo, array $F, string $match): array
{
    if ($match === '') return [];
    $sub = $F;
    $sub['packages'] = []; // own dimension excluded (spec)
    $bind = [':pkgw' => $match, ':pkgpfx' => $match . '%'];
    $frag = searchFilterFrag($sub, 'fp', $bind);
    $sql = 'SELECT d.package AS value, count(*) AS count, min(d.title) AS sample'
        . ' FROM datasets d'
        . ' WHERE d.package IS NOT NULL AND d.package <> \'\''
        . ($frag !== '' ? ' AND ' . $frag : '')
        . ' AND ' . structuredOnlyFrag('d.')
        . ' AND (d.package ILIKE :pkgpfx OR word_similarity(:pkgw, d.package) >= 0.35)'
        . ' GROUP BY d.package ORDER BY word_similarity(:pkgw, d.package) DESC, count(*) DESC, value ASC LIMIT 10';
    $stmt = $pdo->prepare($sql);
    foreach ($bind as $ph => $v) $stmt->bindValue($ph, $v, PDO::PARAM_STR);
    $stmt->execute();
    return array_map(fn($r) => [
        'value' => (string) $r['value'], 'count' => (int) $r['count'],
        'sample' => (string) ($r['sample'] ?? ''),
    ], $stmt->fetchAll(PDO::FETCH_ASSOC));
}

$F['portal'] = $F['portal'] ?? '';
// structured-only searching (structured-only-search): hard restriction to
// loader-backed kinds for DB result sets AND facet counts — the app never
// surfaces rows it cannot load; the shared kind list rides the generated
// constants; wfs/arcrest url markers count as geo kinds even with a junk
// mimetype stamp
function structuredOnlyFrag(string $p = 'd.'): string
{
    $clauses = [];
    foreach (explode(',', Shared::S_DATASET_STRUCTURED_SEARCH_KINDS) as $kind) {
        $clauses[] = $p . "mimetype ILIKE '%" . strtolower(trim($kind)) . "%'";
    }
    $clauses[] = $p . "url ILIKE '%service=wfs%'";
    $clauses[] = $p . "url ~* '/(featureserver|mapserver)/[0-9]+/query'";
    return '(' . implode(' OR ', $clauses) . ')';
}
// per-portal word blacklist union over the REQUESTED portal scope; the
// legacy unscoped behavior (union of ALL configured lists) is preserved
// when no portal filter is active
if ($F['portal'] === '' && $F['portals'] === []) {
    $blacklist = loadSearchBlacklist(__DIR__ . '/blacklist.json', '');
} else {
    $blacklist = [];
    foreach (array_unique(array_merge($F['portal'] !== '' ? [$F['portal']] : [], $F['portals'])) as $bp) {
        foreach (loadSearchBlacklist(__DIR__ . '/blacklist.json', $bp) as $w) $blacklist[] = $w;
    }
    $blacklist = array_values(array_unique($blacklist));
}
$triWords = filterQueryWords($query, $blacklist);

// ranking + facets: facets-only bootstraps run the facet queries alone
$results = [];
$facetsOut = $wantFacets ? ['portals' => [], 'locations' => [], 'groups' => [], 'packages' => []] : null;
try {
    if ($facetsOnly) {
        $facetsOut['portals'] = facetCounts($pdo, 'd.portal', $F, ['portal', 'portals']);
        $facetsOut['locations'] = facetCounts($pdo, 'd.location', $F, ['locations']);
        $facetsOut['groups'] = facetCounts($pdo, 'd.group_name', $F, ['groups']);
        $facetsOut['packages'] = facetPackages($pdo, $F, $facetPackage);
    } else {
        try {
            // trigram signal: per query word, the best fuzzy word-similarity against
            // title/notes (words split client-safe, punctuation dropped, portal
            // blacklist words removed above). Word-level
            // max beats whole-string similarity() on this corpus — a generic word
            // like "Karlsruhe" no longer outranks the topical word (owner review
            // 2026-12-15: "Schulen Karlsruhe" must surface school datasets).
            $triExpr = '(SELECT COALESCE(max(greatest(word_similarity(w, d.title), word_similarity(w, d.notes_description))), 0)'
                . ' FROM unnest(string_to_array(:QWORD, \' \')) AS w)';
            // ANN prefilter (design D1 escape hatch, live since govdata 2026-12-15):
            // on ~500k rows the trigram expression cannot full-scan anywhere near
            // interactive latency — the HNSW index picks a candidate pool (top ~10x
            // rows by cosine), the combined scoring reranks only that pool.
            // 2026-12-16: trigram signal over the renamed notes_description column
            // (notes + description combined); LEFT JOIN licenses exposes the
            // normalized license uri/label + provenance columns per result.
            // faceted-dataset-search D6: with area filters active the pool
            // widens x10 (a selective filter can make the HNSW scan walk past
            // ef_search candidates before filling the pool)
            $poolBind = [];
            $poolFrag = searchFilterFrag($F, 'p', $poolBind);
            $outBind = [];
            $outFrag = searchFilterFrag($F, 'o', $outBind);
            $filtersActive = $poolFrag !== '';
            $pool = max(200, $rows * 10) * ($filtersActive ? 10 : 1);
            $sql = 'SELECT ' . SEARCH_ROW_COLUMNS . ', ' . searchDupCountExpr() . ' AS dup_count,'
                . ' (' . $wvS . ' * (1 - (d.embedding <=> :vec1::vector))'
                . ' + ' . $wtS . ' * ' . str_replace(':QWORD', ':q1', $triExpr) . ')'
                . ' / (' . $wvS . ' + ' . $wtS . ') AS similarity,'
                . ' 1 - (d.embedding <=> :vec2::vector) AS vector_score,'
                . str_replace(':QWORD', ':q2', $triExpr) . ' AS trigram_score'
                . ' FROM datasets d LEFT JOIN licenses l ON l.id = d.license_id'
                . ' WHERE d.id IN (SELECT dp.id FROM datasets dp'
                . ($poolFrag !== '' ? ' WHERE ' . str_replace('d.', 'dp.', $poolFrag) . ' AND ' . structuredOnlyFrag('dp.') : ' WHERE ' . structuredOnlyFrag('dp.'))
                . ' ORDER BY dp.embedding <=> :vec3::vector LIMIT ' . (int) $pool . ')'
                . ($outFrag !== '' ? ' AND ' . $outFrag : '')
                . ' AND ' . structuredOnlyFrag('d.')
                . ' ORDER BY similarity DESC LIMIT :rows';
            $stmt = $pdo->prepare($sql);
            $stmt->bindValue(':vec1', $vecLit);
            $stmt->bindValue(':vec2', $vecLit);
            $stmt->bindValue(':vec3', $vecLit);
            foreach ([':q1', ':q2'] as $p) $stmt->bindValue($p, $triWords, PDO::PARAM_STR);
            foreach ($poolBind as $ph => $v) $stmt->bindValue($ph, $v, PDO::PARAM_STR);
            foreach ($outBind as $ph => $v) $stmt->bindValue($ph, $v, PDO::PARAM_STR);
            $stmt->bindValue(':rows', $rows, PDO::PARAM_INT);
            $stmt->execute();
            $results = $stmt->fetchAll(PDO::FETCH_ASSOC);
        } catch (PDOException $e) {
            http_response_code(Shared::S_HTTP_BAD_GATEWAY);
            exit(json_encode(['status' => 'error', 'error' => 'search query failed']));
        }
        if ($wantFacets) {
            $facetsOut['portals'] = facetCounts($pdo, 'd.portal', $F, ['portal', 'portals']);
            $facetsOut['locations'] = facetCounts($pdo, 'd.location', $F, ['locations']);
            $facetsOut['groups'] = facetCounts($pdo, 'd.group_name', $F, ['groups']);
            $facetsOut['packages'] = facetPackages($pdo, $F, $facetPackage);
        }
    }
} catch (PDOException $e) {
    http_response_code(Shared::S_HTTP_BAD_GATEWAY);
    exit(json_encode(['status' => 'error', 'error' => 'facet query failed']));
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

$answer = ['status' => 'ok', 'backend' => $backend, 'results' => $results];
// facets key ONLY when requested (legacy responses stay byte-identical)
if ($facetsOut !== null) $answer['facets'] = $facetsOut;
if ($rowsCapNote !== '') $answer['note'] = $rowsCapNote;
echo json_encode($answer, JSON_UNESCAPED_UNICODE);
