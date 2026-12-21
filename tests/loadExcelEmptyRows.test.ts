// LoadExcel inherits xlsxreader 0.2.0 strip semantics (change
// align-loadexcel-empty-strip): the library drops fully-empty rows and columns
// before the loader sees them (styled-but-empty placeholders included) while
// empty cells inside retained rows/columns come through untouched. The
// loader-level empty-row report and row-cleaning toggle are removed — these
// tests pin that contract on the synthetic sheet: header row, a units row
// (with an empty C2 cell), 2 data rows, 5 styled-but-empty rows, and a
// never-filled column D (style-only header cell).
import { describe, it, expect, beforeAll, vi } from "vitest";
import { createPinia, setActivePinia } from "pinia";

setActivePinia(createPinia());
const { DcNode } = await import("@/classes/DcNode");
const jszipPromise = await import("jszip");

const providers = DcNode.providers;

const XML_DECL = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';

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
    `      <row r="1">${cell("A1", "NAME", true)}${cell("B1", "X", true)}${cell("C1", "Y", true)}${emptyCell("D1")}</row>`,
    `      <row r="2">${cell("A2", "Breitengrad", true)}${cell("B2", "Längengrad", true)}${emptyCell("C2")}${emptyCell("D2")}</row>`,
    `      <row r="3">${cell("A3", "POI A", true)}${cell("B3", "48.85")}${cell("C3", "8.20")}${emptyCell("D3")}</row>`,
    `      <row r="4">${cell("A4", "POI B", true)}${cell("B4", "48.87")}${cell("C4", "8.23")}${emptyCell("D4")}</row>`,
    ...[5, 6, 7, 8, 9].map((r) => `      <row r="${r}">${emptyCell("A" + r)}${emptyCell("B" + r)}${emptyCell("C" + r)}${emptyCell("D" + r)}</row>`),
  ].join("\n");
  zip.file(
    "xl/worksheets/sheet1.xml",
    `${XML_DECL}<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>\n${rows}\n  </sheetData></worksheet>`
  );
  return zip.generateAsync({ type: "arraybuffer" });
}

describe("LoadExcel with library-strip semantics (no loader cleaning)", () => {
  let inst: any;
  beforeAll(async () => {
    vi.stubGlobal("alert", () => {});
    await providers.clear();
    inst = new (await import("@/classes/LoadExcel")).LoadExcel("LEX1", {});
  });

  it("default: styled-empty rows and the never-filled column are stripped upstream, empty cells stay", async () => {
    const buf = await buildFixtureXlsx();
    await inst.loadXls(buf as any);
    const published: any = await providers.getDataById("LEX1");
    expect(Array.isArray(published)).toBe(true);
    expect(published).toEqual([
      { NAME: "Breitengrad", X: "Längengrad", Y: null },
      { NAME: "POI A", X: 48.85, Y: 8.2 },
      { NAME: "POI B", X: 48.87, Y: 8.23 },
    ]);
    const meta: any = await (providers as any).getMeta("LEX1");
    expect(meta.warning ?? "").toBe("");
    // the loader config: the base four positional options plus the label
    // pair (owner side-fix 2026-12-21: editable label value)
    expect(inst.config.options.map((o: any) => o.id)).toEqual([
      "url", "sheet", "license", "attribution", "label", "labelvalue",
    ]);
  });

  it("legacy saved design: 4-entry positional configure() still maps url..attribution and load output is identical", async () => {
    await inst.configure(["", "", "MIT", "MyAttrib"]);
    const meta: any = await (providers as any).getMeta("LEX1");
    expect(meta.license).toBe("MIT");
    expect(meta.attribution).toBe("MyAttrib");
    const buf = await buildFixtureXlsx();
    await inst.loadXls(buf as any);
    const published: any = await providers.getDataById("LEX1");
    expect(published).toEqual([
      { NAME: "Breitengrad", X: "Längengrad", Y: null },
      { NAME: "POI A", X: 48.85, Y: 8.2 },
      { NAME: "POI B", X: 48.87, Y: 8.23 },
    ]);
  });

  it("clean sheet: still loadable and warning-free", async () => {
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
