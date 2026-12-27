// tests for add-geo-advanced-loaders: in-house shapefile reader (point/
// polygon archives, dbf property join, prj passthrough, honest failure
// contract), WFS client (version-tolerant capabilities, GetFeature
// mapping, failure naming), loader vocabulary/mapping (shapezip,
// service=wfs) and the structured-only grouping of the standalone
// search.
import { describe, it, expect, beforeEach, vi } from "vitest";
import { createPinia, setActivePinia } from "pinia";
import JSZip from "jszip";

beforeEach(() => {
  setActivePinia(createPinia());
  vi.resetModules();
});

// ---- binary fixtures -----------------------------------------------------
const dv = (bytes: Uint8Array) =>
  new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

function buildShp(records: Array<{ type: number; write: (dv: DataView, at: number) => number }>): Uint8Array {
  const recordPayloads: Uint8Array[] = records.map((rec, i) => {
    const body = new Uint8Array(4096);
    const len = rec.write(dv(body), 8);
    dv(body).setInt32(0, i + 1, false); // record number BE
    dv(body).setInt32(4, len, false); // content length in 16-bit words BE
    return body.slice(0, 8 + len * 2);
  });
  const header = new Uint8Array(100);
  const hdr = dv(header);
  hdr.setInt32(0, 9994, false);
  hdr.setInt32(24, Math.ceil((100 + recordPayloads.reduce((s, r) => s + r.length, 0)) / 2), false);
  hdr.setInt32(28, 1000, true);
  hdr.setInt32(32, records[0]?.type ?? 0, true);
  const parts = [header, ...recordPayloads];
  const total = parts.reduce((s, p) => s + p.length, 0);
  const out = new Uint8Array(total);
  let pos = 0;
  for (const p of parts) {
    out.set(p, pos);
    pos += p.length;
  }
  return out;
}

const pointRecord = (x: number, y: number, type = 1) => ({
  type,
  write: (d: DataView, at: number) => {
    d.setInt32(at, type, true);
    d.setFloat64(at + 4, x, true);
    d.setFloat64(at + 12, y, true);
    return 10; // 20 bytes payload = 10 words
  },
});

const polygonRecord = (rings: number[][][], type = 5) => ({
  type,
  write: (d: DataView, at: number) => {
    d.setInt32(at, type, true);
    at += 4;
    at += 32; // bbox doubles skipped (values advisory)
    const numPoints = rings.reduce((s, r) => s + r.length, 0);
    d.setInt32(at, rings.length, true);
    d.setInt32(at + 4, numPoints, true);
    at += 8;
    let idx = 0;
    for (const r of rings) {
      d.setInt32(at, idx, true);
      at += 4;
      idx += r.length;
    }
    for (const r of rings) {
      for (const [x, y] of r) {
        d.setFloat64(at, x, true);
        d.setFloat64(at + 8, y, true);
        at += 16;
      }
    }
    return (at - 8 + 0) / 2; // payload words after the 8-byte record header
  },
});

function buildDbf(records: Array<Record<string, string | number>>): Uint8Array {
  const fields = [
    { name: "NAME", type: "C", len: 16 },
    { name: "COUNT", type: "N", len: 8, dec: 0 },
  ];
  const header = new Uint8Array(32 + fields.length * 32 + 1);
  const hd = dv(header);
  hd.setUint8(0, 3);
  hd.setInt32(4, records.length, true);
  let pos = 32;
  const offsets: Array<{ off: number; len: number }> = [];
  for (const f of fields) {
    const nameBytes = new TextEncoder().encode(f.name.padEnd(11, "\0"));
    header.set(nameBytes, pos);
    header[pos + 11] = f.type.charCodeAt(0);
    header[pos + 16] = f.len;
    offsets.push({ off: pos, len: f.len });
    pos += 32;
  }
  header[pos] = 0x0d;
  const headerSize = pos + 1;
  const recordSize = 1 + fields.reduce((s, f) => s + f.len, 0);
  hd.setInt32(8, headerSize, true);
  hd.setInt32(10, recordSize, true);
  const body = new Uint8Array(records.length * recordSize + 1);
  let ptr = 0;
  for (const r of records) {
    body[ptr++] = 0x20; // not deleted
    const cell = (name: string, v: string | number) => {
      const f = fields.find((x) => x.name === name)!;
      const text = String(v).padEnd(f.len, " ");
      body.set(new TextEncoder().encode(text), ptr);
      ptr += f.len;
    };
    cell("NAME", r.NAME as string);
    cell("COUNT", r.COUNT as number);
  }
  body[ptr++] = 0x1a;
  const out = new Uint8Array(headerSize + body.byteLength);
  out.set(header, 0);
  out.set(body, headerSize);
  return out;
}

