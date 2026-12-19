# Class inventory — nodeTypes.json ↔ src/classes ↔ popovers

Working note for `add-node-function-descriptions` (task 1.1). Source of the
facts: full read of every class file + popover plumbing (WorkFlow.vue
`configNode`, `designOps.configureNode`).

## Implemented classes (30) — catalog id → class → popover

| catalog id | class file | pop | options (id list) |
|---|---|---|---|
| loadcsv | LoadCsv.ts | value | url, license, attribution |
| loadjson | LoadJson.ts | value | url, license, attribution |
| loadtext | LoadText.ts | value | url, license, attribution |
| loadexcel | LoadExcel.ts | value (+`prepareOptions` sheet→select upgrades) | url, sheet, license, attribution |
| loadgeo | LoadGeo.ts | value | url, license, attribution |
| geocreate | GeoCreate.ts | mixed | lat, lon, crs |
| gpcopy | GpCopy.ts | none (configless) | — |
| gpmerge | GpMerge.ts | mixed | mode (merge/overwrite) |
| datainfo | DataInfo.ts | value | fillna ("FILL", number 0/1) |
| tableplot | TablePlot.ts | none | — |
| wordcloud | WordCloud.ts | none | — |
| lineplot | LinePlot.ts | mixed | xaxis (default LAST col) |
| barplot | BarPlot.ts | mixed | stacked (0/1, default 0), xaxis (LAST) |
| scatterplot | ScatterPlot.ts | mixed | xaxis (LAST) |
| histoplot | HistoPlot.ts | mixed | xaxis (LAST, numeric fallback) — NO bins option |
| linregress | LinRegress.ts | mixed | xaxis (LAST), yaxis (FIRST, numeric fallback y≠x) |
| kmeanscluster | KmeansCluster.ts | mixed | xaxis (LAST), yaxis (FIRST), clusters k 2–5 default 3 |
| pointmap | PointMap.ts | mixed | color, text1, text2, text3 (NONE="-") |
| addrows | AddRows.ts | none | — |
| addcols | AddCols.ts | mixed | per column: Ignore/Only-A/Only-B/Append (suffixed cols _A/_B) |
| renamecols | RenameCols.ts | mixed | per column free text (empty = drop) |
| joindata | JoinData.ts | mixed | mode (inner/outer/left), per A-column Ignore/First/Second |
| grpitems | GrpItems.ts | mixed | group (default FIRST col) |
| aggvalues | AggValues.ts | mixed | fillna (0/Backfill/Forwardfill), per column Group/Ignore/Sum/Count/Min/Max/Mean/Median (numeric) or Group/Ignore (text) |
| bagofwords | BagOfWords.ts | mixed | textcol (default FIRST col) |
| selrows | SelRows.ts | mixed | mode (6 ops), columns, filter (port-B list or distinct) |
| selvalues | SelValues.ts | mixed | columns (FIRST default) |
| dfmath | DfMath.ts | mixed | 3 lines × (lineN_col, lineN_col2, lineN_op, lineN_scalar, lineN_conv, lineN_target) |
| randomgen | RandomGen.ts | value | cols(1–5), text(0–1), rows(1–30), period(1–60s), run(0/1) |
| realtime | RealTime.ts | value | device, pwd, endpoint, run |

## Not implemented (14) — no `function` field

choromap, scatter, treemap, histo, selcell, selcols, scalarmath, group, pool,
correlate, number, text, loop, counter (`implemented: false`, placeholder
info texts). TS stub files exist for ScalarMath.ts, SelCell.ts, SelCols.ts
(and SetValue.ts — **no catalog entry at all**, unreachable) but none is
wired into the NodeFactory catalog.

## Code observations (no action in this change; owner review material)

- randomgen catalog info claims a "(seed option)" — none exists.
- kmeanscluster info claims "adds a cluster label column" — nothing is
  published/consumed; the per-cluster frame is discarded.
- histoplot info claims a "column" option and a "bins" option — actual:
  `xaxis` (numeric fallback) and automatic Freedman–Diaconis binning (≤50).
- LoadGeo.ts:130 validity check is inverted (`!(includes("type")) &&
  data.type == "FeatureCollection"`) — the alert is unreachable for JSON with
  `type`; missing `type` throws instead.
- Loaders double-emit the manual-bridge IFRAME signal on failure (string
  payload after fetchFile's `{id,url}` payload).
- LoadExcel upload FileReader has no `onerror` (read error never resolves).
- RealTime keeps shared STATIC rows/keys buffers — instances share/clear
  each other's streams.
- DataInfo writes the configured number into `.value` (not `.current`) and
  any non-"0" bit triggers the same zero-fill.
- LoadJson upload accepts .geojson without the FeatureCollection refusal
  (refusal only on the URL path).
