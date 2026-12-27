<?php
declare(strict_types=1);

// pgGeoTypesMigration (structured-only-search tasks 1.x, owner): one-time
// migration stamping the GEO kinds onto corpus rows the earlier
// url-extension backfill could not type:
//   - service-only WFS urls (service=wfs, no typeNames/outputFormat in
//     the query = capabilities/service endpoints) -> mimetype 'wfs'
//   - ArcGIS FeatureServer/MapServer ".../N/query" endpoints ->
//     mimetype 'geojson' (they answer FeatureCollections with f=geojson)
// Rows whose mimetype is already a loadable kind (csv/json/geojson/xlsx/
// shapezip/wfs/txt/... loader vocabulary) stay untouched — the geofix
// rewritten GetFeature links keep their geojson. Idempotent: the second
// run updates nothing.
//
// usage: php tools/pgGeoTypesMigration.php [--dry] [--basedir-txt <path>]
//   config resolution mirrors pgMimetypesFromUrl (basedir.txt only).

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
    "pgsql:host=" . ($db['dbhost'] ?? '127.0.0.1') . ";port=" . ($db['dbport'] ?? 5432) . ";dbname=" . $db['dbname'],
    $db['dbuser'], $db['dbpass'],
    [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]
);

// loadable kinds that stay untouched (the shared vocabulary as a SQL
// literal list — mirrors dataset.structuredSearchKinds)
$loadable = "'csv','json','geojson','xlsx','shapezip','wfs','txt'";

// candidates: rows NOT already carrying a loadable kind...
$candidates = $pdo->query(
    "SELECT id, url, mimetype FROM datasets"
    . " WHERE mimetype IS NULL OR mimetype = '' OR lower(mimetype) NOT IN ($loadable)"
    . " ORDER BY id"
)->fetchAll(PDO::FETCH_ASSOC);

$updated = 0;
$byMime = ['wfs' => 0, 'geojson' => 0];
foreach ($candidates as $row) {
    $url = (string) $row['url'];
    $lower = strtolower($url);
    $mime = null;
    if (str_contains($lower, 'service=wfs') && !str_contains($lower, 'typenames=') && !str_contains($lower, 'typeNames=')
        && !str_contains($lower, 'outputformat=')) {
        $mime = 'wfs';
    } elseif (preg_match('#/(featureserver|mapserver)/\d+/query#i', $lower)) {
        $mime = 'geojson';
    }
    if ($mime === null) continue;
    if (!$dry) {
        $st = $pdo->prepare("UPDATE datasets SET mimetype = ? WHERE id = ?");
        $st->execute([$mime, $row['id']]);
    }
    $updated++;
    $byMime[$mime]++;
    if ($updated <= 15) echo "updated: " . substr($url, 0, 110) . " -> $mime\n";
}
echo ($dry ? '[dry] ' : '') . "rows updated: $updated\n";
foreach ($byMime as $m => $n) echo "  $m: $n\n";

// remaining non-loadable rows (unresolvable — pdf/html/empty leftovers)
$left = $pdo->query(
    "SELECT count(*) FROM datasets"
    . " WHERE mimetype IS NULL OR mimetype = '' OR lower(mimetype) NOT IN ($loadable)"
)->fetchColumn();
echo "non-loadable rows remaining: $left\n";
