// Regression tests for the xlsxreader sheet-name -> worksheet-part mapping
// (OpenSpec change fix-xlsxreader-sheet-mapping). The library resolves the
// worksheet file through the workbook relationships (r:id -> Target); these
// tests pin the real-world files that exposed the legacy sheetId ambiguity:
// public/data/good.xlsx ("alter-0-3 (2)": sheetId=2, data in sheet1.xml used
// to be read as sheet2.xml) and public/data/bad.xlsx ("Kohlendioxid-Daten":
// sheetId=17, data in sheet2.xml used to be unresolvable). Since xlsxreader
// 0.2.0 (strip-empty change, recovered by align-loadexcel-empty-strip) the
// bad.xlsx expectations additionally pin the strip-empty + column-span
// behaviour: fully-empty rows/columns are gone upstream, the header is
// null-padded to the widest data extent, and empty first/interior columns
// with data below are kept.

import { describe, it, expect } from "vitest";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { getWorksheetNames, readWorksheetByName } from "xlsxreader";

const dataDir = path.join(__dirname, "..", "public", "data");

async function loadXlsx(name: string): Promise<ArrayBuffer> {
  const buf = await readFile(path.join(dataDir, name));
  return new Response(buf).arrayBuffer();
}

describe("xlsxreader sheet resolution on real fixtures", () => {
  it("good.xlsx: first sheet yields its own 5-column table, not the other sheet's dump", async () => {
    const xls = await loadXlsx("good.xlsx");
    const names = await getWorksheetNames(xls);
    expect(names).toEqual(["alter-0-3 (2)", "alter-0-3"]);

    const first = await readWorksheetByName(xls, names[0]);
    expect(first[0]).toEqual(["Stadtteil", "Jahr", "Personen", "männlich", "weiblich"]);
    expect(first).toHaveLength(406);
    // the library returns cell text; numeric coercion happens in LoadExcel
    expect(first[1]).toEqual(["Innenstadt-Ost", "2007", "115", "52", "63"]);
  });

  it("good.xlsx: second sheet is selectable as well", async () => {
    const xls = await loadXlsx("good.xlsx");
    const second = await readWorksheetByName(xls, "alter-0-3");
    // this sheet genuinely is a 1-column embedded-CSV dump (verbatim content)
    expect(second[0]).toEqual(["Stadtteil,\"Jahr\",\"Personen\",\"mÃ¤nnlich\",\"weiblich\""]);
  });

  it("bad.xlsx: sheet with sheetId=17 (Kohlendioxid-Daten) resolves to sheet2.xml data", async () => {
    const xls = await loadXlsx("bad.xlsx");
    expect(await getWorksheetNames(xls)).toContain("Kohlendioxid-Daten");

    const data = await readWorksheetByName(xls, "Kohlendioxid-Daten");
    // 782 content rows survive stripping; the table widens to 7 columns
    // because data rows deeper in the sheet extend beyond the 5-column
    // header (column-span rule -> null-padded header) and the empty first
    // column has data below (empty-header-kept rule)
    expect(data).toHaveLength(782);
    expect(data[0]).toEqual([null, "Mauna Loa, Hawaii", "Schauinsland", "Zugspitze", "Welttrend WMO", null, null]);
    expect(data[1]).toEqual(["21186", null, null, null, null, null, null]);
  });
});
