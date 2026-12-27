<?php
declare(strict_types=1);

// pgCorpusLib.php (ckan crawler change): the shared corpus machinery of
// the search index tooling — harvest mapping, stable identity, sync
// classification and the schema/upsert/embedding primitives. Required by
// tools/pgImport.php (offline imports) and tools/ckanCrawl.php (live CKAN
// crawls) so both CLIs map columns byte-identically; extraction moved the
// helpers verbatim (no behavior change; steps Documented in the archived
// change add-ckan-crawler-dup-groups).
//
// (faceted-dataset-search change): also requires the shared search-row
// column list (php endpoints dir — searchRowLib.php — one definition used
// by the CLI tooling here AND the two search endpoints) and extends
// applySchema with the facet-count b-tree indexes (location, group_name).

// the php ENDPOINTS dir: the SERVER deploys the bundle as <repo>/php
// (tools/ sibling), the repo keeps it in public/php (vite DEVPROXY
// docroot) — same layout rule as resolveConfigIni's basedir.txt lookup.
function phpEndpointDir(string $repo): string
{
    foreach (['php', 'public/php'] as $rel) {
        if (is_dir($repo . '/' . $rel)) return $repo . '/' . $rel;
    }
    fail('php endpoint dir not found (expected php/ or public/php next to tools/)');
}

$PHPDIR = phpEndpointDir(dirname(__DIR__));
require_once $PHPDIR . '/searchRowLib.php';

function out(string $m): void { echo $m . "\n"; }
function fail(string $m, int $code = 1): never { fwrite(STDERR, "error: $m\n"); exit($code); }

// ---- config resolution: config.ini ALWAYS comes from basedir.txt
// (owner 2026-12-22: "config.ini is defined via basedir.txt — specify a
// path to basedir.txt, which lives in the deployment php code dir").
// Layouts: the REPO keeps the php endpoints in public/php (vite DEVPROXY
// docroot) and the bundle in dist/php; the SERVER deploys that bundle as
// <root>/php (tools/ as its sibling). basedir.txt points at the access
// dir holding config.ini / users.csv in both layouts.
function resolveConfigIni(string $explicitBasedirTxt, string $repo): string
{
    $candidates = [];
    if ($explicitBasedirTxt !== '') {
        if (!is_file($explicitBasedirTxt)) fail("basedir.txt not found: $explicitBasedirTxt");
        $candidates[] = $explicitBasedirTxt;
    }
    foreach (['php/basedir.txt', 'public/php/basedir.txt'] as $rel) {
        $p = $repo . '/' . $rel;
        if (is_file($p)) $candidates[] = $p;
    }
    foreach ($candidates as $txt) {
        $bd = rtrim(trim((string) @file_get_contents($txt), "\"' \t\n\r\0\x0B"), '/');
        if ($bd !== '' && is_file($bd . '/config.ini')) return $bd . '/config.ini';
    }
    fail('no basedir.txt resolved (it names the DIRECTORY that holds config.ini): pass --basedir-txt <path>');
}

// ---- harvest side, mirroring tools/agentIndex.py semantics

// known license uris (owner corpus 2026-12-16) -> human-readable label;
// unknown uris are imported with a NULL label, never a wrong one
const LICENSE_LABELS = [
    'http://dcat-ap.de/def/licenses/cc-by/4.0' => 'CC BY 4.0',
    'http://dcat-ap.de/def/licenses/cc-by-nd/4.0' => 'CC BY-ND 4.0',
    'http://dcat-ap.de/def/licenses/cc-by-nc/4.0' => 'CC BY-NC 4.0',
    'http://dcat-ap.de/def/licenses/cc-zero' => 'CC0 1.0',
    'http://dcat-ap.de/def/licenses/cc-zero/3.0' => 'CC0 1.0 (DE)',
    'dl-de/by-2-0' => 'Data licence Germany - attribution - 2.0',
    'dl-de/zero-2-0' => 'Data licence Germany - zero - 2.0',
];

function licenseUpsert(PDO $pdo, string $uri): int
{
    // identity-mapped licenses rows, deduped by uri: DO UPDATE (not DO
    // NOTHING) so RETURNING emits the existing id too; an existing label is
    // never overwritten by EXCLUDED values
    static $cache = [];
    if (isset($cache[$uri])) return $cache[$uri];
    $st = $pdo->prepare('INSERT INTO licenses (uri, label) VALUES (?, ?)'
        . ' ON CONFLICT (uri) DO UPDATE SET uri = EXCLUDED.uri RETURNING id');
    $st->execute([$uri, LICENSE_LABELS[$uri] ?? null]);
    $id = (int) $st->fetchColumn();
    $cache[$uri] = $id;
    return $id;
}

function fileExtMime(string $path): string
{
    // extension of the LAST path segment only — a dot inside the host
    // (www.berlin.de, mobidata-bw.de) must never leak into the mimetype;
    // alphanumeric cap rejects page-path junk (owner-reported 2026-12-16:
    // 'de/sen/.../wahlatlas-eu/' derived from a HTML page URL)
    $base = preg_replace('/[?&#].*$/', '', trim($path));
    $seg = substr($base, (int) strrpos($base, '/') + 1);
    $dot = strrpos($seg, '.');
    if ($dot === false || $dot === 0 || $dot === strlen($seg) - 1) return '';
    $ext = strtolower(substr($seg, $dot + 1));
    return preg_match('/^[a-z0-9]{1,12}$/', $ext) ? $ext : '';
}

