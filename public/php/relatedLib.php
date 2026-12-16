<?php
declare(strict_types=1);

// relatedLib.php (faceted-dataset-search change): the related-dataset
// query machinery, shared verbatim by public/php/agentRelated.php (the
// JWT-gated endpoint — auth/connect stay there) and test harnesses, so
// the endpoint and any verification run the SAME SQL assembly. Requires
// searchRowLib.php for the row/column + filter primitives.
//
// Modes (design D3):
//   siblings    other resources of the same CKAN dataset (same
//               dataset_id, fallback same portal+package for rows
//               without uuid), ranked by topical proximity to the seed
//               embedding; complementary formats of one dataset
//   similar     nearest embedding neighbors with cosine >= minSim
//               (default 0.55, [SEARCH] relatedMinSimilarity),
//               excluding the seed's own dataset and duplicate group —
//               topical alternates, never copies
//   equivalents exact duplicates via dup_groups FIRST, then title twins
//               (word_similarity >= twinSim, blend 0.5*trigram +
//               0.5*vector) in a different portal or location; best twin
//               per portal+location; copies and cross-location
//               counterparts
// Area-context filters (portals/locations/groups/packages) apply as hard
// conditions; the CALLER must refuse filters that contradict the seed
// (seedFilterConflict() below) — that stays a 400 at the endpoint.

require_once __DIR__ . '/searchRowLib.php';

// 400-helper: an area filter that would exclude the seed itself is a
// contradiction (design D3) — returns the offending field name or null
function seedFilterConflict(array $F, array $seed): ?string
{
    if (($F['portals'] ?? []) !== [] && !in_array($seed['portal'], $F['portals'], true)) return 'portals';
    if (($F['locations'] ?? []) !== [] && !in_array($seed['location'] ?? '', $F['locations'], true)) return 'locations';
    // groups/packages cannot contradict an ungrouped seed row; their other
    // effects are plain WHERE conditions evaluated by SQL
    return null;
}

