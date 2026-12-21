// LoadExcel sheet selection: the config dialog offers the loaded workbook's
// worksheet names as a select (OpenSpec fix-loadexcel-sheet-options). The
// real two-sheet fixture public/data/good.xlsx is the reference workbook;
// the names in the Bruchsal example (tmp/flow.json, 6 sheets) follow the
// same path via prepareOptions on any loaded workbook.

import { describe, it, expect, vi, beforeAll } from "vitest";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { createPinia, setActivePinia } from "pinia";

setActivePinia(createPinia());
const { DcNode } = await import("@/classes/DcNode");
const providers = DcNode.providers;

const dataDir = path.join(__dirname, "..", "public", "data");

async function loadXlsx(name: string): Promise<ArrayBuffer> {
  const buf = await readFile(path.join(dataDir, name));
  return new Response(buf).arrayBuffer();
}

describe("LoadExcel sheet options for the config dialog", () => {
  let inst: any;

  beforeAll(async () => {
    vi.stubGlobal("alert", () => {});
    await providers.clear();
    inst = new (await import("@/classes/LoadExcel")).LoadExcel("LEXS1", {});
  });

  function sheetOption(options: any[]): any {
    return options.find((o: any) => o.id === "sheet");
  }

  it("after loadXls the sheet option becomes a select with both worksheet names", async () => {
    const buf = await loadXlsx("good.xlsx");
    await inst.loadXls(buf);
    const options = inst.config.options.map((o: any) => ({ ...o }));
    await inst.prepareOptions(options);
    const sheet = sheetOption(options);
    expect(sheet.type).toBe("select");
    expect(sheet.choices).toEqual(["", "alter-0-3 (2)", "alter-0-3"]);
    expect(options.map((o: any) => o.id)).toEqual(["url", "sheet", "license", "attribution", "label", "labelvalue"]);
  });

  it("blank stored value stays blank (pick-first-sheet fallback)", async () => {
    const buf = await loadXlsx("good.xlsx");
    await inst.loadXls(buf);
    const options = inst.config.options.map((o: any) => ({ ...o }));
    await inst.prepareOptions(options);
    expect(sheetOption(options).value).toBe("");
  });

  it("a stale stored sheet name resolves to the first worksheet", async () => {
    const buf = await loadXlsx("good.xlsx");
    await inst.loadXls(buf);
    const options = inst.config.options.map((o: any) => ({ ...o }));
    const sheet = sheetOption(options);
    sheet.value = "no-such-sheet";
    await inst.prepareOptions(options);
    expect(sheet.value).toBe("alter-0-3 (2)");
  });

  it("without a loaded workbook the sheet option stays a text input", async () => {
    const inst2 = new (await import("@/classes/LoadExcel")).LoadExcel("LEXS2", {});
    const options = inst2.config.options.map((o: any) => ({ ...o }));
    await inst2.prepareOptions(options);
    expect(sheetOption(options).type).toBe("text");
    expect(sheetOption(options).choices).toBeUndefined();
  });
});