// declared format inside the URL query string (owner rule 2026-12-22):
// ka-tp geoportal links carry `f=geojson` (ESRI FeatureServer queries),
// other endpoints use `format=...` / `outputFormat=...` — whenever the
// URL declares its format, that value IS the mimetype (if none explicitly
// given otherwise). Alphanumeric cap rejects query junk.
function urlDeclaredMime(string $url): string
{
    // geo service endpoints (structured-only-search): service-only WFS
    // urls -> 'wfs', ArcGIS FeatureServer/MapServer .../N/query (f=geojson
    // answers) -> 'geojson' — BEFORE the declared-format fallback, so
    // crawls type them without a migration
    $lower = strtolower($url);
    if (str_contains($lower, 'service=wfs') && !str_contains($lower, 'typenames=')
        && !str_contains($lower, 'outputformat=')) {
        return 'wfs';
    }
    if (preg_match('#/(featureserver|mapserver)/\d+/query#i', $lower)) return 'geojson';
    $q = '';
    $qpos = strpos($url, '?');
    if ($qpos !== false) $q = substr($url, $qpos + 1);
    if ($q === '') return '';
    foreach (['format', 'f', 'outputformat'] as $param) {
        if (preg_match('/(?:^|&)' . $param . '=([a-z0-9]{1,12})(?:&|$)/i', $q, $m)) {
            return strtolower($m[1]);
        }
    }
    return '';
}

// two harvest shapes exist (owner files, 2026-12-15); normalize to the
// table columns: 'url' = the real resource link, 'mimetype' = type string
function normalizeRow(array $m): array
{
    $url = trim((string) ($m['url'] ?? ''));
    $file = trim((string) ($m['file'] ?? ''));
    if (preg_match('#^https?://#i', $url)) {
        // tp-style: url = link, file = local mirror path -> derive mimetype
        // (file extension, URL extension, then the URL-declared format)
        return ['mimetype' => fileExtMime($file) ?: fileExtMime($url) ?: urlDeclaredMime($url), 'url' => $url];
    }
    // older ka-tp harvests: url = mimetype/format string, file = link
    return ['mimetype' => $url, 'url' => $file];
}

// combined corpus text (owner decision 2026-12-16): notes + description,
// joined by newline when both carry different content; identical texts
// once; else whichever is filled
function combinedNotes(string $notes, string $description): string
{
    if ($notes === '') return $description;
    if ($description === '' || $description === $notes) return $notes;
    return $notes . "\n" . $description;
}

// harvest timestamps -> absolute-instant literals for timestamptz columns.
// JSON rows carry epoch MILLISECONDS, CSV rows UTC datetime strings
// (verified 2026-12-16); anything else -> NULL, never an abort
function tsFromHarvest($v): ?string
{
    if (is_int($v) || (is_string($v) && preg_match('/^\d+$/', trim($v)) && strlen(trim($v)) >= 10)) {
        $ms = (int) trim((string) $v);
        if (strlen(trim((string) $v)) >= 12) {
            return gmdate('Y-m-d H:i:s', intdiv($ms, 1000)) . sprintf('.%03d+00', $ms % 1000);
        }
        return gmdate('Y-m-d H:i:s', $ms) . '+00'; // epoch seconds fallback
    }
    if (is_string($v) && trim($v) !== '') {
        $utc = new DateTimeZone('UTC');
        $d = DateTimeImmutable::createFromFormat('Y-m-d H:i:s.u', trim($v), $utc)
            ?: DateTimeImmutable::createFromFormat('Y-m-d H:i:s', trim($v), $utc)
            ?: DateTimeImmutable::createFromFormat('Y-m-d', trim($v), $utc);
        if ($d) return $d->format('Y-m-d H:i:s') . '+00';
    }
    return null;
}

// --crawled: portal-crawl wall time (owner-given, Europe/Berlin, design D2)
function parseCrawledAt(string $v): string
{
    $berlin = new DateTimeZone('Europe/Berlin');
    $s = trim($v);
    $d = DateTimeImmutable::createFromFormat('Y-m-d H:i:s', $s, $berlin)
        ?: DateTimeImmutable::createFromFormat('Y-m-d H:i', $s, $berlin);
    if (!$d) fail("--crawled must be 'Y-m-d H:i[:s]': $v");
    return $d->format('Y-m-d H:i:sO');
}

// per-row geo passthrough: objects/arrays -> JSON, JSON strings validated,
// anything unusable -> NULL with a warning (imports never die on geo)
function geoLiteral($v): ?string
{
    if ($v === null) return null;
    if (is_array($v) || is_object($v)) {
        $j = json_encode($v, JSON_UNESCAPED_UNICODE);
        return $j === false ? null : $j;
    }
    $s = trim((string) $v);
    if ($s === '') return null;
    json_decode($s);
    if (json_last_error() !== JSON_ERROR_NONE) {
        out("warning: row geo is not valid JSON -> storing NULL");
        return null;
    }
    return $s;
}

function flatRow(array $m): array
{
    ['mimetype' => $mimetype, 'url' => $url] = normalizeRow($m);
    return [
        'portal' => '', 'package' => (string) ($m['package'] ?? ''),
        'title' => trim((string) ($m['title'] ?? '')),
        'notes_description' => combinedNotes(trim((string) ($m['notes'] ?? '')), trim((string) ($m['description'] ?? ''))),
        'group' => (string) ($m['group'] ?? ''),
        'mimetype' => $mimetype, 'url' => $url,
        // license holds the RAW harvest license_id (empty -> NULL reference
        // at upsert time); location/geo are row-level (CLI defaults win per
        // batch only when the row carries none)
        'license' => trim((string) ($m['license_id'] ?? $m['license'] ?? '')),
        'date' => tsFromHarvest($m['date'] ?? null),
        'latest' => tsFromHarvest($m['latest'] ?? null),
        'location' => trim((string) ($m['location'] ?? '')),
        'geo' => geoLiteral($m['geo'] ?? null),
        'crawled_at' => null,
        // incremental-sync identity (owner decisions 2026-12-16): name =
        // resource name (identity component), rid = CKAN RESOURCE uuid when
        // a future harvest exports it, dataset_id = harvest 'id' (the CKAN
        // dataset uuid, one per package)
        'name' => trim((string) ($m['name'] ?? '')),
        'rid' => trim((string) ($m['rid'] ?? $m['resource_id'] ?? '')),
        'dataset_id' => trim((string) ($m['id'] ?? '')),
    ];
}

