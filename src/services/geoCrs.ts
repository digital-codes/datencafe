// shared CRS helpers (change geo-bridge-nodes) — extracted from LoadGeo so
// geoCreate can reuse the same proj4 mappings; proj4 is a direct dependency

import proj4 from "proj4";

// EPSG:25832 is frequently used in Germany (UTM zone 32N, GRS80)
const EPSG25832 = "+proj=utm +zone=32 +ellps=GRS80 +units=m +no_defs";
// EPSG:3857 is the web-mercartor default (OpenLayers/Leaflet tiles)
const EPSG3857 = "+proj=merc +a=6378137 +b=6378137 +lat_ts=0 +lon_0=0 +x_0=0 +y_0=0 +k=1 +units=m +no_defs";
// EPSG:4326 is WGS84, default for Leaflet
const EPSG4326 = "+proj=longlat +datum=WGS84 +no_defs";

export const CRS_DEFS: Record<string, string> = {
  "EPSG:4326": EPSG4326,
  "EPSG:25832": EPSG25832,
  "EPSG:3857": EPSG3857,
};

// [lon, lat] in WGS84
export type LonLat = [number, number];

/**
 * Transform one coordinate pair from the named CRS into WGS84 (lon, lat).
 * Unknown or missing CRS falls back to identity (used as-is) — callers that
 * need strictness validate the CRS before calling.
 */
export function toWGS84(x: number, y: number, crs?: string): LonLat {
  const key = (crs ?? "").toUpperCase().trim();
  if (!key || key === "EPSG:4326") {
    return [x, y];
  }
  const def = CRS_DEFS[key];
  if (!def) {
    return [x, y];
  }
  return proj4(def, EPSG4326, [x, y]) as LonLat;
}