async function buildArchive(files: Promise<Record<string, Uint8Array>> | Record<string, Uint8Array>): Promise<ArrayBuffer> {
  const zip = new JSZip();
  const map = await files;
  for (const [name, data] of Object.entries(map)) zip.file(name, data);
  return zip.generateAsync({ type: "arraybuffer" });
}

function buildShx(recordCount: number): Uint8Array {
  // 100-byte header + recordCount * 8-byte index entries; byte 24 = file
  // length in 16-bit words (BE) — the field the reader uses for the end
  const bytes = new Uint8Array(100 + recordCount * 8);
  const d = dv(bytes);
  d.setInt32(24, Math.ceil(bytes.byteLength / 2), false);
  let off = 100;
  for (let i = 0; i < recordCount; i++) {
    d.setInt32(off, (100 + i * 12) / 2, false); // record content offset (words)
    d.setInt32(off + 4, 10, false); // content length (words)
    off += 8;
  }
  return bytes;
}

async function pointArchive(withPrj = true) {
  return buildArchive({
    "stationen.shp": buildShp([pointRecord(8.4, 49.0), pointRecord(8.47, 49.01)]),
    "stationen.shx": buildShx(2),
    "stationen.dbf": buildDbf([
      { NAME: "Alpha", COUNT: 12 },
      { NAME: "Beta", COUNT: 7 },
    ]),
    ...(withPrj ? { "stationen.prj": new TextEncoder().encode('PROJCS["ETRS89 / UTM zone 32N",GEOGCS["ETRS89"],UNIT["metre"]]') } : {}),
  });
}

describe("shapefile reader", () => {
  it("publishes point features with dbf properties joined and the prj crs", async () => {
    const { shapeZipToGeoJSON } = await import("@/services/shapefile");
    const col = (await shapeZipToGeoJSON(await pointArchive())) as any;
    expect(col.type).toBe("FeatureCollection");
    expect(col.features.length).toBe(2);
    expect(col.features[0].geometry.type).toBe("Point");
    expect(col.features[0].geometry.coordinates).toEqual([8.4, 49.0]);
    expect(col.features[0].properties).toEqual({ NAME: "Alpha", COUNT: 12 });
    expect(col.features[1].properties).toEqual({ NAME: "Beta", COUNT: 7 });
    expect(String(col.crs?.properties?.name)).toContain("ETRS89");
  });

  it("handles polygon records (single + multi part)", async () => {
    const { shapeZipToGeoJSON } = await import("@/services/shapefile");
    const single = await shapeZipToGeoJSON(
      await buildArchive({
        "a.shp": buildShp([polygonRecord([[[0, 0], [0, 1], [1, 1], [0, 0]]])]),
        "a.shx": buildShx(1),
        "a.dbf": buildDbf([{ NAME: "S", COUNT: 1 }]),
      })
    ) as any;
    expect(single.features[0].geometry.type).toBe("Polygon");
    expect(single.features[0].geometry.coordinates[0][0]).toEqual([0, 0]);
    const multi = await shapeZipToGeoJSON(
      await buildArchive({
        "m.shp": buildShp([polygonRecord([[[0, 0], [0, 1], [1, 1], [0, 0]], [[5, 5], [5, 6], [6, 6], [5, 5]]])]),
        "m.shx": buildShx(1),
      })
    ) as any;
    expect(multi.features[0].geometry.type).toBe("MultiPolygon");
  });

  it("answers honestly on missing members and unsupported records", async () => {
    const { shapeZipToGeoJSON } = await import("@/services/shapefile");
    await expect(
      shapeZipToGeoJSON(await buildArchive({ "only.shp": buildShp([pointRecord(1, 2)]) }))
    ).rejects.toThrow(".shx");
    await expect(
      shapeZipToGeoJSON(await buildArchive({ "x.shp": new TextEncoder().encode("not a shapefile") }))
    ).rejects.toThrow();
  });
});