function jsonRows(string $path, int $limit): array
{
    $d = json_decode((string) file_get_contents($path), true);
    if (!is_array($d)) fail("json not readable/an array: $path");
    $out = [];
    foreach ($d as $m) {
        if ($limit > 0 && count($out) >= $limit) break;
        if (!is_array($m)) continue;
        $r = flatRow($m);
        if ($r['title'] === '' && $r['notes_description'] === '') continue;
        $out[] = $r;
    }
    return $out;
}

function csvRows(string $path, int $limit): Generator
{
    $h = @fopen($path, 'r');
    if ($h === false) fail("csv not readable: $path");
    $head = fgetcsv($h);
    if ($head === false) fail("csv empty: $path");
    try {
        for ($n = 0; ($row = fgetcsv($h)) !== false; $n++) {
            if ($limit > 0 && $n >= $limit) break;
            $m = [];
            foreach ($head as $i => $col) $m[trim($col)] = $row[$i] ?? '';
            if (!isset($m['title'])) fail("csv misses the title column: $path");
            $r = flatRow($m);
            if ($r['title'] === '' && $r['notes_description'] === '') continue;
            yield $r;
        }
    } finally {
        fclose($h);
    }
}

function docId(array $m, int $i): string
{
    return $m['portal'] . ':' . $m['package'] . ':' . $i;
}

// per-import metadata stamping: portal id, the batch crawl time (--crawled,
// NULL when unset) and the batch location default (row values win — design
// D4)
function stampBatchMeta(array $m, string $portal, ?string $crawledLit, string $cliLocation): array
{
    $m['portal'] = $portal;
    $m['crawled_at'] = $crawledLit;
    if (($m['location'] ?? '') === '' && $cliLocation !== '') $m['location'] = $cliLocation;
    return $m;
}

// ---- incremental-sync identity (add-incremental-dataset-sync) ----

// stable content-derived document id (design D1, owner review 2026-12-16:
// descriptive separation over numbering)
function syncKey12(?string $name, string $url): string
{
    return substr(sha1(($name ?? '') . '|' . $url), 0, 12);
}

// descriptive tie bundle for rows sharing package+name+url (govdata
// station/period rows): notes/description carry the per-row text, date =
// created, latest = last_modified-else-created (verified unique within all
// govdata tie groups 2026-12-16)
function tieBundleHash(array $r): string
{
    return substr(sha1(($r['notes_description'] ?? '') . "\x1f" . ($r['date'] ?? '') . "\x1f" . ($r['latest'] ?? '')), 0, 6);
}

// content fingerprint for sync classification (design D2): corpus text +
// link/format/license/harvest stamps; provenance (crawled_at/location/geo)
// and the stable dataset uuid are excluded; $withName=false while legacy
// rows still carry NULL names (re-key pass)
function fingerprint(array $f, bool $withName): string
{
    $parts = [
        trim((string) ($f['title'] ?? '')),
        trim((string) ($f['notes_description'] ?? '')),
        trim((string) ($f['group'] ?? $f['group_name'] ?? '')),
        trim((string) ($f['mimetype'] ?? '')),
        trim((string) ($f['url'] ?? '')),
        trim((string) ($f['license'] ?? '')),
        normTs($f['date'] ?? null),
        normTs($f['latest'] ?? null),
    ];
    if ($withName) $parts[] = trim((string) ($f['name'] ?? ''));
    return sha1(implode("\x1f", $parts));
}

// timestamp comparison form: epoch seconds via strtotime (micros equal on
// both sides at portal fidelity); unparseable -> trimmed literal
function normTs($s): string
{
    if ($s === null || trim((string) $s) === '') return '';
    $s = trim((string) $s);
    $t = strtotime($s);
    if ($t !== false) return (string) $t;
    $t = strtotime(preg_replace('/\s*\+\d{2}(:?\d{2})?$/', '', $s) ?? $s);
    return $t !== false ? (string) $t : $s;
}

// harvest group counting for tie detection (rows sharing package+name+url)
function tieGroupCounts(array $rows): array
{
    $grp = [];
    foreach ($rows as $r) {
        $g = ($r['package'] ?? '') . "\x1f" . ($r['name'] ?? '') . "\x1f" . ($r['url'] ?? '');
        $grp[$g] = ($grp[$g] ?? 0) + 1;
    }
    return array_filter($grp, fn($c) => $c > 1);
}

function embedChunk(array $cfg, array $texts, int $timeout = 120): array
{
    $body = json_encode(['model' => $cfg['embmdl'], 'input' => $texts], JSON_THROW_ON_ERROR);
    $ch = curl_init($cfg['emburl']);
    if ($ch === false) fail('curl init failed');
    curl_setopt_array($ch, [
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_POST => true,
        CURLOPT_FOLLOWLOCATION => false,
        CURLOPT_PROTOCOLS => CURLPROTO_HTTP | CURLPROTO_HTTPS,
        CURLOPT_CONNECTTIMEOUT => 10,
        CURLOPT_TIMEOUT => $timeout,
        CURLOPT_HTTPHEADER => array_values(array_filter([
            'Content-Type: application/json',
            $cfg['embkey'] !== '' ? 'Authorization: Bearer ' . $cfg['embkey'] : '',
        ], 'strlen')),
        CURLOPT_POSTFIELDS => $body,
    ]);
    $res = curl_exec($ch);
    $code = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
    if ($res === false) fail('embedding endpoint unreachable: ' . curl_error($ch), 2);
    curl_close($ch);
    if ($code !== 200) fail("embedding endpoint answered HTTP $code", 2);
    $j = json_decode((string) $res, true);
    if (is_array($j) && isset($j['embeddings'])) return $j['embeddings'];          // ollama
    if (is_array($j) && isset($j['data'])) return array_map(fn($d) => $d['embedding'], $j['data']); // openai-style
    fail('unexpected embedding response shape', 2);
}

