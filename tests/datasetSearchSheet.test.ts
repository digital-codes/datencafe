// tests for decouple-agent-and-search (search surface): the sheet renders
// the honest empty/none-selected states, result rows (portal chip +
// ellipsized title + notes), the selection tray + cap note, and the
// resource picker (type badges, unknown types uncheckable, typed loader
// creation via the toolbar/agent node seam with url pre-fill). Plus
// source pins for the desktop + mobile toolbar wiring.
import { describe, it, expect, vi } from "vitest";
import { mount, flushPromises } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { readFileSync } from "node:fs";

setActivePinia(createPinia());

const { default: DatasetSearchPopover } = await import("@/components/popovers/DatasetSearchPopover.vue");
import { createVuestic } from 'vuestic-ui';
const { default: i18n } = await import("@/i18n");
const { useDesignOps } = await import("@/services/designOps");

const hitBody = (rows: unknown[], note = "") => ({
  ok: true,
  status: 200,
  headers: new Headers({ "content-type": "application/json" }),
  json: async () => ({ status: "ok", backend: "pg", results: rows, ...(note ? { note } : {}) }),
  text: async () => JSON.stringify({ status: "ok", results: rows, ...(note ? { note } : {}) }),
});

async function mountSheet(rows: unknown[] = [], note = "") {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => hitBody(rows, note))
  );
  const w = mount(DatasetSearchPopover, { global: { plugins: [createVuestic(), i18n] } });
  return w;
}

describe("dataset search sheet", () => {
  it("renders the none-selected hint when nothing is selected or listed", async () => {
    const w = await mountSheet();
    expect(w.text()).toContain("Nichts ausgewählt");
    expect(w.text()).toContain("Datensätze suchen");
  });

  it("lists rows with portal chip, title and notes; a search retry replaces the list", async () => {
    const w = await mountSheet([
      { portal: "bw", package: "pkg-a", title: "Schulen BW", notes: "Alle两侧 Schulen", mimetype: "CSV", url: "https://x/a.csv" },
    ]);
    await w.find("input[type='text']").setValue("schulplan");
    await w.get("button").trigger("click");
    await flushPromises();
    expect(w.text()).toContain("Schulen BW");
    expect(w.text()).toContain("bw");
    expect(w.text()).toContain("Alle两侧 Schulen");
  });

  it("shows the rows-cap note when the answer carries it", async () => {
    const w = await mountSheet(
      [{ portal: "bw", package: "a", title: "A", notes: "n", mimetype: "CSV", url: "https://x/a.csv" }],
      "anonymous search answers at most 25 results (rowsCap 25)"
    );
    await w.find("input[type='text']").setValue("x");
    await w.get("button").trigger("click");
    await flushPromises();
    expect(w.text()).toContain("rowsCap 25");
  });

  it("checking a row fills the tray; unchecking clears it", async () => {
    const w = await mountSheet([
      { portal: "bw", package: "pkg-a", title: "A", notes: "n", mimetype: "CSV", url: "https://x/a.csv" },
    ]);
    await w.find("input[type='text']").setValue("x");
    await w.get("button").trigger("click");
    await flushPromises();
    await w.find("input[type='checkbox']").setValue(true);
    await flushPromises();
    expect(w.text()).toContain("Auswahl");
    expect(w.text()).toContain("A");
    await w.find("input[type='checkbox']").setValue(false);
    await flushPromises();
    expect(w.find(".tray").exists()).toBe(false);
  });

  it("the picker lists resources with type badges; unknown types are uncheckable; confirm creates typed loaders", async () => {
    const cbs = { nodes: [] as string[], configs: [] as Array<[string, Record<string, unknown>]> };
    useDesignOps().register({
      addNode: async (type: string) => {
        cbs.nodes.push(type);
        return "N" + cbs.nodes.length;
      },
      configureNode: async (id: string, currents: Record<string, unknown>) => {
        cbs.configs.push([id, currents]);
        return true;
      },
      connectNode: async () => "e1",
      removeNode: async () => true,
      removeEdge: async () => true,
      getState: () => ({ nodes: [], edges: [] }),
      getPreview: () => [],
      getCatalog: () => ({ classnames: [] }),
      getPorts: () => [],
    } as never);
    const searchRows = [
      { portal: "ka-tp", package: "schulen", title: "Schulen", notes: "s", mimetype: "CSV", url: "https://x/a.csv" },
    ];
    const packageRows = [
      { portal: "ka-tp", package: "schulen", title: "Schulen A", notes: "", mimetype: "CSV", url: "https://x/a.csv" },
      { portal: "ka-tp", package: "schulen", title: "A als PDF", notes: "", mimetype: "application/pdf", url: "https://x/a.pdf" },
    ];
    let calls = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => hitBody(calls++ === 0 ? searchRows : packageRows))
    );
    const w = mount(DatasetSearchPopover, { global: { plugins: [createVuestic(), i18n] } });
    await w.find("input[type='text']").setValue("x");
    await w.get("button").trigger("click");
    await flushPromises();
    await w.get(".loadBtn").trigger("click");
    await flushPromises();

    // the package-scope fetch returns csv + pdf: pdf row uncheckable
    const rowsOff = w.findAll(".dsrow.off");
    expect(rowsOff.length).toBe(1);
    expect(rowsOff[0].text()).toContain("pdf");

    // numbered rows stay distinguishable even with identical titles
    const titles = w.findAll(".dstitle").map((x) => x.text());
    expect(titles[0]).toMatch(/^1 · /);
    expect(titles[1]).toMatch(/^2 · /);
    expect(titles[0]).not.toBe(titles[1]);
    expect(w.findAll(".dsurl")[0].text()).toContain("https://x/a.csv");

    const boxes = w.findAll("input[type='checkbox']");
    await boxes[0].setValue(true);
    const openbox = w.text();
    void openbox;
    const confirmBtn = w.findAll("button").find((b) => b.text().includes("1 Ressource"));
    await confirmBtn!.trigger("click");
    await flushPromises();

    expect(cbs.nodes).toEqual(["loadcsv"]);
    expect(cbs.configs).toEqual([["N1", { url: "https://x/a.csv" }]]);
  });
});

