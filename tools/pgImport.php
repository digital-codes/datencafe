<?php
declare(strict_types=1);

// pgImport.php (search pg-migration): ops CLI that fills the Postgres
// search index (datasets) used by public/php/agentSearch.php. PHP-only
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
// (licenses + datasets incl. provenance columns + HNSW + trigram GIN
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

require_once __DIR__ . '/pgCorpusLib.php';

$SELF = basename(__FILE__);
$REPO = dirname(__DIR__);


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
  --basedir-txt <path> basedir.txt to read (it names the DIRECTORY holding config.ini: [DB] + emburl/...; default:
                        basedir from php/ (deployment) or public/php/basedir.txt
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
    'basedir-txt:', 'text-max:', 'limit:', 'batch:', 'embed-chunk:',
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

$ini = parse_ini_file(resolveConfigIni((string) ($opts['basedir-txt'] ?? ''), $REPO), true, INI_SCANNER_TYPED)
    ?: fail('config.ini unreadable');
$DB = is_array($ini['DB'] ?? null) ? $ini['DB'] : fail('config.ini has no [DB] section');
$cfg = [];
foreach (['dbhost' => '127.0.0.1', 'dbport' => '5432', 'dbname' => '', 'dbuser' => '', 'dbpass' => ''] as $k => $d) {
    $cfg[$k] = isset($opts[$k]) ? (string) $opts[$k] : (string) ($DB[$k] ?? $d);
}
foreach (['dbname', 'dbuser', 'dbpass'] as $k) {
    if ($cfg[$k] === '') fail("[DB] incomplete: missing $k");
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
// only [DB] + the datasets table are needed (design D5)
if ($deletePortal !== '') {
    if (isset($opts['dry-run'])) {
        $n = (int) $pdo->query('SELECT count(*) FROM datasets WHERE portal = ' . $pdo->quote($deletePortal))->fetchColumn();
        out("dry-run: would delete $n docs of portal '$deletePortal', write nothing");
        exit(0);
    }
    $pdo->beginTransaction();
    try {
        $st = $pdo->prepare('DELETE FROM datasets WHERE portal = :portal');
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
        $rows = prepareSyncRows($json !== '' ? jsonRows($json, $limit) : iterator_to_array(csvRows($csv, $limit)), $portal, $crawledLit, $cliLocation);
        syncCorpus($pdo, $rows, $ecfg, $portal, $batch, $embChunk, $textMax, $doPrune, $dry);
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
    $ng = regroupDuplicates($pdo);
    out(sprintf('duplicate groups: %d', $ng));
    // legacy-position notice: stable ids are the scheme since 2026-12-16 —
    // an existing positional-id corpus coexists until migrated
    $c = $pdo->query('SELECT count(*) FROM datasets WHERE portal = ' . $pdo->quote($portal)
        . " AND (id ~ ('^' || " . $pdo->quote(preg_quote($portal, '/')) . " || ':[^:]+:[0-9]{1,7}$'))")->fetchColumn();
    if ((int) $c > 0) {
        out(sprintf('warning: portal %s still holds %d legacy positional-id rows; run --sync once to migrate (embeddings copied) or --delete-portal to rebuild', $portal, $c));
    }
}

exit(0);