describe("wfs client", () => {
  const CAP_200 = `<?xml version="1.0"?><wfs:WFS_Capabilities xmlns:wfs="http://www.opengis.net/wfs/2.0"><wfs:FeatureTypeList><wfs:FeatureType><wfs:Name>ka:spielplaetze</wfs:Name><wfs:Title>Spielplaetze</wfs:Title></wfs:FeatureType><wfs:FeatureType><wfs:Name>ka:parkhaeuser</wfs:Name><wfs:Title>Parkhaeuser</wfs:Title></wfs:FeatureType></wfs:FeatureTypeList></wfs:WFS_Capabilities>`;
  const CAP_110 = `<?xml version="1.0"?><WFS_Capabilities xmlns="http://www.opengis.net/wfs"><FeatureTypeList><FeatureType><Name>stadt:baeume</Name><Title>Baeume</Title></FeatureType></FeatureTypeList></WFS_Capabilities>`;
  const FC = { type: "FeatureCollection", features: [{ type: "Feature", properties: { id: 1 }, geometry: { type: "Point", coordinates: [8.4, 49.0] } }], totalFeatures: 1 };

  function stubFetch(identity: string) {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: unknown) => {
        const u = String(url);
        const body =
          u.includes("request=GetCapabilities")
            ? identity === "110" ? CAP_110 : CAP_200
            : JSON.stringify(FC);
        const b = new TextEncoder().encode(body);
        return {
          ok: true, status: 200,
          headers: new Headers({ "content-type": "text/xml" }),
          json: async () => JSON.parse(body),
          text: async () => body,
          arrayBuffer: async () => b.slice().buffer,
        };
      })
    );
  }

  it("lists layers from 2.0.0 capabilities with name+title", async () => {
    stubFetch("200");
    const { wfsLayers } = await import("@/services/wfs");
    const layers = await wfsLayers("https://geoportal.example/wfs");
    expect(layers).toEqual([
      { name: "ka:spielplaetze", title: "Spielplaetze" },
      { name: "ka:parkhaeuser", title: "Parkhaeuser" },
    ]);
  });

  it("falls back to 1.1.0 spelling and fetches a named layer typed correctly", async () => {
    const calls: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: unknown) => {
        const u = String(url);
        calls.push(u);
        const body =
          u.includes("request=GetCapabilities")
            ? u.includes("version=2.0.0") ? "<xml nonsense/>" : CAP_110
            : JSON.stringify(FC);
        const b = new TextEncoder().encode(body);
        return {
          ok: true, status: 200,
          headers: new Headers({ "content-type": "text/xml" }),
          json: async () => JSON.parse(body),
          text: async () => body,
          arrayBuffer: async () => b.slice().buffer,
        };
      })
    );
    const { wfsLayers, wfsFeatureCollection } = await import("@/services/wfs");
    const layers = await wfsLayers("https://geoportal.example/wfs");
    expect(layers[0].name).toBe("stadt:baeume");
    expect(calls.some((c) => c.includes("version=1.1.0"))).toBe(true);
    const fc = (await wfsFeatureCollection("https://geoportal.example/wfs", "1.1.0", "stadt:baeume")) as any;
    expect(fc.features[0].geometry.type).toBe("Point");
    expect(calls.some((c) => c.includes("typeName=stadt%3Abaeume"))).toBe(true);
  });

  it("names the failing stage when capabilities never answer", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        const b = new TextEncoder().encode("<html>blocked</html>");
        return {
          ok: true, status: 200,
          headers: new Headers(),
          json: async () => ({}),
          text: async () => "<html>blocked</html>",
          arrayBuffer: async () => b.slice().buffer,
        };
      })
    );
    const { wfsLayers } = await import("@/services/wfs");
    await expect(wfsLayers("https://blocked.example/wfs")).rejects.toThrow("GetCapabilities");
  });
});

