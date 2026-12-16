<?php
declare(strict_types=1);

// pgImport.php (search pg-migration): ops CLI that fills the Postgres
// search index (agent_docs) used by public/php/agentSearch.php. PHP-only
// on purpose (default php/postgres/pdo on tux3 + remote, no pip/psycopg,
// no containers). Two sources, one target:
//   --from-bin <dir>   flat store (vectors.bin + meta.jsonl + dim.json,
//                      written by tools/agentIndex.py) -> upserts without
//                      any embedding endpoint call (vectors kept as-is)
//   --csv <harvest>    resource descriptions (items1-*.csv shape) ->
//   --json <harvest>   (same rows as a JSON array of dicts) -> re-embeds
//                      title+notes_description+group exactly like
//                      tools/agentIndex.py ([tier] emburl/embmdl/embkey,
//                      BGE-M3 family; Ollama /api/embed and hosted
//                      /v1/embeddings accepted)
// Corpus columns (owner decisions 2026-12-15/16):
//   notes_description = harvest notes + description combined (join on
//     newline when both carry different content; identical texts once)
//   license_id -> normalized licenses table (id, uri UNIQUE, label);
//     empty license -> NULL reference
//   crawled_at = portal-crawl wall time (Europe/Berlin, --crawled per
//     batch); date/latest = harvest epoch-ms (JSON) / UTC datetime (CSV)
//   location text + geo jsonb = provenance, batch default via --location,
//     per-row keys override; geofixed harvests fill geo later
// Column shapes (auto-detected per row):
//   tp-style (items1-normal-*.csv|json): 'url' holds the real link, 'file'
//     a local mirror path -> table url = url, mimetype = file extension
//   older ka-tp harvests: 'url' holds a mimetype/format string, 'file' the
//     link -> table mimetype = url, url = file
// Connection: [DB] dbname/dbuser/dbpass (+ optional dbhost/dbport,
// default 127.0.0.1:5432) from the deployment config.ini, resolved
// basedir-first like public/php/accessLib.php (basedir.txt -> basedir
// config.ini, dev copy public/php/config.ini as local fallback); CLI
// overrides --dbhost/--dbport/--dbname/--dbuser/--dbpass. Schema
// (licenses + agent_docs incl. provenance columns + HNSW + trigram GIN
// indexes) is created/migrated idempotently (guarded notes ->
// notes_description rename); HNSW is skipped with a notice when
// pgvector < 0.5 (remote PG15 back-compat). PostgreSQL 15 compatible;
// verified on the local PG18.6 instance.
//
// Usage examples:
//   php tools/pgImport.php --from-bin /var/lib/datencafe/agent
//   php tools/pgImport.php --csv harvest.csv --portal ka-tp --tier local
//   php tools/pgImport.php --json items1-bw.json --portal bw --crawled "2026-10-29 17:34"
//   php tools/pgImport.php --delete-portal govdata

if (PHP_SAPI !== 'cli') {
    fwrite(STDERR, "cli only\n");
    exit(1);
}
ini_set('precision', '17'); // lossless-enough float text for vector literals

$SELF = basename(__FILE__);
$REPO = dirname(__DIR__);

function out(string $m): void { echo $m . "\n"; }
function fail(string $m, int $code = 1): never { fwrite(STDERR, "error: $m\n"); exit($code); }

