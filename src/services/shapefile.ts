// shapefile.ts (add-geo-advanced-loaders): in-house reader for zipped
// ESRI shapefile archives — jszip extraction (no new dependency),
// binary .shp/.shx geometry parsing (point/polyline/polygon kinds; Z/M
// components tolerated and dropped), .dbf dBASE attribute reading,
// .prj passthrough as the published CRS. Houses style: honest failures
// (naming the missing/broken member) instead of partial publishes.

import JSZip from "jszip";
import { decodeText } from "@/services/textDecode";

export interface ShapeZipResult {
  collection: Record<string, unknown>;
}

function reader(dv: DataView): { i32le: (o: number) => number; f64le: (o: number) => number; i32be: (o: number) => number } {
  return {
    i32le: (o: number) => dv.getInt32(o, true),
    f64le: (o: number) => dv.getFloat64(o, true),
    i32be: (o: number) => dv.getInt32(o, false),
  };
}

function readPoints(dv: DataView, base: number, count: number): number[][] {
  const r = reader(dv);
  const pts: number[][] = [];
  for (let i = 0; i < count; i++) {
    pts.push([r.f64le(base + i * 16), r.f64le(base + i * 16 + 8)]);
  }
  return pts;
}

// ring orientation/shell-hole semantics stay untouched — the source
// coordinates (and their order) is published verbatim (spec: source CRS)
function readParts(dv: DataView, base: number, numParts: number, numPoints: number): number[][][] {
  const r = reader(dv);
  let pos = base;
  const parts: number[] = [];
  for (let i = 0; i < numParts; i++) {
    parts.push(r.i32le(pos));
    pos += 4;
  }
  const points = readPoints(dv, pos, numPoints);
  const rings: number[][][] = [];
  for (let p = 0; p < numParts; p++) {
    const from = parts[p];
    const to = p + 1 < numParts ? parts[p + 1] : numPoints;
    rings.push(points.slice(from, to));
  }
  return rings;
}

// shape -> GeoJSON geometry (codes beyond the supported set throw — the
// loader answers the captured warning; spec: no partial publish)
function shapeToGeometry(type: number, dv: DataView, dataBase: number): Record<string, unknown> {
  const r = reader(dv);
  switch (type) {
    case 0:
      return { type: "Polygon", coordinates: [] };
    case 1:
    case 11:
    case 21: {
      const pt = readPoints(dv, dataBase, 1)[0];
      return { type: "Point", coordinates: pt };
    }
    case 8: {
      // dataBase = first byte AFTER the type field in every branch
      const numPoints = r.i32le(dataBase + 32);
      return { type: "MultiPoint", coordinates: readPoints(dv, dataBase + 36, numPoints) };
    }
    case 3:
    case 13:
    case 23: {
      const numParts = r.i32le(dataBase + 32);
      const numPoints = r.i32le(dataBase + 36);
      const rings = readParts(dv, dataBase + 40, numParts, numPoints);
      return numParts === 1
        ? { type: "LineString", coordinates: rings[0] }
        : { type: "MultiLineString", coordinates: rings };
    }
    case 5:
    case 15:
    case 25: {
      const numParts = r.i32le(dataBase + 32);
      const numPoints = r.i32le(dataBase + 36);
      const rings = readParts(dv, dataBase + 40, numParts, numPoints);
      return numParts === 1
        ? { type: "Polygon", coordinates: rings }
        : { type: "MultiPolygon", coordinates: [rings] };
    }
    default:
      throw new Error("unsupported shape type code " + type);
  }
}

// dBASE III/V attribute reader: field descriptor table + fixed-size
// records; values trim; deleted records (0x2a) skip; C as string,
// N/F numeric, D date passthrough, L logical
function readDbf(bytes: Uint8Array): Record<string, unknown>[] {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const recordCount = dv.getInt32(4, true);
  const headerSize = dv.getUint16(8, true);
  const recordSize = dv.getUint16(10, true);
  const fields: Array<{ name: string; type: string; len: number; off: number }> = [];
  let off = 32;
  while (bytes[off] !== 0x0d && off < headerSize - 1) {
    const name = decodeText(bytes.slice(off, off + 11)).split("\0")[0].trim();
    fields.push({ name, type: String.fromCharCode(bytes[off + 11]), len: bytes[off + 16], off: 0 });
    off += 32;
  }
  let rec = headerSize;
  let cursor = 1;
  for (const f of fields) {
    f.off = cursor;
    cursor += f.len;
  }
  const out: Record<string, unknown>[] = [];
  for (let i = 0; i < recordCount && rec + recordSize <= bytes.byteLength + 1; i++, rec += recordSize) {
    if (rec >= bytes.byteLength || bytes[rec] === 0x1a) break;
    if (bytes[rec] === 0x2a) continue; // deleted record
    const recBytes = bytes.slice(rec + 1, rec + recordSize);
    const props: Record<string, unknown> = {};
    for (const f of fields) {
      const raw = recBytes.slice(f.off - 1, f.off - 1 + f.len);
      const text = decodeText(raw).trim();
      if (f.type === "N" || f.type === "F") props[f.name] = text !== "" ? Number(text) : null;
      else props[f.name] = text;
    }
    out.push(props);
  }
  return out;
}

