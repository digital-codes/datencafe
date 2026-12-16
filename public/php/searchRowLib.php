<?php
declare(strict_types=1);

// searchRowLib.php (faceted-dataset-search change): shared primitives of
// the dataset-search endpoints — public/php/agentSearch.php (hybrid
// search) and public/php/agentRelated.php (related modes) require this
// file; tools/pgCorpusLib.php requires the same file so the CLI tooling
// reads one definition only. Lives in public/php/ because the deployed
// dist/php tree ships the endpoints standalone (no tools/).
//
// Contents: the shared dataset-row column list + duplicate-count
// expression, and the request-filter primitives (validated string arrays,
// WHERE-fragment builder). Response shaping (notes key, null-normalized
// metadata, geo decode) stays in each endpoint (kept in sync by the
// endpoint header comments).

// SELECT fragment (no WHERE, no scores): identical row shape for every
// dataset-carrying answer; the datasets table is aliased `d` and the
// licenses join `l`; 'notes' response key is mapped in PHP from
// notes_description (client contract unchanged)
const SEARCH_ROW_COLUMNS =
    'd.id, d.portal, d.package, d.title, d.notes_description, d.group_name,'
    . ' d.mimetype, d.url, d.location, d.geo, d.crawled_at, d."date",'
    . ' d."latest", d.dataset_id, l.uri AS license, l.label AS license_label';

// correlated duplicate count for the same aliases; NULL when the doc sits
// in no dup_groups row (client receives JSON null via the endpoint mapping)
function searchDupCountExpr(): string
{
    return '(CASE WHEN d.dup_group_id IS NULL THEN NULL ELSE'
        . ' (SELECT count(*) FROM datasets d2'
        . ' WHERE d2.dup_group_id = d.dup_group_id AND d2.id <> d.id) END)';
}

// ---- facet filter primitives (faceted-dataset-search) -------------------

// validated filter field: array of non-empty trimmed strings, <=12
// values, deduped; explicit null behaves like absent (unset); MALFORMED
// input throws — endpoints map that to 400 naming the field
function searchStrList($data, string $field): array
{
    $v = $data[$field] ?? null;
    if ($v === null) return [];
    if (!is_array($v)) throw new UnexpectedValueException($field);
    $out = [];
    foreach (array_slice($v, 0, 16) as $x) {
        if (!is_string($x)) throw new UnexpectedValueException($field);
        $x = trim($x);
        if ($x === '') throw new UnexpectedValueException($field);
        $out[] = $x;
    }
    if (count($out) > 12) throw new UnexpectedValueException($field);
    return array_values(array_unique($out));
}

// parse the five filter fields from a request body; optional legacy
// `portal` single string AND-joins the `portals` array
function searchFilters(array $data): array
{
    return [
        'portal' => trim((string) ($data['portal'] ?? '')),
        'portals' => searchStrList($data, 'portals'),
        'locations' => searchStrList($data, 'locations'),
        'groups' => searchStrList($data, 'groups'),
        'packages' => searchStrList($data, 'packages'),
    ];
}

// WHERE fragment for every set filter: array members OR-join (IN), fields
// AND-join, legacy `portal` equality included. Placeholders are unique PER
// OCCURRENCE (the same fragment can ride twice in one statement — pool +
// outer query — and pdo_pgsql rejects repeated named markers on native
// prepared statements); values collect in $bind.
function searchFilterFrag(array $F, string $sfx, array &$bind): string
{
    $parts = [];
    $i = 0;
    if (($F['portal'] ?? '') !== '') {
        $ph = ':fs' . $sfx . $i++;
        $bind[$ph] = $F['portal'];
        $parts[] = "d.portal = $ph";
    }
    foreach ([['portals', 'd.portal'], ['locations', 'd.location'],
              ['groups', 'd.group_name'], ['packages', 'd.package']] as [$field, $col]) {
        if (($F[$field] ?? []) === []) continue;
        $names = [];
        foreach ($F[$field] as $v) {
            $ph = ':fs' . $sfx . $i++;
            $bind[$ph] = $v;
            $names[] = $ph;
        }
        $parts[] = "$col IN (" . implode(', ', $names) . ")";
    }
    return $parts === [] ? '' : '(' . implode(' AND ', $parts) . ')';
}