function usage(): string
{
    global $SELF;
    return <<<TXT
usage: php tools/$SELF --from-bin <store_dir> | --csv | --json <harvest> [options]

  --from-bin <dir>      import vectors.bin + meta.jsonl + dim.json as-is
  --csv <file>          rebuild from harvest CSV (items1-*.csv shape), re-embed
  --json <file>         same rows as a JSON array of dicts (items1-*.json), re-embed
  --portal <id>         portal id stamped into metadata (--csv/--json, required)
  --tier <local|remote> which config section provides the embedding endpoint
                        (--csv/--json, default local)
  --agent-config <path> config.ini to read ([DB] + emburl/...; default:
                        basedir from public/php/basedir.txt, fallback
                        public/php/config.ini)
  --crawled <ts>        portal-crawl datetime of this batch, Europe/Berlin
                        wall time Y-m-d H:i[:s] (--csv/--json; absent = NULL)
  --location <str>      batch location default (--csv/--json; row 'location'
                        key wins; absent = NULL)
  --delete-portal <id>  remove one portal's docs (no embeddings, no schema
                        steps; other portals untouched); --dry-run counts only
  --sync                incremental import (--csv/--json): classify rows as
                        unchanged (metadata refresh, NO re-embed) / changed
                        (in-place re-embed) / new (embed) / gone (report);
                        re-keys legacy positional-id rows without re-embedding
  --prune               implies --sync AND deletes rows gone from the fresh
                        harvest (other portals untouched)
  --text-max <n>        max chars per embedded text (--csv/--json, default 1500)
  --limit <n>           max rows, 0 = all (default 0)
  --batch <n>           upsert batch size (default 64)
  --embed-chunk <n>     embedding request size (default 16; use 64+ for
                        govdata-scale runs)
  --dbhost/--dbport/--dbname/--dbuser/--dbpass   override [DB] values
  --dry-run             print counts + schema DDL, write nothing
  --help                this text
TXT;
}

$opts = getopt('', ['help', 'dry-run', 'from-bin:', 'csv:', 'json:', 'portal:', 'tier:',
    'agent-config:', 'text-max:', 'limit:', 'batch:', 'embed-chunk:',
    'crawled:', 'location:', 'delete-portal:', 'sync', 'prune',
    'dbhost:', 'dbport:', 'dbname:', 'dbuser:', 'dbpass:']) ?: [];
if (isset($opts['help'])) { out(usage()); exit(0); }
$fromBin = (string) ($opts['from-bin'] ?? '');
$csv = (string) ($opts['csv'] ?? '');
$json = (string) ($opts['json'] ?? '');
$sources = count(array_filter([$fromBin, $csv, $json], fn($s) => $s !== ''));
$deletePortal = trim((string) ($opts['delete-portal'] ?? ''));
$doPrune = isset($opts['prune']);
$wantSync = isset($opts['sync']) || $doPrune; // --prune implies --sync
if ($deletePortal !== '' && $sources !== 0) {
    fail('--delete-portal cannot be combined with --from-bin/--csv/--json');
}
if ($deletePortal === '' && $sources !== 1) {
    fwrite(STDERR, usage() . "\n");
    fail('exactly one of --from-bin | --csv | --json (or --delete-portal) is required');
}
if ($deletePortal === '' && $fromBin === '' && ($opts['portal'] ?? '') === '') {
    fwrite(STDERR, usage() . "\n");
    fail('--csv/--json require --portal');
}
if ($wantSync && ($deletePortal !== '' || $fromBin !== '')) {
    fail('--sync/--prune apply to --csv/--json only');
}
$crawledLit = null;
if (isset($opts['crawled'])) {
    if ($deletePortal !== '' || $fromBin !== '') fail('--crawled applies to --csv/--json only');
    $crawledLit = parseCrawledAt((string) $opts['crawled']);
}
$cliLocation = trim((string) ($opts['location'] ?? ''));

// ---- config resolution: explicit path > basedir config.ini > dev copy
function resolveConfigIni(string $explicit, string $repo): string
{
    if ($explicit !== '') {
        if (!is_file($explicit)) fail("config not found: $explicit");
        return $explicit;
    }
    $bd = trim((string) @file_get_contents($repo . '/public/php/basedir.txt'), "\"' \t\n\r\0\x0B");
    if ($bd !== '' && is_file(rtrim($bd, '/') . '/config.ini')) {
        return rtrim($bd, '/') . '/config.ini';
    }
    if (is_file($repo . '/public/php/config.ini')) return $repo . '/public/php/config.ini';
    fail('no config.ini: pass --agent-config');
}
$ini = parse_ini_file(resolveConfigIni((string) ($opts['agent-config'] ?? ''), $REPO), true, INI_SCANNER_TYPED)
    ?: fail('config.ini unreadable');
