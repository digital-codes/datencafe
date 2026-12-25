<?php
declare(strict_types=1);

// ckanCrawl.php (ckan crawler change): crawls a LIVE CKAN portal and fills
// the search index (datasets) via the shared corpus machinery in
// tools/pgCorpusLib.php — metadata only, NO resource downloads (the download
// side of the reference scripts tmp/getCkanBw.py / tmp/getCkanKA_geofix.py
// deliberately stays out: mirror filenames, web5->web6 rewrites and the
// ArcGIS referer handling are irrelevant without downloads; the ka-tp
// metadata specifics apply: package skip list + verbatim ArcGIS/geoportal
// query URLs).
// Retrieval rides paged package_search (rows=1000, fallback 100 when the
// portal caps rows_max) — ~3 requests instead of one package_show per
// dataset. Rows flow through the same pipeline as `--sync` (tools/
// pgImport.php): stable content-derived ids, fingerprint classification —
// unchanged rows refresh metadata (crawl stamp!) WITHOUT re-embedding, only
// new/changed rows embed. Collective portals map their member cities into
// `location` from the dataset's CKAN organization (Stadt X -> x; cross-city
// buckets stay NULL). Duplicate resources across portals are LINKED into
// dup_groups (regroup runs inside syncCorpus), never skipped.
// Portals come from the deployment config.ini [CRAWL] section (committed
// example in public/php/config.ini.example):
//   [CRAWL]
//   portals[readi] = https://opendata.readi.de
//   portals[ka-tp] = https://transparenz.karlsruhe.de
//   portals[bw] = https://www.daten-bw.de/ckan
//   skip[ka-tp] = 3d-gebaudemodell-der-stadt-karlsruhe
// Usage:
//   php tools/ckanCrawl.php --portal readi [--crawled "2026-12-16 14:00"]
//       [--dry-run] [--limit N] [--tier local|remote] [--url <base>]
//       [--basedir-txt <path>] [--dbhost/--dbport/--dbname/--dbuser/--dbpass]
// PostgreSQL 15 compatible; verified against the local PG18 instance.

if (PHP_SAPI !== 'cli') {
    fwrite(STDERR, "cli only\n");
    exit(1);
}
ini_set('precision', '17');

require_once __DIR__ . '/pgCorpusLib.php';
require_once $PHPDIR . '/generatedConstants.php';

function usage(): string
{
    return <<<TXT
usage: php tools/ckanCrawl.php --portal <id> [options]

  --portal <id>         portal id from config.ini [CRAWL] portals (stamped
                        into datasets); --url overrides its base url
  --url <base>          crawl this CKAN base url directly (portal id still
                        required for the doc ids)
  --crawled <ts>        crawl stamp (Y-m-d H:i[:s], Europe/Berlin; default:
                        the current time of the run)
  --limit <n>           stop after n datasets (0 = all)
  --tier <local|remote> embedding endpoint for new/changed rows (default local)
  --location <str>      batch location default (row/organization values win)
  --basedir-txt <path> basedir.txt to read (it names the DIRECTORY holding config.ini: [CRAWL] + [DB] + [tier])
  --dbhost/--dbport/--dbname/--dbuser/--dbpass   override [DB] values
  --dry-run             crawl + classify, write nothing, embed nothing
  --prune               delete rows the portal no longer offers (gone rows;
                        other portals untouched; default keeps + reports them)
  --help                this text
TXT;
}

$opts = getopt('', ['help', 'dry-run', 'portal:', 'url:', 'crawled:', 'limit:', 'tier:',
    'basedir-txt:', 'location:', 'dbhost:', 'dbport:', 'dbname:', 'dbuser:', 'dbpass:', 'prune']) ?: [];
if (isset($opts['help'])) { out(usage()); exit(0); }

$portal = trim((string) ($opts['portal'] ?? ''));
if ($portal === '') { fwrite(STDERR, usage() . "\n"); fail('--portal is required'); }
$crawledLit = isset($opts['crawled'])
    ? parseCrawledAt((string) $opts['crawled'])
    : (new DateTimeImmutable('now', new DateTimeZone('Europe/Berlin')))->format('Y-m-d H:i:sO');
$dry = isset($opts['dry-run']);
$limit = (int) ($opts['limit'] ?? 0);