function normalize(array $v): array
{
    $s = 0.0;
    foreach ($v as $x) $s += $x * $x;
    $s = sqrt($s) ?: 1.0;
    return array_map(fn($x) => $x / $s, $v);
}

function vecLit(array $v): string
{
    return '[' . implode(',', array_map('strval', $v)) . ']';
}


function applySchema(?PDO $pdo, int $dim, bool $dryRun): void
{
    // order matters on a pre-metadata table (owner request 2026-12-16):
    // licenses table -> guarded notes->notes_description rename -> ADD
    // COLUMN IF NOT EXISTS -> fresh-shape CREATE (no-op on existing tables)
    // -> extension checks -> indexes (HNSW only when pgvector >= 0.5)
    $freshTable = "CREATE TABLE IF NOT EXISTS datasets (id text PRIMARY KEY, portal text, package text, title text,"
        . " notes_description text, group_name text, mimetype text, url text,"
        . " license_id integer REFERENCES licenses(id), crawled_at timestamptz,"
        . " \"date\" timestamptz, \"latest\" timestamptz, location text, geo jsonb,"
        . " name text, rid text, dataset_id text,"
        . " embedding vector($dim))";
    $mig = [];
    if (!$dryRun) {
        $mig[] = "ALTER TABLE datasets ADD COLUMN IF NOT EXISTS license_id integer REFERENCES licenses(id)";
        $mig[] = "ALTER TABLE datasets ADD COLUMN IF NOT EXISTS crawled_at timestamptz";
        $mig[] = 'ALTER TABLE datasets ADD COLUMN IF NOT EXISTS "date" timestamptz';
        $mig[] = 'ALTER TABLE datasets ADD COLUMN IF NOT EXISTS "latest" timestamptz';
        $mig[] = "ALTER TABLE datasets ADD COLUMN IF NOT EXISTS location text";
        $mig[] = "ALTER TABLE datasets ADD COLUMN IF NOT EXISTS geo jsonb";
        $mig[] = "ALTER TABLE datasets ADD COLUMN IF NOT EXISTS name text";
        $mig[] = "ALTER TABLE datasets ADD COLUMN IF NOT EXISTS rid text";
        $mig[] = "ALTER TABLE datasets ADD COLUMN IF NOT EXISTS dataset_id text";
        $mig[] = "ALTER TABLE datasets ADD COLUMN IF NOT EXISTS dup_group_id integer REFERENCES dup_groups(id)";
    }
    $idx = [
        "CREATE INDEX IF NOT EXISTS datasets_title_trgm ON datasets USING gin (title gin_trgm_ops)",
        "CREATE INDEX IF NOT EXISTS datasets_notes_trgm ON datasets USING gin (notes_description gin_trgm_ops)",
        // facet-count b-trees (faceted-dataset-search change D6): the
        // GROUP BY facet queries scan the filtered partition via these
        // instead of sequencing every dimension
        "CREATE INDEX IF NOT EXISTS datasets_location_btree ON datasets (location)",
        "CREATE INDEX IF NOT EXISTS datasets_group_btree ON datasets (group_name)",
    ];
    if ($dryRun) {
        out("DDL: CREATE TABLE IF NOT EXISTS licenses (id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY, uri text NOT NULL UNIQUE, label text)");
        out("DDL: -- guarded: ALTER TABLE datasets RENAME COLUMN notes TO notes_description (only when column notes exists)");
        out("DDL: " . rtrim($freshTable, ';'));
        foreach ($mig as $st) out("DDL: " . rtrim($st, ';'));
        foreach ($idx as $st) out("DDL: " . rtrim($st, ';'));
        out("DDL: -- extension checks: vector + pg_trgm required; HNSW index on embedding only when pgvector >= 0.5 (else notice + no index)");
        out("DDL: CREATE TABLE IF NOT EXISTS dup_groups + ALTER TABLE datasets ADD COLUMN IF NOT EXISTS dup_group_id integer REFERENCES dup_groups(id)");
        return;
    }
    $pdo->exec('CREATE TABLE IF NOT EXISTS dup_groups (id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY, k text NOT NULL UNIQUE)');
    $pdo->exec("CREATE TABLE IF NOT EXISTS licenses (id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY, uri text NOT NULL UNIQUE, label text)");
    // guarded rename (idempotent — the fresh CREATE above already has
    // notes_description, so the rename only fires for pre-metadata tables;
    // renaming the column updates the GIN index expression, the index NAME
    // datasets_notes_trgm stays)
    $hasNotes = $pdo->query("SELECT 1 FROM information_schema.columns WHERE table_name = 'datasets' AND column_name = 'notes'")->fetchColumn();
    if ($hasNotes) {
        out("migrating: datasets.notes -> notes_description (+ provenance columns)");
        $pdo->exec("ALTER TABLE datasets RENAME COLUMN notes TO notes_description");
    }
    $ext = $pdo->query("SELECT extname, extversion FROM pg_extension WHERE extname IN ('vector','pg_trgm')")->fetchAll(PDO::FETCH_ASSOC);
    $have = array_column($ext, 'extversion', 'extname');
    foreach (['vector', 'pg_trgm'] as $e) {
        if (!isset($have[$e])) fail("extension '$e' not present in this database — ask the operator to CREATE EXTENSION $e");
    }
    $pdo->exec($freshTable); // no-op on existing tables
    foreach ($mig as $st) $pdo->exec($st);
    foreach ($idx as $st) $pdo->exec($st);
    if (version_compare($have['vector'], '0.5.0', '>=')) {
        $pdo->exec("CREATE INDEX IF NOT EXISTS datasets_embedding_hnsw ON datasets USING hnsw (embedding vector_cosine_ops) WITH (m=16, ef_construction=64)");
    } else {
        out("notice: pgvector {$have['vector']} < 0.5 -> skipping HNSW index (sequential scan, fine at small scale)");
    }
}

