<?php
declare(strict_types=1);

// pgMimetypesFromUrl (owner 2026-12-22): backfill the mimetype for DATASETS
// rows where it is empty, re-derived from the resource URL — file extension
// first, then the URL-DECLARED format query (`f=geojson`, `format=csv`,
// `outputFormat=...`). One-off resync after the normalizeRow rule change;
// safe to re-run (idempotent — only empty mimetypes are filled, and only
// when a derivation succeeds).
//
// usage: php tools/pgMimetypesFromUrl.php [--dry] [--basedir-txt <path>]
//   config resolution mirrors the other corpus CLIs (pgCorpusLib
//   resolveConfigIni): config.ini ALWAYS comes from basedir.txt —
//   explicit --basedir-txt <path>, then php/basedir.txt (deployment
//   layout, tools/ sibling), then public/php/basedir.txt (repo).

if (PHP_SAPI !== 'cli') {
    fwrite(STDERR, "cli only\n");
    exit(1);
}

require_once __DIR__ . '/pgCorpusLib.php';

$opts = getopt('', ['dry', 'basedir-txt:']);
$dry = array_key_exists('dry', $opts);
$repo = dirname(__DIR__);
$ini = parse_ini_file(resolveConfigIni((string) ($opts['basedir-txt'] ?? ''), $repo), true, INI_SCANNER_TYPED);
$db = is_array($ini['DB'] ?? null) ? $ini['DB'] : fail('config.ini has no [DB] section');

$pdo = new PDO(
    "pgsql:host=" . ($db['host'] ?? '127.0.0.1') . ";port=" . ($db['port'] ?? 5432) . ";dbname=" . $db['dbname'],
    $db['dbuser'], $db['dbpass'],
    [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]
);

$rows = $pdo->query("SELECT id, url FROM datasets WHERE mimetype IS NULL OR mimetype = ''")->fetchAll(PDO::FETCH_ASSOC);
$updated = 0; $byMime = [];
foreach ($rows as $row) {
    $url = (string) $row['url'];
    $mime = fileExtMime($url) ?: urlDeclaredMime($url);
    if ($mime === '') continue;
    if (!$dry) {
        $st = $pdo->prepare("UPDATE datasets SET mimetype = ? WHERE id = ?");
        $st->execute([$mime, $row['id']]);
    }
    $updated++;
    $byMime[$mime] = ($byMime[$mime] ?? 0) + 1;
    if ($updated <= 15) echo "updated: " . substr($url, 0, 110) . " -> $mime\n";
}
echo ($dry ? '[dry] ' : '') . "rows updated: $updated\n";
foreach ($byMime as $m => $n) echo "  $m: $n\n";

// report the remaining empty-mimetype rows (unresolvable from the URL)
$left = $pdo->query("SELECT count(*) FROM datasets WHERE mimetype IS NULL OR mimetype = ''")->fetchColumn();
echo "empty mimetype rows remaining: $left\n";