$ini = parse_ini_file(resolveConfigIni((string) ($opts['basedir-txt'] ?? ''), dirname(__DIR__)), true, INI_SCANNER_TYPED)
    ?: fail('config.ini unreadable (pass --basedir-txt to the deployment basedir.txt)');
$DB = is_array($ini['DB'] ?? null) ? $ini['DB'] : fail('config.ini has no [DB] section');
$cfg = [];
foreach (['dbhost' => '127.0.0.1', 'dbport' => '5432', 'dbname' => '', 'dbuser' => '', 'dbpass' => ''] as $k => $d) {
    $cfg[$k] = isset($opts[$k]) ? (string) $opts[$k] : (string) ($DB[$k] ?? $d);
}
foreach (['dbname', 'dbuser', 'dbpass'] as $k) {
    if ($cfg[$k] === '') fail("[DB] incomplete: missing $k");
}

// ---- portal url + skip list ([CRAWL])
$CRAWL = is_array($ini['CRAWL'] ?? null) ? $ini['CRAWL'] : [];
$portals = is_array($CRAWL['portals'] ?? null) ? $CRAWL['portals'] : [];
if (isset($opts['url'])) {
    $base = rtrim((string) $opts['url'], '/');
} elseif (isset($portals[$portal])) {
    $base = rtrim((string) $portals[$portal], '/');
} else {
    fwrite(STDERR, usage() . "\n");
    fail("no [CRAWL] portals[$portal]; add it to the deployment config.ini or pass --url");
}
$skip = [];
$skipRaw = is_array($CRAWL['skip'] ?? null) ? ($CRAWL['skip'][$portal] ?? '') : '';
foreach (preg_split('/\s*,\s*/', trim((string) $skipRaw)) ?: [] as $s) {
    if ($s !== '') $skip[] = $s;
}

$pdo = null;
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

// ---- crawl via paged package_search (no downloads, no per-package calls)
// daten-bw WAF (verified 2026-12-25): 403 HTML for non-browser user agents
// (curl default AND the polite crawler UA) — the single retry escalates to
// the browser UA constant; readi/ka-tp keep the crawler UA.
function fetchPage(string $base, int $rows, int $start, int $attempt = 0, bool $browserUa = false): array
{
    $url = $base . '/api/3/action/package_search?q=&rows=' . $rows . '&start=' . $start;
    $ch = curl_init($url);
    if ($ch === false) fail('curl init failed');
    curl_setopt_array($ch, [
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_CONNECTTIMEOUT => 15,
        CURLOPT_TIMEOUT => 120,
        CURLOPT_USERAGENT => $browserUa
            ? Shared::S_CRAWL_BROWSER_USER_AGENT
            : Shared::S_CRAWL_CRAWLER_USER_AGENT,
    ]);
    $res = curl_exec($ch);
    $code = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);
    if ($res === false || $code !== 200) {
        if ($attempt === 0) {
            if ($code === Shared::S_HTTP_FORBIDDEN) out('  (403 from the portal WAF — retrying with browser user agent)');
            sleep(2);
            return fetchPage($base, $rows, $start, 1, $code === Shared::S_HTTP_FORBIDDEN);
        }
        fail("CKAN request failed (HTTP $code): " . substr($base, 0, 60));
    }
    $j = json_decode((string) $res, true);
    if (!is_array($j) || ($j['success'] ?? false) !== true || !is_array($j['result'] ?? null)) {
        if ($attempt === 0) { sleep(2); return fetchPage($base, $rows, $start, 1); }
        fail('CKAN answered no result: ' . substr((string) $res, 0, 120));
    }
    return $j['result'];
}

$datasets = [];
$requests = 0;
$rows = 1000;
$start = 0;
out("crawling $base (portal $portal) via package_search pages ...");
while (true) {
    $page = fetchPage($base, $rows, $start);
    $requests++;
    $res = is_array($page['results'] ?? null) ? $page['results'] : [];
    foreach ($res as $ds) {
        if (!is_array($ds)) continue;
        if (in_array((string) ($ds['name'] ?? ''), $skip, true)) continue;
        $datasets[] = $ds;
        if ($limit > 0 && count($datasets) >= $limit) break 2;
    }
    if (count($res) < $rows) break;
    $start += $rows;
}
out(sprintf('crawled %d datasets in %d request(s), skip list: %s',
    count($datasets), $requests, $skip === [] ? '-' : implode(', ', $skip)));