function upsertBatch(PDO $pdo, array $rows): void
{
    $sql = 'INSERT INTO datasets (id, portal, package, title, notes_description, group_name, mimetype, url,'
        . ' license_id, crawled_at, "date", "latest", location, geo, name, rid, dataset_id, embedding) VALUES '
        . implode(', ', array_map(fn($i) => '(' . implode(',', array_fill(0, 18, '?')) . ')', range(0, count($rows) - 1)))
        . ' ON CONFLICT (id) DO UPDATE SET portal=EXCLUDED.portal, package=EXCLUDED.package, title=EXCLUDED.title,'
        . ' notes_description=EXCLUDED.notes_description, group_name=EXCLUDED.group_name, mimetype=EXCLUDED.mimetype,'
        . ' url=EXCLUDED.url, license_id=EXCLUDED.license_id, crawled_at=EXCLUDED.crawled_at,'
        . ' "date"=EXCLUDED."date", "latest"=EXCLUDED."latest", location=EXCLUDED.location,'
        . ' geo=EXCLUDED.geo, name=EXCLUDED.name, rid=EXCLUDED.rid, dataset_id=EXCLUDED.dataset_id,'
        . ' embedding=EXCLUDED.embedding';
    $st = $pdo->prepare($sql);
    $vals = [];
    foreach ($rows as $r) {
        ['id' => $id, 'm' => $m, 'vec' => $v] = $r;
        // rows carry the normalized keys: 'mimetype' = format string,
        // 'url' = the real resource link, text = notes_description
        // (owner review 2026-12-15/16); '' -> NULL for nullable columns
        $licId = ($m['license'] ?? '') !== '' ? licenseUpsert($pdo, $m['license']) : null;
        $vec = is_array($v) ? vecLit($v) : (string) ($r['vec'] ?? $v); // string = copied embedding literal (sync re-key)
        array_push($vals, $id, $m['portal'], $m['package'], $m['title'], $m['notes_description'],
            $m['group'], $m['mimetype'] ?? '', $m['url'] ?? '', $licId,
            $m['crawled_at'] ?? null, $m['date'] ?? null, $m['latest'] ?? null,
            ($m['location'] ?? '') !== '' ? $m['location'] : null,
            $m['geo'] ?? null,
            ($m['name'] ?? '') !== '' ? $m['name'] : null,
            ($m['rid'] ?? '') !== '' ? $m['rid'] : null,
            ($m['dataset_id'] ?? '') !== '' ? $m['dataset_id'] : null,
            $vec);
    }
    $st->execute($vals);
}

// ============================== from-bin ==============================

function csvGroupCounts(string $path, int $limit): array
{
    $h = @fopen($path, 'r');
    if ($h === false) fail("csv not readable: $path");
    $head = fgetcsv($h);
    if ($head === false) { fclose($h); fail("csv empty: $path"); }
    $grp = [];
    try {
        for ($n = 0; ($row = fgetcsv($h)) !== false; $n++) {
            if ($limit > 0 && $n >= $limit) break;
            $m = [];
            foreach ($head as $i => $col) $m[trim($col)] = $row[$i] ?? '';
            $g = trim((string) ($m['package'] ?? '')) . "\x1f" . trim((string) ($m['name'] ?? '')) . "\x1f" . (normalizeRow($m))['url'];
            $grp[$g] = ($grp[$g] ?? 0) + 1;
        }
    } finally {
        fclose($h);
    }
    return array_filter($grp, fn($c) => $c > 1);
}

// stable document id for plain imports (identity design D1); rid wins when
// a harvest provides the resource uuid
function plainDocId(array $m, array $tieCounts): string
{
    if (($m['rid'] ?? '') !== '') return $m['portal'] . ':' . $m['rid'];
    $g = ($m['package'] ?? '') . "\x1f" . ($m['name'] ?? '') . "\x1f" . ($m['url'] ?? '');
    return $m['portal'] . ':' . $m['package'] . ':' . syncKey12($m['name'] ?? '', $m['url'] ?? '')
        . (isset($tieCounts[$g]) ? '-' . tieBundleHash($m) : '');
}

