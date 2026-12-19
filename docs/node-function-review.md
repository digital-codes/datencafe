# Node function descriptions — expressibility review

Review companion to OpenSpec change `add-node-function-descriptions`.
Every implemented node class in `src/assets/nodes/nodeTypes.json` carries an
English `function` field describing its implementation in an operational
pandas-like / SQL-like / NumPy-like style. This document records which classes
that style covers honestly and which do not fit without distortion, so the
owner can review the wording.

Classification per class: **SQL/pandas** (relational/dataframe equivalence),
**NumPy** (numeric fitting/computation notation), **plot/render/stream** (an
operational render description — the function text is still faithful, the
notation is simply not dataframe math). Classes marked **flagged** cannot be
fully captured by ANY compact notation; their `function` text covers the
observable contract and the residual behaviour is listed below.

## Fully described in the operational style (no review needed)

| class | style | note |
|---|---|---|
| loadcsv | SQL/pandas (load path) | delimiter sniffing, numeric coercion, all-empty-row drop |
| loadjson | SQL/pandas (load path) | FeatureCollection refusal on the URL path |
| loadtext | SQL/pandas (load path) | strict UTF-8 → windows-1252 fallback, `line` column |
| loadexcel | SQL/pandas (load path) | sheet select upgrade via `prepareOptions`, xlsxreader strip semantics |
| loadgeo | SQL/pandas (load path) | 1000-feature cap, EPSG:25832 → WGS84 transform |
| datainfo | pandas (`describe`) | exact row order incl. 10/25/75/90 % quantiles |
| renamecols | SQL (`ALTER TABLE`) | empty target = DROP |
| addrows | SQL (`UNION ALL`) | A rows first, then B |
| addcols | pandas (row-i alignment) | Ignore/Only-A/Only-B/Append, no literals |
| joindata | SQL (`JOIN … ON`) | inner/left/outer, First/Second key roles |
| grpitems | SQL (`SELECT DISTINCT`) | single column, no aggregation |
| aggvalues | SQL (`GROUP BY` + AGG) | per-column roles, fillna semantics, empty output without Group |
| selrows | SQL (`WHERE`) | 6 operators, dtype coercion, optional distinct list |
| selvalues | SQL (`SELECT DISTINCT`) | publish-after-configure contract |
| bagofwords | pandas (value_counts) | corpus join, unicode tokenizer, optional stopword port |
| dfmath | pandas (assign/astype) | 3 operation lines, results land in own columns |
| geocreate | pandas (row pairing) + proj4 | lat/lon from port B only when both ports carry data |
| gpcopy | pandas (explode properties) | index column `feature` |
| gpmerge | pandas (positional merge) | merge = feature props win, overwrite = replace |
| linregress | NumPy (OLS, `np.polyfit`-equivalent) | x=last, y=first, y≠x fallback, own scatter |
| kmeanscluster | NumPy (k-means, k random init, 10 iterations) | draw-only, nothing published |
| histoplot | NumPy (binned counts) | Freedman–Diaconis ≤ 50 bins, no bins option |
| randomgen | NumPy (random streams) | table is REPLACED per tick, no seed |
| tableplot | render | raw HTML table, 3-decimal numerics |
| lineplot / barplot / scatterplot | render (echarts) | series-per-non-xaxis-column rule |
| wordcloud | render (wordcloud2.js) | word+count pick, weight^0.6 scaling |

## Flagged for owner review

### realtime
- **Why flagged**: it is a live WebSocket subscription, not a dataframe
  operation. The `function` text captures the observable contract (subscribe
  via device/endpoint/run; every message appends a row + `timestamp`; the
  column set is the intersection of all message keys; output grows until
  run=0). It cannot express that the implementation keeps rows/keys in
  SHARED STATIC state — two realtime nodes in one design stream into and
  clear each other's buffers. Owner decision (2026-12-19): leave as is —
  RealTime depends on the server implementation (observation 7).

### pointmap
- **Why flagged**: interaction lives outside data math — raster tiles, Leaflet
  popups, per-collection `fitBounds` re-centring, multipolygon truncation
  alerts. The `function` text names the colour strategy (index / numeric
  min-max / categorical) and the popup fallback chain
  (text1-3 → popupContent → NAME → name), but the map's look-and-feel details
  stay out of the one-paragraph form. Options `color.text1-3` are optional;
  the map self-configures.

## Code observations surfaced while verifying the texts

(Owner review 2026-12-19; the recorded **Solution**s were implemented in
OpenSpec change `apply-node-review-fixes`. Status per observation:
[FIXED] = implemented in code, [INFO-TEXT] = catalog claim corrected,
[NO-OP] = owner decision to leave as is.)

1. `randomgen` catalog info claims a "(seed option)" — no such option exists. [FIXED: INFO-TEXT]
   - **Solution** (owner): remove seed option.
2. `kmeanscluster` info claims it "adds a cluster label column" — nothing is [FIXED: INFO-TEXT]
   published; the node is draw-only.
   - **Solution** (owner): remove claim.
3. `histoplot` info mentions a "column" option and a "bins" option — actual [FIXED: INFO-TEXT]
   option is `xaxis` (with numeric fallback) and binning is automatic.
   - **Solution** (owner): remove mention.
4. `LoadGeo.ts:130` validity check is inverted; the "No Geo Feature [FIXED]
   Collection" alert is unreachable, a missing `type` throws instead.
   - **Solution** (owner): convert to standard error handling.
5. Loader failure paths double-emit the manual-bridge IFRAME signal (bare url [FIXED]
   string after fetchFile's `{id, url}` payload).
   - **Solution** (owner): it currently does not work at all. Fix the
     duplicate signal and insert correct id and url values; make sure the
     download is actually clicked AND a hint is displayed to use the upload
     feature on the node with the suggested file id.
6. `LoadExcel` upload `FileReader` has no `onerror` — a read error never [FIXED]
   resolves.
   - **Solution** (owner): add error handler.
7. `RealTime` rows/keys are static and shared across instances. [NO-OP]
   - **Solution** (owner): leave as is — RealTime depends on the server
     implementation.
8. `DataInfo` writes the configured fill value into `.value` (not `.current`); [FIXED: fill-value semantics]
   any non-`0` bit triggers the same zero-fill.
   - **Solution** (owner): fix to take the actual non-0 value if given; fix
     target column. Owner clarification (2026-12-19): the configured value IS
     the value to fill in — a given 4 means empty cells are filled with 4.
9. `LoadJson` upload accepts `.geojson` without the URL path's [FIXED]
   FeatureCollection refusal.
   - **Solution** (owner): a `.geojson` type should be rejected immediately
     with the use-geojson-loader hint (as per format detection).
10. TS stubs `ScalarMath.ts` / `SelCell.ts` / `SelCols.ts` / `SetValue.ts` [FIXED: stubs deleted]
    exist but are not catalog entries (`SetValue` has no nodeTypes entry at
    all); the 14 `implemented: false` catalog classes carry no `function`.
    - **Solution** (owner): delete unused classes.