// run one related query; returns plain rows (caller shapes the response).
// $seed needs id/portal/package/title/dataset_id/dup_group_id/location and
// 'emb' = embedding::text (null when un-embedded — corpus is fully
// embedded today; the fallback ranks by title trigram similarity)
function relatedQuery(PDO $pdo, string $mode, array $seed, array $F, int $rows, float $minSim, float $twinSim): array
{
    $seedVec = $seed['emb'] !== null ? $seed['emb'] : null;
    // NULL-embedding seed fallback (defensive; verified fully embedded
    // 2026-12-16): rank by title trigram similarity instead of cosine
    $vecMode = $seedVec !== null;
    // binds only ever contain placeholders the branch REALLY references
    // (pdo_pgsql native prepares reject unused named markers, HY093)
    $bind = [':sid' => $seed['id']];
    if ($vecMode) { $bind[':vec'] = $seedVec; } else { $bind[':stitle'] = $seed['title']; }
    $scoreExpr = $vecMode
        ? '(1 - (d.embedding <=> :vec::vector))'
        : 'word_similarity(:stitle, d.title)';
    $orderExpr = $vecMode
        ? 'd.embedding <=> :vec::vector'
        : 'related_score DESC';

    if ($mode === 'siblings') {
        $frag = 'd.id <> :sid';
        if (($seed['dataset_id'] ?? '') !== '') {
            $frag .= ' AND d.dataset_id = :sds';
            $bind[':sds'] = $seed['dataset_id'];
        } else {
            $frag .= " AND d.portal = :sp AND d.package = :spk"
                . " AND (d.dataset_id IS NULL OR d.dataset_id = '')";
            $bind[':sp'] = $seed['portal'];
            $bind[':spk'] = $seed['package'];
        }
        $extra = searchFilterFrag($F, 'x', $bind);
        if ($extra !== '') $frag .= ' AND ' . $extra;
        $sql = 'SELECT ' . SEARCH_ROW_COLUMNS . ', ' . searchDupCountExpr() . ' AS dup_count,'
            . ' ' . $scoreExpr . ' AS related_score'
            . ' FROM datasets d LEFT JOIN licenses l ON l.id = d.license_id'
            . ' WHERE ' . $frag . ' ORDER BY ' . $orderExpr . ' LIMIT :rows';
    } elseif ($mode === 'similar') {
        // embeddings required (score IS the similarity); own dataset and own
        // duplicate group excluded — copies are the equivalents business
        $bind[':sdup'] = $seed['dup_group_id'];
        $frag = 'd.id <> :sid AND d.embedding IS NOT NULL';
        if (($seed['dataset_id'] ?? '') !== '') { $frag .= ' AND d.dataset_id IS DISTINCT FROM :sds'; $bind[':sds'] = $seed['dataset_id']; }
        $frag .= ' AND (d.dup_group_id IS NULL OR (d.dup_group_id IS DISTINCT FROM :sdup))';
        $frag .= $vecMode
            ? ' AND (1 - (d.embedding <=> :vec::vector)) >= :minsim'
            : ' AND word_similarity(:stitle, d.title) >= :minsim';
        $bind[':minsim'] = $minSim;
        $extra = searchFilterFrag($F, 'x', $bind);
        if ($extra !== '') $frag .= ' AND ' . $extra;
        $sql = 'SELECT ' . SEARCH_ROW_COLUMNS . ', ' . searchDupCountExpr() . ' AS dup_count,'
            . ' ' . $scoreExpr . ' AS related_score'
            . ' FROM datasets d LEFT JOIN licenses l ON l.id = d.license_id'
            . ' WHERE ' . $frag . ' ORDER BY ' . $orderExpr . ' LIMIT :rows';
    } else {
        // ---- equivalents: copies first, then one best twin per portal+location
        $bind[':sds'] = $seed['dataset_id'] ?? '';
        $bind[':sp'] = $seed['portal'];
        $bind[':sloc'] = $seed['location'] ?? '';
        $bind[':twinsim'] = $twinSim;
        // the twins blend ALWAYS references :stitle (title trigram leg),
        // vecMode or not — bind it even though sibling/similar only use it
        // in the fallback path
        if (!array_key_exists(':stitle', $bind)) $bind[':stitle'] = $seed['title'];
        $fragA = (($seed['dup_group_id'] ?? null) !== null)
            ? 'd.dup_group_id = :sdup AND d.id <> :sid'
            : 'false'; // seed sits in no dup group: no exact copies
        $fragB = 'd.id <> :sid'
            . " AND ((:sds = '') OR d.dataset_id IS DISTINCT FROM NULLIF(:sds, ''))";
        if (($seed['dup_group_id'] ?? null) !== null) {
            $fragA = 'd.dup_group_id = :sdup AND d.id <> :sid';
            $bind[':sdup'] = $seed['dup_group_id'];
            $fragB .= ' AND (d.dup_group_id IS NULL OR d.dup_group_id IS DISTINCT FROM :sdup)';
        }
        $fragB .= " AND (d.portal <> :sp OR COALESCE(d.location, '') <> :sloc)"
            . ' AND word_similarity(:stitle, d.title) >= :twinsim';
        $extra = searchFilterFrag($F, 'x', $bind);
        if ($extra !== '') { $fragA .= ' AND ' . $extra; $fragB .= ' AND ' . $extra; }
        // blend: 0.5 x title trigram similarity + 0.5 x vector similarity to
        // the seed (:stitle/:vec repeat across the two CTEs and the twin
        // window — the driver maps repeats to one slot, proven 2026-12-16 on
        // the deployment PDO with native prepares); NULL vec contributions
        // collapse to 0 (defensive; corpus fully embedded)
        $blend = 'COALESCE(0.5 * word_similarity(:stitle, d.title), 0)'
            . ' + COALESCE(0.5 * (1 - (d.embedding <=> ' . ($vecMode ? ':vec::vector' : 'NULL') . ')), 0)';
        $sql = 'WITH copies AS (SELECT 1 AS kind, ' . SEARCH_ROW_COLUMNS . ', '
            . searchDupCountExpr() . ' AS dup_count, ' . $blend . ' AS blend,'
            . ' NULL::bigint AS rnk'
            . ' FROM datasets d LEFT JOIN licenses l ON l.id = d.license_id WHERE ' . $fragA . '),'
            . ' twins AS (SELECT 2 AS kind, ' . SEARCH_ROW_COLUMNS . ', '
            . searchDupCountExpr() . ' AS dup_count, ' . $blend . ' AS blend,'
            . " row_number() OVER (PARTITION BY d.portal, COALESCE(d.location, '') ORDER BY $blend DESC NULLS LAST) AS rnk"
            . ' FROM datasets d LEFT JOIN licenses l ON l.id = d.license_id WHERE ' . $fragB . ')'
            . ' SELECT f.*, f.blend AS related_score FROM ('
            . ' SELECT * FROM copies'
            . ' UNION ALL SELECT * FROM twins WHERE rnk = 1'
            . ') f'
            . ' ORDER BY f.kind ASC, f.blend DESC NULLS LAST'
            . ' LIMIT :rows';
    }
    $stmt = $pdo->prepare($sql);
    foreach ($bind as $ph => $v) $stmt->bindValue($ph, $v ?? null, PDO::PARAM_STR);
    $stmt->bindValue(':rows', $rows, PDO::PARAM_INT);
    $stmt->execute();
    return $stmt->fetchAll(PDO::FETCH_ASSOC);
}