// --sync: incremental classification (design D2/D3; owner decisions
// 2026-12-16). Streams the stored portal rows in keyset windows and keeps
// only compact classification state (fingerprint hashes + legacy match
// keys; memory fix 2026-12-25), classifies the harvest rows, re-keys legacy
// positional ids by copying stored embeddings, refreshes metadata of
// unchanged rows without embedding calls, re-embeds changed/new rows and
// reports (with opt-in prune) rows gone from the hunt.
function syncCorpus(PDO $pdo, array $rows, array $ecfg, string $portal, int $batch, int $embChunk, int $textMax, bool $prune, bool $dry): void
{    // stored corpus of this portal — STREAMED + COMPACT (memory fix
    // 2026-12-25: bw's ~10k stored rows with full notes texts OOM'd the
    // 128M CLI default at the old fetchAll; full stored rows are never
    // held now). Keyset windows over the pkey fetch only the
    // classification inputs and reduce each window to fingerprint hashes
    // + legacy match keys; $withName stays a GLOBAL flag, so both name
    // variants of each fingerprint are precomputed per stored row.
    // Semantics unchanged (same fingerprint inputs, same match keys).
    $newFpNn = [];  // stable id -> fingerprint WITHOUT name
    $newFpWn = [];  // stable id -> fingerprint WITH name (fidelity: the
                    // with-name variant appends '' names too)
    $legFp = [];    // legacy positional id -> fingerprint without name
    $legPkg = [];   // legacy id -> package|url match key
    $legTitle = []; // legacy id -> title (tie-break)
    $sawNamed = false;
    $legacyPat = '/^' . preg_quote($portal, '/') . ':[^:]+:[0-9]{1,7}$/';
    try {
        $pdo->exec("SET TIME ZONE 'UTC'");
        $q = $pdo->prepare('SELECT d.id, d.package, d.title, d.notes_description, d.group_name, d.mimetype, d.url,'
            . " COALESCE(l.uri, '') AS license, d.name,"
            . ' d."date"::text AS "date", d."latest"::text AS "latest"'
            . ' FROM datasets d LEFT JOIN licenses l ON l.id = d.license_id'
            . " WHERE d.portal = :portal AND d.id > :last ORDER BY d.id LIMIT CAST(:n AS integer)");
        $last = '';
        while (true) {
            $q->execute([':portal' => $portal, ':last' => $last, ':n' => Shared::S_CRAWL_STREAM_BATCH]);
            $win = $q->fetchAll(PDO::FETCH_ASSOC);
            if ($win === []) break;
            foreach ($win as $s) {
                $last = (string) $s['id'];
                if (preg_match($legacyPat, $last) === 1) {
                    $legFp[$last] = fingerprint($s, false);
                    $legPkg[$last] = (string) $s['package'] . "\x1f" . (string) $s['url'];
                    $legTitle[$last] = (string) $s['title'];
                } else {
                    $newFpNn[$last] = fingerprint($s, false);
                    $newFpWn[$last] = fingerprint($s, true);
                    if ((string) ($s['name'] ?? '') !== '') $sawNamed = true;
                }
            }
            unset($win);
        }
    } catch (PDOException $e) {
        $newFpNn = []; $newFpWn = []; $legFp = []; $legPkg = []; $legTitle = []; $sawNamed = false;
    }
    $withName = $sawNamed;
    $byPkgUrl = [];
    foreach ($legPkg as $lid => $key) $byPkgUrl[$key][] = $lid;

    // classification
    $refreshRows = [];   // [storedRow + harvest-normalized metadata]
    $embedList = [];     // ['m' => harvest row, 'oldId' => legacy id or null]
    $rekeyRows = [];     // ['m' => harvest row, 'oldId' => legacy id] (embedding copied)
    $matchedLegacy = [];
    $matchedNew = [];
    $plan = ['unchanged' => [], 'changed' => [], 'new' => []];
    foreach ($rows as $r) {
        $sid = isset($newFpNn[$r['docid']]) ? $r['docid'] : null;
        if ($sid !== null) {
            $matchedNew[$r['docid']] = true;
            $storedFp = $withName ? $newFpWn[$sid] : $newFpNn[$sid];
            if ($storedFp === fingerprint($r, $withName)) {
                $refreshRows[] = ['s' => $sid, 'r' => $r];
                $plan['unchanged'][] = $r['docid'];
            } else {
                $embedList[] = ['m' => $r, 'oldId' => null];
                $plan['changed'][] = $r['docid'];
            }
            continue;
        }
        $cand = null;
        foreach ($byPkgUrl[$r['package'] . "\x1f" . $r['url']] ?? [] as $lid) {
            if (isset($matchedLegacy[$lid])) continue;
            $cand = $lid;
            if (trim($legTitle[$lid]) === $r['title']) break;
        }
        if ($cand !== null) {
            $matchedLegacy[$cand] = true;
            if ($legFp[$cand] === fingerprint($r, false)) {
                $rekeyRows[] = ['m' => $r, 'oldId' => $cand];
                $plan['unchanged'][] = $r['docid'];
            } else {
                $embedList[] = ['m' => $r, 'oldId' => $cand];
                $plan['changed'][] = $r['docid'];
            }
            continue;
        }
        $embedList[] = ['m' => $r, 'oldId' => null];
        $plan['new'][] = $r['docid'];
    }
    $gone = [];
    foreach (array_keys($legFp) as $lid) if (!isset($matchedLegacy[$lid])) $gone[] = $lid;
    foreach (array_keys($newFpNn) as $nid) if (!isset($matchedNew[$nid])) $gone[] = $nid;

    // ---- report (+ dry-run exit)
    $list = function (array $ids) use ($rows): array {
        $byId = [];
        foreach ($rows as $r) $byId[$r['docid']] = $r['package'];
        return array_map(fn($i) => $i . ' (' . ($byId[$i] ?? '?') . ')', $ids);
    };
    out(sprintf("sync report (%s): unchanged=%d changed=%d new=%d gone=%d",
        $dry ? 'dry-run' : 'applied', count($plan['unchanged']), count($plan['changed']), count($plan['new']), count($gone)));
    foreach (['changed' => $plan['changed'], 'new' => $plan['new']] as $k => $ids) {
        if ($ids !== []) out("  $k: " . implode(', ', array_slice($list($ids), 0, 20)) . (count($ids) > 20 ? ' ...' : ''));
    }
    if ($gone !== []) out("  gone: " . implode(', ', array_slice($gone, 0, 20)) . (count($gone) > 20 ? ' ...' : ''));
    if ($dry) { applySchema(null, 1024, true); out('dry-run: no writes, no embedding calls'); return; }
    if ($plan['changed'] === [] && $plan['new'] === [] && $rekeyRows === [] && $refreshRows === [] && ($gone === [] || !$prune)) {
        out('sync: nothing to apply'); return;
    }

    // ---- schema (dim from a stored embedding; fresh-table DDL is a no-op here)
    $dimTxt = null;
    try { $dimTxt = $pdo->query('SELECT embedding::text FROM datasets WHERE embedding IS NOT NULL LIMIT 1')->fetchColumn(); } catch (Throwable $e) {}
    applySchema($pdo, $dimTxt ? substr_count((string) $dimTxt, ',') + 1 : 1024, false);

    // ---- 1. metadata-only refresh of unchanged new-scheme rows (NO embed)
    if ($refreshRows !== []) {
        $u = $pdo->prepare('UPDATE datasets SET crawled_at = COALESCE(:c, crawled_at),'
            . ' name = (CASE WHEN :n <> \'\' THEN :n ELSE name END),'
            . ' rid = (CASE WHEN :r <> \'\' THEN :r ELSE rid END),'
            . ' dataset_id = (CASE WHEN :ds <> \'\' THEN :ds ELSE dataset_id END),'
            . ' "date" = COALESCE(:d, "date"), "latest" = COALESCE(:l, "latest") WHERE id = :id');
        $start = microtime(true);
        $n = 0;
        $pdo->beginTransaction();
        foreach ($refreshRows as $i => $p) {
            $m = $p['r'];
            $u->execute([':c' => $m['crawled_at'], ':n' => $m['name'] ?? '', ':r' => $m['rid'] ?? '',
                ':ds' => $m['dataset_id'] ?? '', ':d' => $m['date'], ':l' => $m['latest'], ':id' => $m['docid']]);
            if (++$n % 128 === 0) { $pdo->commit(); $pdo->beginTransaction(); }
        }
        $pdo->commit();
        out(sprintf('  refreshed %d unchanged rows (%.1fs)', count($refreshRows), microtime(true) - $start));
    }

    // ---- 2. embed changed/new rows (+ legacy swap where matched)
    if ($embedList !== []) {
        $start = microtime(true);
        $n = 0;
        foreach (array_chunk($embedList, $embChunk) as $chunk) {
            $vecs = embedChunk($ecfg, array_map(fn($e) => mb_substr($e['m']['title'] . "\n" . $e['m']['notes_description'] . "\n" . $e['m']['group'], 0, $textMax), $chunk));
            $rowsInBatch = [];
            $oldIds = [];
            foreach ($chunk as $j => $e) {
                $v = normalize((array) ($vecs[$j] ?? fail('embedding response shorter than input')));
                if ($e['oldId'] !== null) $oldIds[] = $e['oldId'];
                $rowsInBatch[] = ['id' => $e['m']['docid'], 'm' => $e['m'], 'vec' => $v];
            }
            $pdo->beginTransaction();
            try {
                upsertBatch($pdo, $rowsInBatch);
                foreach ($oldIds as $oid) { $d = $pdo->prepare('DELETE FROM datasets WHERE id = :id'); $d->execute([':id' => $oid]); }
                $pdo->commit();
            } catch (Throwable $ex) {
                $pdo->rollBack();
                fail('sync upsert failed: ' . $ex->getMessage(), 2);
            }
            $n += count($chunk);
            if ($n % 512 === 0 || $n === count($embedList)) out(sprintf('  embedded+upserted %d/%d changed/new docs (%.0fs)', $n, count($embedList), microtime(true) - $start));
        }
    }

    // ---- 3. re-key unchanged legacy rows (embedding COPIED, no embed call)
    if ($rekeyRows !== []) {
        $start = microtime(true);
        $n = 0;
        foreach (array_chunk($rekeyRows, $batch) as $chunk) {
            $emb = [];
            $q = $pdo->prepare('SELECT embedding::text FROM datasets WHERE id = :id');
            foreach ($chunk as $p) {
                $q->execute([':id' => $p['oldId']]);
                $emb[$p['oldId']] = (string) ($q->fetchColumn() ?: '');
            }
            $pdo->beginTransaction();
            try {
                $rowsInBatch = [];
                $oldIds = [];
                foreach ($chunk as $p) {
                    if ($emb[$p['oldId']] === '') fail("legacy row vanished: {$p['oldId']}");
                    $rowsInBatch[] = ['id' => $p['m']['docid'], 'm' => $p['m'], 'vec' => $emb[$p['oldId']]];
                    $oldIds[] = $p['oldId'];
                }
                upsertBatch($pdo, $rowsInBatch);
                foreach ($oldIds as $oid) { $d = $pdo->prepare('DELETE FROM datasets WHERE id = :id'); $d->execute([':id' => $oid]); }
                $pdo->commit();
            } catch (Throwable $ex) {
                $pdo->rollBack();
                fail('sync re-key failed: ' . $ex->getMessage(), 2);
            }
            $n += count($chunk);
        }
        out(sprintf('  re-keyed %d legacy rows with copied embeddings (%.1fs)', count($rekeyRows), microtime(true) - $start));
    }

    // ---- 4. gone rows: prune only on --prune
    if ($gone !== []) {
        if (!$prune) { out(sprintf('  %d rows gone from the harvest (kept; rerun with --prune to delete)', count($gone))); return; }
        $pdo->beginTransaction();
        foreach ($gone as $gid) { $d = $pdo->prepare('DELETE FROM datasets WHERE id = :id'); $d->execute([':id' => $gid]); }
        $pdo->commit();
        out(sprintf('  pruned %d gone rows', count($gone)));
    }
    // ---- 5. duplicate-group membership (design D4): idempotent regroup
    $ng = regroupDuplicates($pdo);
    out(sprintf('duplicate groups: %d members mapped', $ng));
}

