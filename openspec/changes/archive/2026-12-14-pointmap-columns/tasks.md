# Tasks

## 1. Config plumbing

- [x] 1.1 `PointMap` gains `pop: "mixed"` with the four options (`color`, `text1..3`) — constructor defaults (value lists empty, current `""` = off) and the rebuild-on-key-set change path: extract property keys during the feature pre-pass, compare against the memoized key signature, rebuild + `restoreCurrents`, one-shot re-run guard like RenameCols.
- [x] 1.2 `msgOn`/`msgOff`/`configured` hygiene verified (class already has msgOn/msgOff; set `configured` when a config pass ran).

## 2. Rendering

- [x] 2.1 Popup builder helper (`popupText(properties)`): selected columns joined as readable text; polygon variant appends the colour column's value; legacy fallbacks when nothing selected (parity strings).
- [x] 2.2 Polygon colouring: value-domain chroma scale when `color` selected — numeric detect → `[min, max]` domain; categorical → sorted-distinct domain; missing/unconvertible → neutral grey; else the existing index-based scale.
- [x] 2.3 Point markers: popup from the builder (marker styling unchanged).

## 3. Verification

- [x] 3.1 Unit tests on the class against `public/data/test-points.geojson`-style fixtures: numeric colour column maps min/max to scale ends; categorical branch; missing-value grey; popup text with 3 columns; polygon colour value line; legacy fallback strings.
- [x] 3.2 Design-doc round trip: configured point map export/import restores `current`s (config carries in `DcNode.json` already) — extend an existing round-trip fixture or add one.
- [x] 3.3 `npm run typecheck && npm test` green; build emits; live check note: colour + popup on a real geojson session (owner).