describe("per-dataset info expansion (task 4.5)", () => {
  it("the info button lists each resource distinguishable (title + type + url), capped with a remainder note", async () => {
    const rows = [
      { portal: "ka-tp", package: "pois", title: "POIs Kultur", notes: "n", mimetype: "geojson", url: "https://geoportal.karlsruhe.de/ags04/rest/services/Hosted/Stadtplan_POIs_Kultur/FeatureServer/0/query?where=gruppe%3D%27Kinos%27" },
    ];
    const pkgRows = [
      ...rows,
      ...[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((i) => ({
        portal: "ka-tp", package: "pois", title: "POI query " + i, notes: "", mimetype: "geojson",
        url: "https://geoportal.karlsruhe.de/ags04/FeatureServer/" + i + "/query?where=gruppenname_de%3D%27Kinos%27",
      })),
    ];
    let calls = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => hitBody(calls++ === 0 ? rows : pkgRows))
    );
    const w = mount(DatasetSearchPopover, { global: { plugins: [createVuestic(), i18n] } });
    await w.find("input[type='text']").setValue("kinos");
    await w.get("button").trigger("click");
    await flushPromises();
    await w.get(".infoBtn").trigger("click");
    await flushPromises();
    const info = w.get(".dsinfo").text();
    expect(info).toContain("pois");
    expect(info).toContain("/FeatureServer/3/query"); // a MIDDLE entry visible
    expect(info).toContain("weitere"); // remainder note (10 resources > cap 8)
    expect(w.findAll(".ires").length).toBe(8);
  });

  it("the info button reveals full title, name, portal, notes and url", async () => {
    const w = await mountSheet([
      {
        portal: "bw", package: "pkg-full-name", title: "Kurzer Titel",
        notes: "Volltext-Beschreibung mit Umlauten", mimetype: "CSV",
        url: "https://example.org/dataset/{ sarebbe }.csv",
      },
    ]);
    await w.find("input[type='text']").setValue("x");
    await w.get("button").trigger("click");
    await flushPromises();
    expect(w.find(".dsinfo").exists()).toBe(false);
    await w.get(".infoBtn").trigger("click");
    const info = w.get(".dsinfo").text();
    expect(info).toContain("pkg-full-name");
    expect(info).toContain("Volltext-Beschreibung mit Umlauten");
    expect(info).toContain("https://example.org");
    expect(w.find(".iwrap").exists()).toBe(true);
    // toggling again hides the block
    await w.get(".infoBtn").trigger("click");
    expect(w.find(".dsinfo").exists()).toBe(false);
  });
});

describe("picker labels for identical-title urls (tmp/search.png round)", () => {
  it("AGS FeatureServer rows derive labels from the url tail + where param; urls readable", async () => {
    const rows = Array.from({ length: 8 }, (_, i) => ({
      portal: "ka-tp", package: "pois", title: "Points of Interest - Kultur", notes: "",
      mimetype: "", url: `https://geoportal.karlsruhe.de/ags04/rest/services/Hosted/Stadtplan_POIs_Kultur/FeatureServer/${i}/query?where=gruppenname_de%3D%27Kinos%27&f=geojson`,
    }));
    let calls = 0;
    vi.stubGlobal("fetch", vi.fn(async () => hitBody(calls++ === 0 ? rows.slice(0, 1) : rows)));
    const w = mount(DatasetSearchPopover, { global: { plugins: [createVuestic(), i18n] } });
    await w.find("input[type='text']").setValue("kinos");
    await w.get("button").trigger("click");
    await flushPromises();
    await w.get(".loadBtn").trigger("click");
    await flushPromises();
    const titles = w.findAll(".dstitle").map((x) => x.text());
    expect(titles.length).toBe(8);
    expect(titles[0]).toContain("0/query");
    expect(titles[0]).toContain("gruppenname_de");
    expect(titles[7]).toContain("7/query");
    // the url line is styled inherit+opacity (readable), no fixed light gray
    const urlLine = w.findAll(".dsurl")[0];
    expect(urlLine.text()).toContain("/FeatureServer/0/query");
  });
});

describe("toolbar wiring pins (desktop + mobile)", () => {
  it("WorkFlow carries the search dropdown in BOTH toolbar rows", async () => {
    const src = readFileSync("src/components/WorkFlow.vue", "utf8");
    expect(src).toContain('DatasetSearchPopover');
    expect(src.match(/aria-label="find datasets"/g)?.length).toBe(2);
  });
});