function prepareSyncRows(array $rows, string $portal, ?string $crawledLit, string $cliLocation): array
{
    // stamp portal/crawl/location and assign stable document ids (design D1)
    $tieCounts = tieGroupCounts($rows);
    foreach ($rows as &$r) {
        $r['portal'] = $portal;
        $r['crawled_at'] = $crawledLit;
        if (($r['location'] ?? '') === '' && $cliLocation !== '') $r['location'] = $cliLocation;
        $r['docid'] = plainDocId($r, $tieCounts);
    }
    unset($r);
    return $rows;
}


// karlsruhe geofix (owner amendment 2026-12-16): WFS GetFeature endpoints
// (mobil.trk.de geoserver et al.) usually deliver GeoJSON FeatureCollections
// when called with outputFormat=json instead of the harvested
// outputFormat=csv. Probe a ONE-FEATURE request of the JSON VARIANT and
// classify the body per owner rule: FeatureCollection -> mimetype
// 'geojson', any other valid JSON -> 'json'. Returns [mimetype, jsonUrl] —
// the STORED URL IS REWRITTEN to the json variant (the link must deliver
// the stored format; identity follows the new url). Non-candidates (no
// WFS/outputFormat markers) return null, failed probes '' + original url.
function wfsJsonMimeProbe(string $url): ?array
{
    if (stripos($url, 'service=wfs') === false) return null;
    parse_str((string) (parse_url($url, PHP_URL_QUERY) ?? ''), $q);
    if (!isset($q['outputFormat'])) return null; // only export variants probe; map/wfs endpoints stay unprobed
    $q['outputFormat'] = 'json';
    $base = preg_replace('/\?.*$/', '', $url);
    $clean = $base . '?' . http_build_query($q);           // full export link (stored)
    $q['maxFeatures'] = 1;
    $target = $base . '?' . http_build_query($q);          // one-feature probe request
    $ch = curl_init($target);
    if ($ch === false) return null;
    curl_setopt_array($ch, [
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_CONNECTTIMEOUT => 10,
        CURLOPT_TIMEOUT => 25,
        CURLOPT_USERAGENT => Shared::S_CRAWL_CRAWLER_USER_AGENT,
    ]);
    $res = curl_exec($ch);
    $code = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);
    if ($res === false || $code !== 200) return null;
    $t = ltrim((string) $res);
    if ($t === '' || $t[0] !== '{') return null;
    $j = json_decode($t, true);
    if (!is_array($j)) return null;
    return [(($j['type'] ?? '') === 'FeatureCollection') ? 'geojson' : 'json', $clean];
}