export async function shapeZipToGeoJSON(data: ArrayBuffer): Promise<Record<string, unknown>> {
  const bytes = new Uint8Array(data);
  const zip = await JSZip.loadAsync(bytes);
  const members = Object.keys(zip.files).filter((m) => !zip.files[m].dir);
  const lower = members.map((m) => m.toLowerCase());
  const shpIdx = lower.findIndex((m) => m.endsWith(".shp"));
  if (shpIdx === -1) throw new Error("archive contains no .shp member");
  const shpName = members[shpIdx];
  const stem = shpName.toLowerCase().replace(/\.shp$/, "");
  const need = (ext: string): string | null => {
    const i = lower.findIndex((m) => m === stem + ext || m === stem + ext + "x");
    return i >= 0 ? members[i] : lower.findIndex((m) => m.endsWith(ext)) >= 0 ? members[lower.findIndex((m) => m.endsWith(ext))] : null;
  };
  const shxName = need(".shx");
  if (!shxName) throw new Error("archive contains no .shx member for " + shpName);
  const dbfName = need(".dbf");
  const prjName = members.find((m) => m.toLowerCase().endsWith(".prj")) ?? null;

  const shpBytes = new Uint8Array(await zip.files[shpName].async("arraybuffer"));
  const shxBytes = new Uint8Array(await zip.files[shxName].async("arraybuffer"));
  const shxDv = new DataView(shxBytes.buffer, shxBytes.byteOffset, shxBytes.byteLength);
  const shapeCount = shxDv.getInt32(24, false); // file length in 16-bit words, BE
  const shxDvEnd = shapeCount * 2;
  const shpDv = new DataView(shpBytes.buffer, shpBytes.byteOffset, shpBytes.byteLength);
  const shpType = shpDv.getInt32(32, true);
  const props = dbfName ? readDbf(new Uint8Array(await zip.files[dbfName].async("arraybuffer"))) : [];

  const features: Array<Record<string, unknown>> = [];
  let shxPos = 100;
  while (shxPos + 8 <= shxDvEnd && shxPos + 8 <= shxBytes.byteLength) {
    const contentWords = shxDv.getInt32(shxPos + 4, false);
    const dataOffset = shxDv.getInt32(shxPos, false) * 2;
    shxPos += 8;
    if (dataOffset + 4 > shpBytes.byteLength) break;
    // the .shx offset points at the .shp RECORD HEADER (number BE + length
    // BE = 8 bytes); the shape type rides the payload start (LE)
    const shpType = shpDv.getInt32(dataOffset + 8, true);
    if (shpType === 0) {
      features.push({ type: "Feature", properties: props[features.length] ?? {}, geometry: null });
      continue;
    }
    let geometry: Record<string, unknown>;
    try {
      geometry = shapeToGeometry(shpType, shpDv, dataOffset + 12);
    } catch (e) {
      throw new Error(
        ".shp parse failed at record " + features.length + ": " + (e instanceof Error ? e.message : String(e))
      );
    }
    features.push({ type: "Feature", properties: props[features.length] ?? {}, geometry });
  }
  if (features.length === 0) throw new Error("no shapes parsed from " + shpName);
  const collection: Record<string, unknown> = { type: "FeatureCollection", features };
  if (prjName) {
    const prj = decodeText(new Uint8Array(await zip.files[prjName].async("arraybuffer")));
    if (prj.trim() !== "") collection["crs"] = { type: "name", properties: { name: prj.trim() } };
  }
  void shpType; // header type is advisory; record types rule
  return collection;
}
