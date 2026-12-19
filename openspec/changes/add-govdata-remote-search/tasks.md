# Tasks — add-govdata-remote-search

## 1. Routing

- [x] 1.1 `datasets.template.json`: govdata `api` → absolute
      `https://ckan.govdata.de/api/3/action`; respect CRLF; keep ka-tp path
      form untouched
- [x] 1.2 `agentTools.ts` portal-URL resolution: absolute `api` used
      verbatim, path form joined as before; unit test both branches

## 2. Live search surface

- [x] 2.1 Extends the `where:"portal"` branch: res_format/groups/
      organization facet filters (label→URI map for res_format), facet
      request via encoded `facet.field`, sort options, `start` paging,
      rows clamp kept
- [x] 2.2 Result mapping: downloadable-resource url (download_url →
      access_url), format label, license, dataset_id, top group label;
      `search:"portal-live"` + `total`; null-safe fields
- [x] 2.3 Explicit failure: timeout + `success:false` + non-JSON → error
      with cause, no DB fallback, no silent empties
- [x] 2.4 Client-side bbox filter: parse `spatial` GeoJSON (Point/Polygon/
      MultiPolygon/Feature wrappers) → geometry bbox → local intersection
      over a bounded page set (default 5 pages × 25); records without
      spatial excluded; hit count = local count; page-bound note in the
      answer; unit tests with the recorded fahrrad fixture (Baltic bbox
      keeps zero hits, Karlsruhe bbox keeps only intersecting records)

## 3. UI wiring

- [x] 3.1 Live-govdata scope entry + facet chips rendering from the facet
      response (searchFilters chip store); DB scope untouched
- [x] 3.2 Hit-count display for the live scope ("N Treffer (live)")

## 4. Verification

- [x] 4.1 Unit: fixture-mapped results; absolute/path routing; label→URI
      (run-pure-jest.sh)
- [x] 4.2 Live smoke: "fahrrad" + CSV facet (count 16), sort newest,
      paging, package_show by id
- [x] 4.3 Browser smoke: DB scope unchanged, live scope works, no console
      errors; `tsc --noEmit` = 0 before commit
- [x] 4.4 Screenshots of both scopes for the review (no pushes — user
      pushes themselves)

## 5. Docs + trace

- [x] 5.1 README/agent-assistant spec note: live-govdata search beside the
      DB search; deployment template note for absolute `api`
- [x] 5.2 Commit on topic branch (from main); archive after final
      verification (`openspec archive add-govdata-remote-search -y`)