// duplicate-group membership (owner decision 2026-12-16: link duplicates,
// never skip): group key = sha1(name|url) over rows carrying BOTH a
// resource name and a url; only identities with >1 member become groups
// (singletons stay NULL). Recomputed from scratch — idempotent and exact
// after crawls, syncs and imports alike.
function regroupDuplicates(PDO $pdo): int
{
    $pdo->beginTransaction();
    try {
        $pdo->exec('UPDATE datasets SET dup_group_id = NULL');
        $pdo->exec('DELETE FROM dup_groups');
        $pairs = $pdo->query("SELECT name, url, count(*) AS c FROM datasets"
            . " WHERE name IS NOT NULL AND name <> '' AND url IS NOT NULL AND url <> ''"
            . " GROUP BY name, url HAVING count(*) > 1")->fetchAll(PDO::FETCH_ASSOC);
        $ins = $pdo->prepare('INSERT INTO dup_groups (k) VALUES (:k)');
        $upd = $pdo->prepare('UPDATE datasets SET dup_group_id = :gid WHERE name = :n AND url = :u');
        foreach ($pairs as $p) {
            $ins->execute([':k' => sha1($p['name'] . '|' . $p['url'])]);
            $upd->execute([':gid' => (int) $pdo->lastInsertId('dup_groups_id_seq'), ':n' => $p['name'], ':u' => $p['url']]);
        }
        $pdo->commit();
    } catch (Throwable $e) {
        $pdo->rollBack();
        fail('duplicate regroup failed: ' . $e->getMessage(), 2);
    }
    return count($pairs);
}

// collective-portal location mapping (design D3): title-led (Stadt/Landkreis/
// Gemeine X -> lowercased remainder), slug-prefix fallback; cross-city
// buckets (uebergreifend) stay empty — readi orgs verified 2026-12-16
function locationFromOrg(array $ds): string
{
    $org = is_array($ds['organization'] ?? null) ? $ds['organization'] : [];
    $title = trim((string) ($org['title'] ?? ''));
    $slug = trim((string) ($org['name'] ?? ''));
    if ($title === '' && $slug === '') return '';
    $tl = mb_strtolower($title);
    if (str_contains($tl, 'ergreifend') || str_contains(mb_strtolower($slug), 'ergreifend')) return '';
    foreach (['stadt ', 'landkreis ', 'gemeinde ', 'region ', 'kreis ', 'land '] as $p) {
        if (str_starts_with($tl, $p)) return trim(preg_replace('/\s+/', '-', trim(mb_substr($tl, strlen($p)))));
    }
    foreach (['stadt-', 'landkreis-', 'gemeinde-', 'region-', 'kreis-'] as $p) {
        if (str_starts_with($slug, $p)) return trim(substr($slug, strlen($p)));
    }
    return '';
}
