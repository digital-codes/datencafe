// LoadExcel empty-row report + dropEmpty toggle (change geo-points-from-table,
// live session 2026-12-16: the RegioMovePort POI xlsx carries 9351 empty rows
// of 9447 — the loader must report the share (meta.warning, agent asks) and
// drop them only on the explicit dropEmpty=1 configuration)
import { describe, it, expect, beforeAll, vi } from "vitest";
import { createPinia, setActivePinia } from "pinia";

setActivePinia(createPinia());
const { DcNode } = await import("@/classes/DcNode");
const jszipPromise = await import("jszip");

const providers = DcNode.providers;

const XML_DECL = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';

// tiny xlsx: header row, a units row, 2 data rows, 5 styled-but-empty rows
async function buildFixtureXlsx(): Promise<ArrayBuffer> {
  const JSZip = (jszipPromise as any).default;
  const zip = new JSZip();
  zip.file(
    "xl/workbook.xml",
    `${XML_DECL}<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Data" sheetId="1" r:id="rId1"/></sheets></workbook>`
  );
  zip.file(
    "xl/_rels/workbook.xml.rels",
    `${XML_DECL}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`
  );
  const cell = (ref: string, v: string, inline = false) =>
    inline ? `<c r="${ref}" t="inlineStr"><is><t>${v}</t></is></c>` : `<c r="${ref}"><v>${v}</v></c>`;
  const emptyCell = (ref: string) => `<c r="${ref}" s="1"/>`;
  const rows = [
    `      <row r="1">${cell("A1", "NAME", true)}${cell("B1", "X", true)}${cell("C1", "Y", true)}</row>`,
    `      <row r="2">${cell("A2", "Breitengrad", true)}${cell("B2", "Längengrad", true)}${emptyCell("C2")}</row>`,
    `      <row r="3">${cell("A3", "POI A", true)}${cell("B3", "48.85")}${cell("C3", "8.20")}</row>`,
    `      <row r="4">${cell("A4", "POI B", true)}${cell("B4", "48.87")}${cell("C4", "8.23")}</row>`,
    ...[5, 6, 7, 8, 9].map((r) => `      <row r="${r}">${emptyCell("A" + r)}${emptyCell("B" + r)}${emptyCell("C" + r)}</row>`),
  ].join("\n");
  zip.file(
    "xl/worksheets/sheet1.xml",
    `${XML_DECL}<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>\n${rows}\n  </sheetData></worksheet>`
  );
  return zip.generateAsync({ type: "arraybuffer" });
}

describe("LoadExcel empty rows (report + dropEmpty)", () => {
  let inst: any;
  beforeAll(async () => {
    vi.stubGlobal("alert", () => {});
    await providers.clear();
    inst = new (await import("@/classes/LoadExcel")).LoadExcel("LEX1", {});
  });

  it("default: empty rows ride along, the share is reported via meta.warning", async () => {
    const buf = await buildFixtureXlsx();
    await inst.loadXls(buf as any);
    const published: any = await providers.getDataById("LEX1");
    expect(published.rows ? published.rows.length : Object.keys(published).length).toBe(8); // units + 2 + 5 empties
    const meta: any = await (providers as any).getMeta("LEX1");
    expect(String(meta.warning)).toContain("5 of 8 rows (63%) are empty");
    expect(String(meta.warning)).toContain("dropEmpty=1");
  });

  it("dropEmpty=1 drops only fully-empty rows and reports the drop", async () => {
    inst.config.options.find((o: any) => o.id === "dropEmpty").value = "1";
    const buf = await buildFixtureXlsx();
    await inst.loadXls(buf as any);
    const published: any = await providers.getDataById("LEX1");
    const n = published.rows ? published.rows.length : Object.keys(published).length;
    expect(n).toBe(3); // units row has cells -> kept; the 2 data rows
    const meta: any = await (providers as any).getMeta("LEX1");
    expect(String(meta.warning)).toContain("dropped 5 empty row(s) of 8");
  });

  it("clean sheet: no stale empty-row warning", async () => {
    // nothing empty -> the report clears instead of riding meta forever
    const JSZip = (jszipPromise as any).default;
    const zip = new JSZip();
    zip.file(
      "xl/workbook.xml",
      `${XML_DECL}<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Data" sheetId="1" r:id="rId1"/></sheets></workbook>`
    );
    zip.file(
      "xl/_rels/workbook.xml.rels",
      `${XML_DECL}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`
    );
    zip.file(
      "xl/worksheets/sheet1.xml",
      `${XML_DECL}<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>NAME</t></is></c></row><row r="2"><c r="A2" t="inlineStr"><is><t>A</t></is></c></row></sheetData></worksheet>`
    );
    const buf = await zip.generateAsync({ type: "arraybuffer" });
    await inst.loadXls(buf as any);
    const meta: any = await (providers as any).getMeta("LEX1");
    expect(meta.warning ?? "").toBe("");
  });
});