$DB = is_array($ini['DB'] ?? null) ? $ini['DB'] : fail('config.ini has no [DB] section');
$cfg = [];
foreach (['dbhost' => '127.0.0.1', 'dbport' => '5432', 'dbname' => '', 'dbuser' => '', 'dbpass' => ''] as $k => $d) {
    $cfg[$k] = isset($opts[$k]) ? (string) $opts[$k] : (string) ($DB[$k] ?? $d);
}
foreach (['dbname', 'dbuser', 'dbpass'] as $k) {
    if ($cfg[$k] === '') fail("[DB] incomplete: missing $k");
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

// two harvest shapes exist (owner files, 2026-12-15); normalize to the
// table columns: 'url' = the real resource link, 'mimetype' = type string
function normalizeRow(array $m): array
{
    $url = trim((string) ($m['url'] ?? ''));
    $file = trim((string) ($m['file'] ?? ''));
    if (preg_match('#^https?://#i', $url)) {
        // tp-style: url = link, file = local mirror path -> derive mimetype
        return ['mimetype' => fileExtMime($file) ?: fileExtMime($url), 'url' => $url];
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

// ---- connect (unless --dry-run; delete dry-run counts rows and sync
// classifies against stored rows, so both still connect; only plain import
// dry-runs are truly offline)
$pdo = null;
if (!isset($opts['dry-run']) || $deletePortal !== '' || $wantSync) {
    if (!in_array('pgsql', PDO::getAvailableDrivers(), true)) fail('pdo_pgsql missing: enable the PHP extension', 2);
    $dsn = sprintf('pgsql:host=%s;port=%s;dbname=%s', $cfg['dbhost'], $cfg['dbport'], $cfg['dbname']);
    try {
        $pdo = new PDO($dsn, $cfg['dbuser'], $cfg['dbpass'], [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_TIMEOUT => 10,
        ]);
    } catch (PDOException $e) {
        fail("database connect failed (host={$cfg['dbhost']} port={$cfg['dbport']} dbname={$cfg['dbname']}), check [DB]", 2);
    }
}

// ============================== --delete-portal ==============================
// embedding-free ops mode (owner request 2026-12-16, govdata drop): removes
// one portal's rows; other portals untouched; no schema/extension steps —
// only [DB] + the agent_docs table are needed (design D5)
if ($deletePortal !== '') {
    if (isset($opts['dry-run'])) {
        $n = (int) $pdo->query('SELECT count(*) FROM agent_docs WHERE portal = ' . $pdo->quote($deletePortal))->fetchColumn();
        out("dry-run: would delete $n docs of portal '$deletePortal', write nothing");
        exit(0);
    }
    $pdo->beginTransaction();
    try {
        $st = $pdo->prepare('DELETE FROM agent_docs WHERE portal = :portal');
        $st->execute([':portal' => $deletePortal]);
        $n = $st->rowCount();
        $pdo->commit();
    } catch (Throwable $e) {
        $pdo->rollBack();
        fail("delete failed for portal '$deletePortal': " . $e->getMessage(), 2);
    }
    out("deleted: $n docs of portal '$deletePortal' (other portals untouched)");
    exit(0);
}

function applySchema(?PDO $pdo, int $dim, bool $dryRun): void
{
    // order matters on a pre-metadata table (owner request 2026-12-16):
    // licenses table -> guarded notes->notes_description rename -> ADD
    // COLUMN IF NOT EXISTS -> fresh-shape CREATE (no-op on existing tables)
    // -> extension checks -> indexes (HNSW only when pgvector >= 0.5)
    $freshTable = "CREATE TABLE IF NOT EXISTS agent_docs (id text PRIMARY KEY, portal text, package text, title text,"
        . " notes_description text, group_name text, mimetype text, url text,"
        . " license_id integer REFERENCES licenses(id), crawled_at timestamptz,"
        . " \"date\" timestamptz, \"latest\" timestamptz, location text, geo jsonb,"
        . " name text, rid text, dataset_id text,"
        . " embedding vector($dim))";
    $mig = [];
    if (!$dryRun) {
        $mig[] = "ALTER TABLE agent_docs ADD COLUMN IF NOT EXISTS license_id integer REFERENCES licenses(id)";
        $mig[] = "ALTER TABLE agent_docs ADD COLUMN IF NOT EXISTS crawled_at timestamptz";
        $mig[] = 'ALTER TABLE agent_docs ADD COLUMN IF NOT EXISTS "date" timestamptz';
        $mig[] = 'ALTER TABLE agent_docs ADD COLUMN IF NOT EXISTS "latest" timestamptz';
        $mig[] = "ALTER TABLE agent_docs ADD COLUMN IF NOT EXISTS location text";
        $mig[] = "ALTER TABLE agent_docs ADD COLUMN IF NOT EXISTS geo jsonb";
        $mig[] = "ALTER TABLE agent_docs ADD COLUMN IF NOT EXISTS name text";
        $mig[] = "ALTER TABLE agent_docs ADD COLUMN IF NOT EXISTS rid text";
        $mig[] = "ALTER TABLE agent_docs ADD COLUMN IF NOT EXISTS dataset_id text";
    }
    $idx = [
        "CREATE INDEX IF NOT EXISTS agent_docs_title_trgm ON agent_docs USING gin (title gin_trgm_ops)",
        "CREATE INDEX IF NOT EXISTS agent_docs_notes_trgm ON agent_docs USING gin (notes_description gin_trgm_ops)",
    ];
    if ($dryRun) {
        out("DDL: CREATE TABLE IF NOT EXISTS licenses (id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY, uri text NOT NULL UNIQUE, label text)");
        out("DDL: -- guarded: ALTER TABLE agent_docs RENAME COLUMN notes TO notes_description (only when column notes exists)");
        out("DDL: " . rtrim($freshTable, ';'));
        foreach ($mig as $st) out("DDL: " . rtrim($st, ';'));
        foreach ($idx as $st) out("DDL: " . rtrim($st, ';'));
        out("DDL: -- extension checks: vector + pg_trgm required; HNSW index on embedding only when pgvector >= 0.5 (else notice + no index)");
        return;
    }
    $pdo->exec("CREATE TABLE IF NOT EXISTS licenses (id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY, uri text NOT NULL UNIQUE, label text)");
    // guarded rename (idempotent — the fresh CREATE above already has
    // notes_description, so the rename only fires for pre-metadata tables;
    // renaming the column updates the GIN index expression, the index NAME
    // agent_docs_notes_trgm stays)
    $hasNotes = $pdo->query("SELECT 1 FROM information_schema.columns WHERE table_name = 'agent_docs' AND column_name = 'notes'")->fetchColumn();
    if ($hasNotes) {
        out("migrating: agent_docs.notes -> notes_description (+ provenance columns)");
        $pdo->exec("ALTER TABLE agent_docs RENAME COLUMN notes TO notes_description");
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
        $pdo->exec("CREATE INDEX IF NOT EXISTS agent_docs_embedding_hnsw ON agent_docs USING hnsw (embedding vector_cosine_ops) WITH (m=16, ef_construction=64)");
    } else {
        out("notice: pgvector {$have['vector']} < 0.5 -> skipping HNSW index (sequential scan, fine at small scale)");
    }
}

function upsertBatch(PDO $pdo, array $rows): void
{
    $sql = 'INSERT INTO agent_docs (id, portal, package, title, notes_description, group_name, mimetype, url,'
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
if ($fromBin !== '') {
    $store = rtrim($fromBin, '/');
    foreach (['vectors.bin', 'meta.jsonl', 'dim.json'] as $f) {
        if (!is_file("$store/$f")) fail("store incomplete: $store/$f");
    }
    $dj = json_decode((string) file_get_contents("$store/dim.json"), true);
    $dim = (int) ($dj['dim'] ?? 0);
    if ($dim <= 0) fail('dim.json has no dim');
    $size = (int) filesize("$store/vectors.bin");
    $nrows = intdiv($size, 4 * $dim);
    $meta = array_values(array_filter(array_map('trim', file("$store/meta.jsonl", FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES)), 'strlen'));
    out("store: $nrows vectors x dim $dim, meta lines " . count($meta) . ($nrows !== count($meta) ? '  warning: count mismatch' : ''));
    if (isset($opts['dry-run'])) {
        applySchema(null, $dim, true);
        out("dry-run: would upsert $nrows docs, batch " . (int) ($opts['batch'] ?? 64));
        exit(0);
    }
    applySchema($pdo, $dim, false);
    $batch = max(1, (int) ($opts['batch'] ?? 64));
    $fh = fopen("$store/vectors.bin", 'rb');
    if ($fh === false) fail("vectors.bin not readable: $store/vectors.bin");
    $bytes = $batch * $dim * 4;
    $line = 0;
    $start = microtime(true);
    while (($chunk = fread($fh, $bytes)) !== false && $chunk !== '') {
        $len = strlen($chunk);
        if ($len % 4 !== 0) { $chunk .= fread($fh, 4 - ($len % 4)); }
        $floats = unpack('f*', $chunk);
        $rowsInChunk = intdiv(strlen($chunk), 4 * $dim);
        $rows = [];
        for ($r = 0; $r < $rowsInChunk; $r++, $line++) {
            $m = json_decode($meta[$line] ?? '{}', true) ?: [];
            $m = array_merge(['portal' => '', 'package' => '', 'title' => '', 'notes' => '', 'group' => ''], $m);
            $m = flatRow($m);
            // unpack('f*') yields a 1-based array: row r starts at 0-based
            // offset r*dim (i.e. key r*dim+1)
            $v = array_slice($floats, $r * $dim, $dim);
            $rows[] = ['id' => docId($m, $line), 'm' => $m, 'vec' => $v];
        }
        $pdo->beginTransaction();
        try {
            upsertBatch($pdo, $rows);
            $pdo->commit();
        } catch (Throwable $e) {
            $pdo->rollBack();
            fail('upsert failed at row ' . $line . ': ' . $e->getMessage(), 2);
        }
        if ($line % 512 === 0) out(sprintf('  upserted %d docs (%.1fs)', $line, microtime(true) - $start));
    }
    fclose($fh);
    out(sprintf('done: %d docs from %s', $line, $store));
}

// light second CSV pass for tie detection on the streaming path (reads
// package/name/url only; url through the same normalization)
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
// 2026-12-16). Loads the stored portal rows once, classifies the streamed
// harvest rows, re-keys legacy positional ids by copying stored embeddings,
// refreshes metadata of unchanged rows without embedding calls, re-embeds
// changed/new rows and reports (with opt-in prune) rows gone from the hunt.
function runSync(PDO $pdo, array $ecfg, string $portal, string $json, string $csv, int $limit, int $batch,
                 int $embChunk, int $textMax, ?string $crawledLit, string $cliLocation, bool $prune, bool $dry): void
{
    $src = $json !== '' ? $json : $csv;
    $rows = $json !== '' ? jsonRows($json, $limit) : iterator_to_array(csvRows($csv, $limit));
    $tieCounts = tieGroupCounts($rows);
    foreach ($rows as &$r) {
        $g = ($r['package'] ?? '') . "\x1f" . ($r['name'] ?? '') . "\x1f" . ($r['url'] ?? '');
        $r['portal'] = $portal;
        $r['crawled_at'] = $crawledLit;
        if (($r['location'] ?? '') === '' && $cliLocation !== '') $r['location'] = $cliLocation;
        $r['docid'] = ($r['rid'] ?? '') !== ''
            ? $portal . ':' . $r['rid']
            : $portal . ':' . $r['package'] . ':' . syncKey12($r['name'] ?? '', $r['url'] ?? '')
              . (isset($tieCounts[$g]) ? '-' . tieBundleHash($r) : '');
    }
    unset($r);

    // stored corpus of this portal (UTC text for timestamp comparison)
    $stored = [];
    try {
        $pdo->exec("SET TIME ZONE 'UTC'");
        $q = $pdo->prepare('SELECT d.id, d.package, d.title, d.notes_description, d.group_name, d.mimetype, d.url,'
            . " COALESCE(l.uri, '') AS license, d.name, d.rid, d.dataset_id,"
            . ' d.crawled_at::text AS crawled_at, d."date"::text AS "date", d."latest"::text AS "latest"'
            . ' FROM agent_docs d LEFT JOIN licenses l ON l.id = d.license_id WHERE d.portal = :portal ORDER BY d.id');
        $q->execute([':portal' => $portal]);
        $stored = $q->fetchAll(PDO::FETCH_ASSOC);
    } catch (PDOException $e) {
        $stored = [];
    }
    $withName = false;
    foreach ($stored as $s) { if (($s['name'] ?? '') !== '') { $withName = true; break; } }
    // legacy = old positional docId (<portal>:<package>:<rowindex>): the
    // index is a short counter — a stable key12 is exactly 12 hex chars, so
    // a pure-digit suffix up to 7 chars cannot be a stable id
    $legacyPat = '/^' . preg_quote($portal, '/') . ':[^:]+:[0-9]{1,7}$/';
    $newRows = [];
    $legacy = [];
    foreach ($stored as $s) {
        if (preg_match($legacyPat, (string) $s['id'])) $legacy[(string) $s['id']] = $s;
        else $newRows[(string) $s['id']] = $s;
    }
    $byPkgUrl = [];
    foreach ($legacy as $lid => $s) $byPkgUrl[$s['package'] . "\x1f" . $s['url']][] = $lid;

    // classification
    $refreshRows = [];   // [storedRow + harvest-normalized metadata]
    $embedList = [];     // ['m' => harvest row, 'oldId' => legacy id or null]
    $rekeyRows = [];     // ['m' => harvest row, 'oldId' => legacy id] (embedding copied)
    $matchedLegacy = [];
    $matchedNew = [];
    $plan = ['unchanged' => [], 'changed' => [], 'new' => []];
    foreach ($rows as $r) {
        $sid = $newRows[$r['docid']] ?? null;
        if ($sid !== null) {
            $matchedNew[$r['docid']] = true;
            if (fingerprint($sid, $withName) === fingerprint($r, $withName)) {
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
            if (trim((string) $legacy[$lid]['title']) === $r['title']) break;
        }
        if ($cand !== null) {
            $matchedLegacy[$cand] = true;
            if (fingerprint($legacy[$cand], false) === fingerprint($r, false)) {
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
    foreach ($legacy as $lid => $s) if (!isset($matchedLegacy[$lid])) $gone[] = $lid;
    foreach ($newRows as $nid => $s) if (!isset($matchedNew[$nid])) $gone[] = $nid;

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
    try { $dimTxt = $pdo->query('SELECT embedding::text FROM agent_docs WHERE embedding IS NOT NULL LIMIT 1')->fetchColumn(); } catch (Throwable $e) {}
    applySchema($pdo, $dimTxt ? substr_count((string) $dimTxt, ',') + 1 : 1024, false);

    // ---- 1. metadata-only refresh of unchanged new-scheme rows (NO embed)
    if ($refreshRows !== []) {
        $u = $pdo->prepare('UPDATE agent_docs SET crawled_at = COALESCE(:c, crawled_at),'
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
                foreach ($oldIds as $oid) { $d = $pdo->prepare('DELETE FROM agent_docs WHERE id = :id'); $d->execute([':id' => $oid]); }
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
            $q = $pdo->prepare('SELECT embedding::text FROM agent_docs WHERE id = :id');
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
                foreach ($oldIds as $oid) { $d = $pdo->prepare('DELETE FROM agent_docs WHERE id = :id'); $d->execute([':id' => $oid]); }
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
        foreach ($gone as $gid) { $d = $pdo->prepare('DELETE FROM agent_docs WHERE id = :id'); $d->execute([':id' => $gid]); }
        $pdo->commit();
        out(sprintf('  pruned %d gone rows', count($gone)));
    }
}

// ============================== --csv / --json ==============================
if ($csv !== '' || $json !== '') {
    $tier = strtolower((string) ($opts['tier'] ?? 'local'));
    $sec = strtoupper($tier);
    $T = is_array($ini[$sec] ?? null) ? $ini[$sec] : fail("config.ini misses the [$sec] section (--tier $tier)");
    $ecfg = [
        'emburl' => (string) ($T['emburl'] ?? ''),
        'embmdl' => (string) ($T['embmdl'] ?? $T['embmd'] ?? 'BAAI/bge-m3'),
        'embkey' => (string) ($T['embkey'] ?? ''),
    ];
    if ($ecfg['emburl'] === '') fail("embedding url not configured for tier $tier ([$sec] emburl)");
    $textMax = max(1, (int) ($opts['text-max'] ?? 1500));
    $limit = (int) ($opts['limit'] ?? 0);
    $batch = max(1, (int) ($opts['batch'] ?? 64));
    $embChunk = max(1, (int) ($opts['embed-chunk'] ?? 16));
    $portal = (string) $opts['portal'];
    $dry = isset($opts['dry-run']);
    $src = $json !== '' ? $json : $csv;
    if ($wantSync) {
        runSync($pdo, $ecfg, $portal, $json, $csv, $limit, $batch, $embChunk, $textMax, $crawledLit, $cliLocation, $doPrune, $dry);
        exit(0);
    }
    if ($json !== '') { $jrows = jsonRows($json, $limit); $tieCounts = tieGroupCounts($jrows); $iter = $jrows; }
    else { $tieCounts = csvGroupCounts($csv, $limit); $iter = csvRows($csv, $limit); }
    if ($dry) {
        $count = 0;
        foreach ($iter as $r) $count++;
        applySchema(null, 1024, true);
        out("dry-run: $count rows would be embedded + upserted from $src via [$sec] {$ecfg['emburl']} ({$ecfg['embmdl']}), no embedding calls, no writes");
        out("dry-run note: table dim placeholder 1024 — real dim comes from the first embedding response");
        exit(0);
    }
    out("embedding rows with {$ecfg['embmdl']} at {$ecfg['emburl']} in chunks of $embChunk (batch $batch) ...");
    $start = microtime(true);
    $dim = 0;
    $n = 0;
    $texts = [];
    $rowsInBatch = [];
    $flush = function () use (&$rowsInBatch, &$n, $pdo, $portal, $start) {
        if ($rowsInBatch === []) return;
        $pdo->beginTransaction();
        try {
            upsertBatch($pdo, $rowsInBatch);
            $pdo->commit();
        } catch (Throwable $e) {
            $pdo->rollBack();
            fail('upsert failed at row ' . $n . ': ' . $e->getMessage(), 2);
        }
        $rowsInBatch = [];
    };
    foreach ($iter as $r) {
        // streaming: constant memory (rows arrive one by one; only the
        // embed chunk + the upsert batch are held) — govdata-scale safe
        $texts[] = [
            'm' => $r,
            't' => mb_substr($r['title'] . "\n" . $r['notes_description'] . "\n" . $r['group'], 0, $textMax),
        ];
        if (count($texts) < $embChunk) continue;
        $vecs = embedChunk($ecfg, array_column($texts, 't'));
        foreach ($texts as $j => $item) {
            $v = normalize((array) ($vecs[$j] ?? fail('embedding response shorter than input')));
            if ($dim === 0) { $dim = count($v); out("dim=$dim"); applySchema($pdo, $dim, false); }
            if (count($v) !== $dim) fail('inconsistent embedding dim at row ' . $n);
            $m = stampBatchMeta($item['m'], $portal, $crawledLit, $cliLocation);
            $rowsInBatch[] = ['id' => plainDocId($m, $tieCounts), 'm' => $m, 'vec' => $v];
            $n++;
            if (count($rowsInBatch) >= $batch) $flush();
        }
        $texts = [];
        if ($n % 512 === 0) out(sprintf('  embedded+upserted %d docs (%.0fs)', $n, microtime(true) - $start));
    }
    if ($texts !== []) {
        $vecs = embedChunk($ecfg, array_column($texts, 't'));
        foreach ($texts as $j => $item) {
            $v = normalize((array) ($vecs[$j] ?? fail('embedding response shorter than input')));
            if (count($v) !== $dim) fail('inconsistent embedding dim at row ' . $n);
            $m = stampBatchMeta($item['m'], $portal, $crawledLit, $cliLocation);
            $rowsInBatch[] = ['id' => plainDocId($m, $tieCounts), 'm' => $m, 'vec' => $v];
            $n++;
        }
        $texts = [];
    }
    $flush();
    out(sprintf('done: %d docs embedded + upserted (%.1fs)', $n, microtime(true) - $start));
    // legacy-position notice: stable ids are the scheme since 2026-12-16 —
    // an existing positional-id corpus coexists until migrated
    $c = $pdo->query('SELECT count(*) FROM agent_docs WHERE portal = ' . $pdo->quote($portal)
        . " AND (id ~ ('^' || " . $pdo->quote(preg_quote($portal, '/')) . " || ':[^:]+:[0-9]{1,7}$'))")->fetchColumn();
    if ((int) $c > 0) {
        out(sprintf('warning: portal %s still holds %d legacy positional-id rows; run --sync once to migrate (embeddings copied) or --delete-portal to rebuild', $portal, $c));
    }
}

exit(0);