// ---- map datasets/resources through the shared corpus mapping
$defaults = [];
$resources = [];
$rr = [];
foreach ($datasets as $ds) {
    $gp = is_array($ds['groups'] ?? null) ? $ds['groups'] : [];
    $group = '';
    foreach ($gp as $g) {
        if (is_array($g) && ($g['name'] ?? '') !== '') { $group = (string) $g['name']; break; }
    }
    if ($group === '' && $gp !== [] && is_array($gp[0])) $group = (string) ($gp[0]['title'] ?? '');
    $location = locationFromOrg($ds);
    foreach ((is_array($ds['resources'] ?? null) ? $ds['resources'] : []) as $r) {
        if (!is_array($r)) continue;
        $m = [
            'package' => (string) ($ds['name'] ?? ''),
            'title' => (string) ($ds['title'] ?? ''),
            'notes' => (string) ($ds['notes'] ?? ''),
            'license_id' => (string) ($ds['license_id'] ?? ''),
            'id' => (string) ($ds['id'] ?? ''),
            'group' => $group,
            'name' => (string) ($r['name'] ?? ''),
            'description' => (string) ($r['description'] ?? ''),
            'last_modified' => (string) ($r['last_modified'] ?? ''),
            'created' => (string) ($r['created'] ?? ''),
            'url' => (string) ($r['url'] ?? ''),
        ];
        $row = flatRow($m);
        if ($row['title'] === '' && $row['notes_description'] === '') continue;
        if ($location !== '') $row['location'] = $location; // member city beats CLI default
        $resources[] = $row;
    }
}
unset($rr, $defaults);
out(sprintf('mapped %d resources (%d skipped: no title/notes)', count($resources), max(0, count($datasets) - count($resources))));

// karlsruhe geofix (owner amendment 2026-12-16): WFS export urls without a
// derived mimetype are probed with the outputFormat=json variant —
// FeatureCollection -> 'geojson', raw JSON -> 'json'; failing probes keep
// the original link, succeeding ones REWRITE the url to the json variant
// (the stored link must deliver the stored format)
$probe = ['cand' => 0, 'geojson' => 0, 'json' => 0];
foreach ($resources as &$row) {
    $u = (string) ($row['url'] ?? '');
    if (($row['mimetype'] ?? '') !== '') continue;
    if (stripos($u, 'service=wfs') === false || stripos($u, 'outputformat=') === false) continue;
    $probe['cand']++;
    $hit = wfsJsonMimeProbe($u);
    if (!is_array($hit)) continue;
    [$mime, $jsonUrl] = $hit;
    if ($mime !== 'geojson' && $mime !== 'json') continue;
    $row['mimetype'] = $mime;
    $row['url'] = $jsonUrl;
    $probe[$mime]++;
}
unset($row);
out(sprintf('geojson-probe: %d candidate url(s) -> geojson=%d json=%d', $probe['cand'], $probe['geojson'], $probe['json']));

// ---- reuse the sync engine (classification + crawl-stamp refresh + dup groups)
$tier = strtolower((string) ($opts['tier'] ?? 'local'));
$sec = strtoupper($tier);
$T = is_array($ini[$sec] ?? null) ? $ini[$sec] : fail("config.ini misses the [$sec] section (--tier $tier)");
$ecfg = [
    'emburl' => (string) ($T['emburl'] ?? ''),
    'embmdl' => (string) ($T['embmdl'] ?? $T['embmd'] ?? 'BAAI/bge-m3'),
    'embkey' => (string) ($T['embkey'] ?? ''),
];
$textMax = 1500;
$cliLocation = trim((string) ($opts['location'] ?? ''));
$rows = prepareSyncRows($resources, $portal, $crawledLit, $cliLocation);
syncCorpus($pdo, $rows, $ecfg, $portal, 64, 256, $textMax, isset($opts['prune']), $dry);
out(sprintf('crawl done: %d datasets, %d resources, %d request(s)', count($datasets), count($resources), $requests));
