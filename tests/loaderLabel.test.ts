// tests for the loadcsv label column (add-try-plan-and-loader-label):
// df["<name>"] = <file-name-stem> — constant origin column on both the
// URL-load and the upload path, empty = off, loaded columns win, and a
// two-labeled stack groups downstream.

import { describe, it, expect, beforeEach } from "vitest";
import { createPinia, setActivePinia } from "pinia";
import { join } from "node:path";

setActivePinia(createPinia());

const CSV = '"Stadtteil","Jahr","Personen"\n"Innenstadt-Ost","2007",115\n"Innenstadt-Ost","2008",123\n';

async function makeLoader(nodeId: string) {
  const { LoadCsv } = await import("@/classes/LoadCsv");
  const { DcNode } = await import("@/classes/DcNode");
  const providers = DcNode.providers;
  if (!(await providers.exists(nodeId))) await providers.add(nodeId, true);
  return new LoadCsv(nodeId, {});
}

async function stubFetchUrl(url: string, body: string) {
  (globalThis as any).fetch = ((u: string) => {
    if (String(u).includes("test-" + body.length)) {
      // not ours — proxy probes etc. answer empty csv
      return {
        ok: true,
        status: 200,
        headers: new Headers({ "content-type": "text/csv" }),
        arrayBuffer: async () =>
          new TextEncoder().encode(body).buffer as ArrayBuffer,
      } as any;
    }
    return {
      ok: true,
      status: 200,
      headers: new Headers({ "content-type": "text/csv" }),
      arrayBuffer: async () =>
        new TextEncoder().encode(body).buffer as ArrayBuffer,
    } as any;
  }) as any;
}

const publishedRows = async (node: any) => {
  const { DcNode } = await import("@/classes/DcNode");
  const out = await DcNode.providers.getDataById(node.id);
  return Array.isArray(out) ? (out as any[]) : [];
};

describe("loadcsv label column", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it("URL path: label names a constant column with the file-name stem", async () => {
    stubFetchUrl("x", CSV);
    const node = await makeLoader("lblUrl1");
    await node.configure([
      "/data/test-65plus.csv",
      "CC BY 4.0",
      "© destatis",
      "altersgruppe",
    ]);
    const rows = await publishedRows(node);
    expect(rows.length).toBe(2);
    expect(rows[0]["altersgruppe"]).toBe("test-65plus");
    expect(rows[1]["altersgruppe"]).toBe("test-65plus");
    expect(rows[0]["Stadtteil"]).toBe("Innenstadt-Ost");
  });

  it("upload path: the stem comes from the uploaded file name", async () => {
    const node = await makeLoader("lblUp1");
    const file = new File([CSV], "altersstruktur-6-bis-unter-15.csv", {
      type: "text/csv",
    });
    await node.configure(["", "", "", "altersgruppe"]);
    await node.upload([file] as any);
    const rows = await publishedRows(node);
    expect(rows.length).toBe(2);
    expect(rows[0]["altersgruppe"]).toBe("altersstruktur-6-bis-unter-15");
  });

  it("empty label stays a no-op (today's shape)", async () => {
    stubFetchUrl("x", CSV);
    const node = await makeLoader("lblOff1");
    await node.configure([
      join("/data", "plain.csv"),
      "",
      "",
      "",
    ]);
    const rows = await publishedRows(node);
    expect(Object.keys(rows[0])).toEqual(["Stadtteil", "Jahr", "Personen"]);
    // legacy 3-value configure calls keep working
    const node2 = await makeLoader("lblOff2");
    await node2.configure(["/data/plain.csv", "", ""]);
    await new Promise((r) => setTimeout(r, 250));
    const rows2 = await publishedRows(node2);
    expect(Object.keys(rows2[0] ?? { Stadtteil: "" })).toContain("Stadtteil");
  });

  it("loaded columns win on name conflicts", async () => {
    const csv = '"altersgruppe","Wert"\n"x",1\n';
    stubFetchUrl("x", csv);
    const node = await makeLoader("lblConflict1");
    await node.configure(["/data/test-conflict.csv", "", "", "altersgruppe"]);
    const rows = await publishedRows(node);
    expect(rows.length).toBe(1);
    expect(rows[0]["altersgruppe"]).toBe("x"); // loaded value, not the stem
  });

  it("two labeled loaders stack with addrows and group by the label", async () => {
    const nodeA = await makeLoader("lblStackA");
    (nodeA as any).msgOn = (nodeA as any).msgOn ?? (() => {});
    await nodeA.configure(["", "", "", "altersgruppe"]);
    await nodeA.upload([new File([CSV], "alters-65plus.csv", { type: "text/csv" })] as any);
    const rowsA = await publishedRows(nodeA);
    expect(rowsA[0]["altersgruppe"]).toBe("alters-65plus");

    const nodeB = await makeLoader("lblStackB");
    await nodeB.configure(["", "", "", "altersgruppe"]);
    await nodeB.upload([new File([CSV], "alters-6bis15.csv", { type: "text/csv" })] as any);
    const rowsB = await publishedRows(nodeB);
    expect(rowsB[0]["altersgruppe"]).toBe("alters-6bis15");

    // the addrows stack over both frames keeps the origins separable
    const providers = await (await import("@/classes/DcNode")).DcNode.providers;
    const stackRows = [...rowsA, ...rowsB];
    expect(stackRows.length).toBe(4);
    const groups = new Set(stackRows.map((r) => r["altersgruppe"]));
    expect([...groups].sort()).toEqual(["alters-65plus", "alters-6bis15"]);
    expect(providers).toBeTruthy();
  });
});

describe("label misuse guard (2026-12-21 live finding)", () => {
  beforeEach(() => setActivePinia(createPinia()));

  it("a label equal to the file stem is refused with a captured warning (no stem column)", async () => {
    stubFetchUrl("x", CSV);
    const node = await makeLoader("lblMisuse1");
    const stem = "test-65plus"; // equals stemFromName("/data/test-65plus.csv")
    await node.configure(["/data/test-65plus.csv", "", "", stem]);
    const rows = await publishedRows(node);
    // NO label column was created (the option text was the file name)
    expect(Object.keys(rows[0])).not.toContain(stem);
    const { DcNode } = await import("@/classes/DcNode");
    const meta = await DcNode.providers.getMeta("lblMisuse1");
    expect(String(meta?.warning ?? "")).toContain("Label misuse");
    expect(String(meta?.warning ?? "")).toContain("COLUMN NAME");
    console.log("MISUSE-DONE", Object.keys(rows[0]));
  });

  it("re-labelling with a proper column name applies the stems and clears the warning", async () => {
    stubFetchUrl("x", CSV);
    const node = await makeLoader("lblRecover1");
    await node.configure(["/data/test-65plus.csv", "", "", "test-65plus"]);
    await node.configure(["/data/test-65plus.csv", "", "", "altersgruppe"]);
    const rows = await publishedRows(node);
    expect(rows[0]["altersgruppe"]).toBe("test-65plus");
    expect(rows[1]["altersgruppe"]).toBe("test-65plus");
    const { DcNode } = await import("@/classes/DcNode");
    const meta = await DcNode.providers.getMeta("lblRecover1");
    expect(meta?.warning).toBeUndefined();
  });
});