describe("structured vocabulary + standalone wiring (4.x)", () => {
  it("STRUCTURED_FORMATS carries the shapezip kind", async () => {
    const sf = await import("@/services/searchFilters");
    const at = await import("@/services/agentTools");
    expect(sf.STRUCTURED_FORMATS).toContain("shapezip");
    expect(at.isStructuredMime("Geopackage")).toBe(false);
    expect(at.isStructuredMime("Shapezip")).toBe(true);
  });

  it("resourceDisplayLabel distinguishes identical-title corpus rows via url", async () => {
    const s = await import("@/services/standaloneSearch");
    const dsTitle = "Points of Interest - Kultur";
    // AGS FeatureServer rows: title repeats the DATASET title — labels
    // derive from the url tail + the where param
    const l0 = s.resourceDisplayLabel(dsTitle, "https://geoportal.karlsruhe.de/ags04/rest/services/Hosted/Stadtplan_POIs_Kultur/FeatureServer/0/query?where=gruppenname_de%3D%27Kinos%27&outFields=name&f=geojson", dsTitle);
    const l1 = s.resourceDisplayLabel(dsTitle, "https://geoportal.karlsruhe.de/ags04/rest/services/Hosted/Stadtplan_POIs_Kultur/FeatureServer/1/query?where=gruppenname_de%3D%27Kinos%27&outFields=name&f=geojson", dsTitle);
    expect(l0).not.toBe(l1); // distinguishable
    expect(l0).toContain("0/query");
    expect(l1).toContain("1/query");
    expect(l0).toContain("gruppenname_de"); // the meaningful query param rides
    expect(l0).not.toContain("outFields"); // noise dropped
    // a REAL resource title wins over the url derivation
    expect(s.resourceDisplayLabel("Altersstruktur CSV", "https://x/download/a.csv", dsTitle)).toBe("Altersstruktur CSV");
    // unknown title with a plain download url lands on the path tail
    expect(s.resourceDisplayLabel("", "https://x/download/altersstruktur-unter-20.csv", "")).toContain("altersstruktur-unter-20.csv");
  });

  it("loaderClassFor maps shapezip + service=wfs ahead of mimetypes", async () => {
    const s = await import("@/services/standaloneSearch");
    expect(s.loaderClassFor("shapezip")).toBe("loadshapezip");
    expect(s.loaderClassFor("Shapefile", "https://x/data.zip")).toBe("loadshapezip");
    expect(s.loaderClassFor("geojson", "https://x/service=wfs&request=GetFeature")).toBe("loadwfs");
    expect(s.loaderClassFor("", "https://geoportal.karlsruhe.de/ags04/rest/services/Hosted/Stadtplan_POIs_Kultur/FeatureServer/0/query?where=x&f=geojson")).toBe("loadgeo");
    expect(s.loaderClassFor("pdf")).toBeNull();
  });

  it("grouping is structured-only: pdf/aspx-only packages vanish, wfs/shapezip stay", async () => {
    const rows = [
      { portal: "bw", package: "pdf-only", title: "PDF Datensatz", notes: "n", mimetype: "pdf", url: "https://x/a.pdf" },
      { portal: "bw", package: "shape-ds", title: "Shapes", notes: "n", mimetype: "shapezip", url: "https://x/a.zip" },
      { portal: "ka-tp", package: "wfs-ds", title: "WFS", notes: "n", mimetype: "", url: "https://x/service=wfs&request=GetFeature" },
      { portal: "bw", package: "csv-ds", title: "CSV", notes: "n", mimetype: "CSV", url: "https://x/a.csv" },
    ];
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true, status: 200,
        headers: new Headers({ "content-type": "application/json" }),
        json: async () => ({ status: "ok", backend: "pg", results: rows }),
        text: async () => JSON.stringify({ status: "ok", results: rows }),
      }))
    );
    const s = await import("@/services/standaloneSearch");
    const st = s.standaloneSearch();
    st.setQuery("geo");
    await st.search();
    const packages = st.state.list.map((d) => d.package).sort();
    expect(packages).toEqual(["csv-ds", "shape-ds", "wfs-ds"]);
  });
});
