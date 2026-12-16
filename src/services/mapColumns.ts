import chroma from "chroma-js";

// map column helpers (change pointmap-columns): pure derivations used by
// the PointMap node — property keys of a FeatureCollection, the config
// option rebuild, the colour scale domain strategy (chroma) and the popup
// text builder. Kept Leaflet-free so they are unit-testable in jsdom.

export const NONE = "-"; // select entry = feature off
export const NEUTRAL_FILL = "#e8e8e8";
export const NEUTRAL_STROKE = "#999999";

/** union of property keys across features, first-seen order */
export function propertyKeys(features: any[]): string[] {
  const keys: string[] = [];
  for (const f of features) {
    for (const k of Object.keys(f?.properties ?? {})) {
      if (!keys.includes(k)) keys.push(k);
    }
  }
  return keys;
}

/** the select list for one column option: [none-entry, ...keys] */
export function optionValues(keys: string[]): string[] {
  return [NONE, ...keys];
}

/**
 * Rebuild the four column options (color, text1..3) for a new key set:
 * the FULL option records come back — value lists follow the new keys,
 * still-valid selections survive (the restoreCurrents selective rule,
 * applied inline). Callers spread these over the stored options.
 */
export function rebuildOptions(
  options: Array<Record<string, any>>,
  keys: string[]
): Array<Record<string, any>> {
  const values = optionValues(keys);
  const stored: Record<string, unknown> = {};
  for (const o of options) stored[o.id] = o.current;
  return ["color", "text1", "text2", "text3"].map((id) => {
    const prev = stored[id];
    const current =
      typeof prev === "string" && prev !== "" && values.includes(prev)
        ? prev
        : NONE;
    return { id, current, value: [...values] };
  });
}

export type ColourStrategy =
  | { mode: "numeric"; scale: chroma.Scale; min: number; max: number }
  | { mode: "category"; scale: chroma.Scale }
  | { mode: "index"; scale: chroma.Scale };

/**
 * The chroma strategy for the polygon colouring:
 * - colour column unset → index scale (legacy parity: red→blue over
 *   the feature position)
 * - numeric-dominant column → domain [min, max] of the numeric values
 * - otherwise → categorical domain over the sorted distinct values
 */
export function colourStrategy(
  features: any[],
  colourColumn: string | null,
  indexScale: chroma.Scale
): ColourStrategy {
  if (!colourColumn) {
    return { mode: "index", scale: indexScale };
  }
  const raw = features.map((f) => f?.properties?.[colourColumn]);
  const nums = raw.filter((v) => v !== null && v !== undefined && v !== "")
    .map((v) => Number(v))
    .filter((v) => Number.isFinite(v));
  const nonEmpty = raw.filter((v) => v !== null && v !== undefined && v !== "");
  const numericDominant = nonEmpty.length > 0 && nums.length === nonEmpty.length;
  if (numericDominant && nums.length >= 2 && Math.max(...nums) > Math.min(...nums)) {
    const min = Math.min(...nums);
    const max = Math.max(...nums);
    return {
      mode: "numeric",
      scale: chroma.scale(["#ff0000", "#0000ff"]).domain([min, Math.max(min + 1e-9, max)]),
      min,
      max,
    };
  }
  const cats = Array.from(new Set(nonEmpty.map((v) => String(v)))).sort();
  if (cats.length >= 2) {
    return {
      mode: "category",
      // runtime chroma supports categorical domains; the typings are number-only
      scale: (chroma.scale(["#ff0000", "#0000ff"]).domain as any)(cats),
    };
  }
  // single-valued column: nothing to differentiate — index parity
  return { mode: "index", scale: indexScale };
}

/** stroke/fill pair for a feature under the derived strategy */
export function colourFor(
  strategy: ColourStrategy,
  feature: any,
  colourColumn?: string | null
): { stroke: string; fill: string } {
  const props = feature?.properties ?? {};
  if (strategy.mode === "index") {
    const idx = typeof props.__dcIdx === "number" ? props.__dcIdx : 0;
    const col = (strategy.scale as any)(idx);
    return {
      stroke: String(col.css()),
      fill: String(col.alpha(0.15).css()),
    };
  }
  const v = props[colourColumn ?? ""];
  if (v === null || v === undefined || v === "") {
    return { stroke: NEUTRAL_STROKE, fill: NEUTRAL_FILL }; // missing value
  }
  try {
    if (strategy.mode === "numeric") {
      const n = Number(v);
      if (!Number.isFinite(n)) return { stroke: NEUTRAL_STROKE, fill: NEUTRAL_FILL };
      return {
        stroke: strategy.scale(n).css(),
        fill: strategy.scale(n).alpha(0.15).css(),
      };
    }
    const col = (strategy.scale as any)(String(v)) as any;
    return {
      stroke: String(col.css()),
      fill: String(col.alpha(0.15).css()),
    };
  } catch {
    return { stroke: NEUTRAL_STROKE, fill: NEUTRAL_FILL };
  }
}

/**
 * Popup text for one feature: the selected (non-empty) columns as
 * `key: value` lines; the legacy fallbacks when nothing is selected.
 * `colourColumn` (polygons) appends the colour value line after the text.
 */
export function popupText(
  properties: Record<string, unknown> | undefined,
  textColumns: string[],
  colourColumn: string | null | undefined
): string | null {
  const props = properties ?? {};
  const lines = textColumns
    .filter((c) => c && c !== NONE)
    .map((c) => `${c}: ${props[c] ?? ""}`);
  if (lines.length === 0) {
    // legacy fallbacks (parity)
    const legacy = props.popupContent ?? props.NAME ?? props.name ?? null;
    return legacy === null || legacy === undefined || legacy === ""
      ? null
      : String(legacy);
  }
  if (colourColumn && colourColumn !== NONE) {
    lines.push(`${colourColumn}: ${props[colourColumn] ?? ""}`);
  }
  return lines.join("<br>");
}

// ------------------------------------------------------------ view fitting
// bounding box over the rendered features (owner request 2026-12-16, live
// session: the map defaulted to Karlsruhe while POIs can be anywhere) —
// pure so the node test can assert the box without a leaflet map
export interface LatLonBox {
  south: number;
  west: number;
  north: number;
  east: number;
}

// deep-flatten GeoJSON geometry coordinates into [lon, lat] pairs (covers
// Point, Multi*, LineString, Polygons and their rings)
function* lonLatPairs(v: unknown): Generator<[number, number]> {
  if (!Array.isArray(v)) return;
  const [a, b] = v;
  if (typeof a === "number" && typeof b === "number" && v.length >= 2) {
    yield [a, b];
    return;
  }
  for (const child of v) yield* lonLatPairs(child);
}

export function featureBounds(features: any[]): LatLonBox | null {
  let box: LatLonBox | null = null;
  for (const f of features ?? []) {
    for (const [lon, lat] of lonLatPairs(f?.geometry?.coordinates)) {
      if (!Number.isFinite(lon) || !Number.isFinite(lat)) continue;
      if (box === null) {
        box = { south: lat, west: lon, north: lat, east: lon };
      } else {
        if (lat < box.south) box.south = lat;
        if (lat > box.north) box.north = lat;
        if (lon < box.west) box.west = lon;
        if (lon > box.east) box.east = lon;
      }
    }
  }
  return box;
}
