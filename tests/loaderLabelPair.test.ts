// tests for the loader label PAIR (owner side-fix 2026-12-21): the file
// loaders (loadcsv, loadjson, loadtext, loadexcel) carry label = the
// COLUMN NAME and labelvalue = an optional explicit VALUE (empty = the
// file-name stem of the source), visible + editable in the popover.

import { describe, it, expect, beforeEach, vi } from "vitest";
import { createPinia, setActivePinia } from "pinia";

setActivePinia(createPinia());

const JSON_BODY = JSON.stringify([
  { Stadtteil: "X", Wert: 1 },
  { Stadtteil: "Y", Wert: 2 },
]);
const TXT = "zeile-1\nzeile-2\n";
const CSV = '"Stadtteil","Wert"\n"X",1\n"Y",2\n';
const URL_JSON = "https://example.org/data/altersgruppe-65plus.json";
const URL_TXT = "https://example.org/data/zeilenliste-2024.txt";
const URL_CSV = "https://example.org/data/spielflaechen-nord.csv";

beforeEach(() => {
  setActivePinia(createPinia());
  (globalThis as any).fetch = (async () => ({
    ok: true, status: 200,
    headers: new Headers({ "content-type": "text/plain" }),
    arrayBuffer: async () => new TextEncoder().encode(JSON_BODY).buffer as ArrayBuffer,
    text: async () => JSON_BODY,
  })) as any;
});

const rowsOf = async (id: string) => {
  const { DcNode } = await import("@/classes/DcNode");
  const out = await DcNode.providers.getDataById(id);
  return Array.isArray(out) ? out : [];
};

describe("loadjson label pair", () => {
  it("label with empty labelvalue uses the URL file stem", async () => {
    const { LoadJson } = await import("@/classes/LoadJson");
    const node: any = new LoadJson("LJ1", {});
    await node.configure([URL_JSON, "", "", "quelle", ""]);
    const rows = await rowsOf("LJ1");
    expect(rows[0]["quelle"]).toBe("altersgruppe-65plus");
    expect(rows[1]["quelle"]).toBe("altersgruppe-65plus");
  });

  it("labelvalue overrides the stem (visible + editable constant)", async () => {
    const { LoadJson } = await import("@/classes/LoadJson");
    const node: any = new LoadJson("LJ2", {});
    await node.configure([URL_JSON, "", "", "quelle", "Karlsruhe 2024"]);
    const rows = await rowsOf("LJ2");
    expect(rows[0]["quelle"]).toBe("Karlsruhe 2024");
    expect(rows[1]["quelle"]).toBe("Karlsruhe 2024");
  });

  it("legacy 3-value configure keeps working (url/license/attribution)", async () => {
    const { LoadJson } = await import("@/classes/LoadJson");
    const node: any = new LoadJson("LJ3", {});
    await node.configure([URL_JSON, "CC BY", "X"]);
    const rows = await rowsOf("LJ3");
    expect(Object.keys(rows[0])).toEqual(["Stadtteil", "Wert"]);
  });
});

describe("loadtext label pair", () => {
  it("label applies on the URL path with the stem default", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({
      ok: true, status: 200,
      headers: new Headers({ "content-type": "text/plain" }),
      arrayBuffer: async () => new TextEncoder().encode(TXT).buffer as ArrayBuffer,
    })));
    const { LoadText } = await import("@/classes/LoadText");
    const node: any = new LoadText("LT1", {});
    await node.configure([URL_TXT, "", "", "quelle", ""]);
    const rows = await rowsOf("LT1");
    expect(rows.map((r: any) => r.line)).toEqual(["zeile-1", "zeile-2"]);
    expect(rows[0]["quelle"]).toBe("zeilenliste-2024");
  });
});

describe("loadcsv labelvalue", () => {
  it("an explicit labelvalue overrides the stem", async () => {
    (globalThis as any).fetch = (async () => ({
      ok: true, status: 200,
      headers: new Headers({ "content-type": "text/csv" }),
      arrayBuffer: async () => new TextEncoder().encode(CSV).buffer as ArrayBuffer,
    })) as any;
    const { LoadCsv } = await import("@/classes/LoadCsv");
    const node: any = new LoadCsv("LC1", {});
    await node.configure([URL_CSV, "", "", "quelle", "STADT"]);
    const rows = await rowsOf("LC1");
    expect(rows[0]["quelle"]).toBe("STADT");
    const { DcNode } = await import("@/classes/DcNode");
    const meta = await DcNode.providers.getMeta("LC1");
    expect(meta?.warning ?? "").toBe("");
  });
});

describe("getCatalog two-tier contract (tool layer)", () => {
  beforeEach(() => setActivePinia(createPinia()));

  it("classid is forwarded to the sink for the full per-class contract", async () => {
    const seen: Array<unknown> = [];
    const { useDesignOps } = await import("@/services/designOps");
    useDesignOps().register({
      addNode: async () => "N1",
      configureNode: async () => true,
      connectNode: async () => "e1",
      removeNode: async () => true,
      removeEdge: async () => true,
      getState: () => ({ nodes: [], edges: [], journal: [] }),
      getPreview: () => [],
      // the WORKFLOW's contract: brief digest without the id; full entry with id
      getCatalog: (classid?: string) => {
        seen.push(classid);
        if (classid) {
          return { classnames: [{ id: classid, function: "loadcsv(url, license?, attribution?, label?, labelvalue?): full" }] };
        }
        return { classnames: [{ id: "loadcsv", info: "Loads a CSV by URL/upload (umlaut-safe)." }] };
      },
      getPorts: () => [],
    } as any);
    const { executeTool } = await import("@/services/agentTools");
    const brief = await executeTool("getCatalog", {}, { actor: "agent", writeAllowed: false });
    expect((brief.result as any).classnames[0].function).toBeUndefined();
    const detail = await executeTool("getCatalog", { classid: "loadcsv" }, { actor: "agent", writeAllowed: false });
    expect((detail.result as any).classnames[0].function).toContain("loadcsv(");
    expect(seen).toEqual([undefined, "loadcsv"]);
  });
});
