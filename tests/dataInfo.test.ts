// DataInfo describe statistics (change improve-pdf-table-and-datainfo-stats):
// the median row is labelled `median` (former `50%`) and `10%`/`90%` decile
// rows join the set, in the owner order
// count, mean, std, median, min, max, 10%, 25%, 75%, 90% (2026-12-19).
import { describe, it, expect, beforeEach } from "vitest";
import { createPinia, setActivePinia } from "pinia";

async function nodeProviders() {
  const { DcNode } = await import("@/classes/DcNode");
  return DcNode.providers;
}

describe("DataInfo describe statistics (median + deciles)", () => {
  beforeEach(async () => {
    setActivePinia(createPinia());
  });

  it("numeric column: rows in the new order with median and 10%/90% values", async () => {
    const { DataInfo } = await import("@/classes/DataInfo");
    const providers = await nodeProviders();
    await providers.add("SRC", true);
    await providers.update("SRC", { COL1: [5, 1, 3, 2] }, { storagetype: "dataframe" });
    const node: any = new DataInfo("dstest1", {});
    await node.updated("UPD-SRC", 1);
    const rows: any[] = await providers.getDataById("dstest1");

    expect(rows.map((r) => r.Type)).toEqual([
      "count", "mean", "std", "median", "min", "max", "10%", "25%", "75%", "90%",
    ]);
    // sorted values [1,2,3,5], numpy-style linear interpolation
    const col = rows.map((r) => r.COL1);
    expect(col[0]).toBe(4); // count
    expect(col[1]).toBeCloseTo(2.75); // mean
    expect(col[2]).toBeGreaterThan(0); // std
    expect(col[3]).toBeCloseTo(2.5); // median (value unchanged from 50%)
    expect(col[4]).toBe(1); // min
    expect(col[5]).toBe(5); // max
    expect(col[6]).toBeCloseTo(1.3); // 10%: 1 + 0.3*(2-1)
    expect(col[7]).toBeCloseTo(1.75); // 25%: 1 + 0.75*(2-1)
    expect(col[8]).toBeCloseTo(3.5); // 75%: 3 + 0.25*(5-3)
    expect(col[9]).toBeCloseTo(4.4); // 90%: 3 + 0.7*(5-3)
  });

  it("string column: every statistics row is NaN", async () => {
    const { DataInfo } = await import("@/classes/DataInfo");
    const providers = await nodeProviders();
    await providers.add("SRC", true);
    await providers.update("SRC", { TXT: ["a", "b"] }, { storagetype: "dataframe" });
    const node: any = new DataInfo("dstest2", {});
    await node.updated("UPD-SRC", 1);
    const rows: any[] = await providers.getDataById("dstest2");

    expect(rows.map((r) => r.Type)).toEqual([
      "count", "mean", "std", "median", "min", "max", "10%", "25%", "75%", "90%",
    ]);
    expect(rows.map((r) => r.TXT).every((v) => Number.isNaN(v))).toBe(true);
  });
});
