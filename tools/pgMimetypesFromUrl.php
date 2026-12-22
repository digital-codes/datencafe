<?php
declare(strict_types=1);

// pgMimetypesFromUrl (owner 2026-12-22): backfill the mimetype for DATASETS
// rows where it is empty, re-derived from the resource URL — file extension
// first, then the URL-DECLARED format query (`f=geojson`, `format=csv`,
// `outputFormat=...`). One-off resync after the normalizeRow rule change;
// safe to re-run (idempotent — only empty mimetypes are filled, and only
// when a derivation succeeds).
//
// usage: php tools/pgMimetypesFromUrl.php [--dry]
//   db credentials ride tools/../config via the environment-free DB block
//   in this script (ellement install: config.ini [DB]).

require_once __DIR__ . '/pgCorpusLib.php';

$configFile = __DIR__ . '/../config.ini';
if (!is_file($configFile)) $configFile = '/var/www/files/datencafe/config.ini';
$ini = @parse_ini_file($configFile, true, INI_SCANNER_TYPED);
$db = $ini['DB'] ?? null;
if (!$db) { fwrite(STDERR, "no [DB] section in $configFile\n"); exit(1); }

$pdo = new PDO(
    "pgsql:host=" . ($db['host'] ?? '127.0.0.1') . ";dbname=" . $db['dbname'],
    $db['dbuser'], $db['dbpass'],
    [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]
);

$dry = in_array('--dry', $argv, true);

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
