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
//                      title+notes+group exactly like tools/agentIndex.py
//                      ([tier] emburl/embmdl/embkey, BGE-M3 family; Ollama
//                      /api/embed and hosted /v1/embeddings accepted)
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
// (table + HNSW + trigram GIN indexes) is created idempotently; HNSW is
// skipped with a notice when pgvector < 0.5 (remote PG15 back-compat).
// PostgreSQL 15 compatible; verified on the local PG18.6 instance.
//
// Usage examples:
//   php tools/pgImport.php --from-bin /var/lib/datencafe/agent
//   php tools/pgImport.php --csv harvest.csv --portal ka-tp --tier local
//   php tools/pgImport.php --from-bin /tmp/opencode/pgstore --dry-run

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
  --portal <id>         portal id stamped into metadata (--csv, required)
  --tier <local|remote> which config section provides the embedding endpoint
                        (--csv, default local)
  --agent-config <path> config.ini to read ([DB] + emburl/...; default:
                        basedir from public/php/basedir.txt, fallback
                        public/php/config.ini)
  --text-max <n>        max chars per embedded text (--csv, default 1500)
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
    'dbhost:', 'dbport:', 'dbname:', 'dbuser:', 'dbpass:']) ?: [];
if (isset($opts['help'])) { out(usage()); exit(0); }
$fromBin = (string) ($opts['from-bin'] ?? '');
$csv = (string) ($opts['csv'] ?? '');
$json = (string) ($opts['json'] ?? '');
$sources = count(array_filter([$fromBin, $csv, $json], fn($s) => $s !== ''));
if ($sources !== 1) {
    fwrite(STDERR, usage() . "\n");
    fail('exactly one of --from-bin | --csv | --json is required');
}
if ($fromBin === '' && ($opts['portal'] ?? '') === '') {
    fwrite(STDERR, usage() . "\n");
    fail('--csv/--json require --portal');
}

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

function fileExtMime(string $path): string
{
    $base = preg_replace('/[?&#].*$/', '', trim($path));
    $dot = strrpos($base, '.');
    if ($dot === false || $dot === strlen($base) - 1) return '';
    return strtolower(substr($base, $dot + 1));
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

function flatRow(array $m): array
{
    ['mimetype' => $mimetype, 'url' => $url] = normalizeRow($m);
    return [
        'portal' => '', 'package' => (string) ($m['package'] ?? ''),
        'title' => trim((string) ($m['title'] ?? '')),
        'notes' => trim((string) ($m['notes'] ?? '')),
        'group' => (string) ($m['group'] ?? ''),
        'mimetype' => $mimetype, 'url' => $url,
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
        if ($r['title'] === '' && $r['notes'] === '') continue;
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
            if (!isset($m['title'], $m['notes'])) fail("csv misses title/notes columns: $path");
            $r = flatRow($m);
            if ($r['title'] === '' && $r['notes'] === '') continue;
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

// ---- connect (unless --dry-run)
$pdo = null;
if (!isset($opts['dry-run'])) {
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

function applySchema(?PDO $pdo, int $dim, bool $dryRun): void
{
    $ddl = [
        "CREATE TABLE IF NOT EXISTS agent_docs (id text PRIMARY KEY, portal text, package text, title text, notes text, group_name text, mimetype text, url text, embedding vector($dim))",
        "CREATE INDEX IF NOT EXISTS agent_docs_title_trgm ON agent_docs USING gin (title gin_trgm_ops)",
        "CREATE INDEX IF NOT EXISTS agent_docs_notes_trgm ON agent_docs USING gin (notes gin_trgm_ops)",
    ];
    if (!$dryRun) {
        $ext = $pdo->query("SELECT extname, extversion FROM pg_extension WHERE extname IN ('vector','pg_trgm')")->fetchAll(PDO::FETCH_ASSOC);
        $have = array_column($ext, 'extversion', 'extname');
        foreach (['vector', 'pg_trgm'] as $e) {
            if (!isset($have[$e])) fail("extension '$e' not present in this database — ask the operator to CREATE EXTENSION $e");
        }
        if (version_compare($have['vector'], '0.5.0', '>=')) {
            $ddl[] = "CREATE INDEX IF NOT EXISTS agent_docs_embedding_hnsw ON agent_docs USING hnsw (embedding vector_cosine_ops) WITH (m=16, ef_construction=64)";
        } else {
            out("notice: pgvector {$have['vector']} < 0.5 -> skipping HNSW index (sequential scan, fine at small scale)");
        }
    }
    foreach ($ddl as $ddlKey => $st) {
        if ($dryRun) { out("DDL: " . rtrim($st, ';')); }
        else { $pdo->exec($st); }
    }
}

function upsertBatch(PDO $pdo, array $rows): void
{
    $sql = 'INSERT INTO agent_docs (id, portal, package, title, notes, group_name, mimetype, url, embedding) VALUES '
        . implode(', ', array_map(fn($i) => '(' . implode(',', array_fill(0, 9, '?')) . ')', range(0, count($rows) - 1)))
        . ' ON CONFLICT (id) DO UPDATE SET portal=EXCLUDED.portal, package=EXCLUDED.package, title=EXCLUDED.title,'
        . ' notes=EXCLUDED.notes, group_name=EXCLUDED.group_name, mimetype=EXCLUDED.mimetype, url=EXCLUDED.url, embedding=EXCLUDED.embedding';
    $st = $pdo->prepare($sql);
    $vals = [];
    foreach ($rows as $r) {
        ['id' => $id, 'm' => $m, 'vec' => $v] = $r;
        // rows carry the normalized keys: 'mimetype' = format string,
        // 'url' = the real resource link (owner review 2026-12-15)
        array_push($vals, $id, $m['portal'], $m['package'], $m['title'], $m['notes'], $m['group'],
            $m['mimetype'] ?? '', $m['url'] ?? '', vecLit($r['vec'] ?? $v));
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
    $iter = $json !== '' ? jsonRows($json, $limit) : csvRows($csv, $limit);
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
            't' => mb_substr($r['title'] . "\n" . $r['notes'] . "\n" . $r['group'], 0, $textMax),
        ];
        if (count($texts) < $embChunk) continue;
        $vecs = embedChunk($ecfg, array_column($texts, 't'));
        foreach ($texts as $j => $item) {
            $v = normalize((array) ($vecs[$j] ?? fail('embedding response shorter than input')));
            if ($dim === 0) { $dim = count($v); out("dim=$dim"); applySchema($pdo, $dim, false); }
            if (count($v) !== $dim) fail('inconsistent embedding dim at row ' . $n);
            $m = $item['m'];
            $m['portal'] = $portal;
            $rowsInBatch[] = ['id' => docId($m, $n), 'm' => $m, 'vec' => $v];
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
            $m = $item['m'];
            $m['portal'] = $portal;
            $rowsInBatch[] = ['id' => docId($m, $n), 'm' => $m, 'vec' => $v];
            $n++;
        }
        $texts = [];
    }
    $flush();
    out(sprintf('done: %d docs embedded + upserted (%.1fs)', $n, microtime(true) - $start));
}

exit(0);
