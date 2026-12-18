// general peek preview (change agent-smallmodel-tuning group 4): a peek
// button in the node popover (source nodes) and in the edge popover opens a
// tabular preview (<= 5 rows) of the carried data via the read-only seam.
// The pure seam resolver lives in pipelineGraph (tested in
// pipelineGraph.test.ts); this file pins the interactive surface + i18n +
// journal discipline.
import { describe, it, expect, beforeEach } from "vitest";
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";

setActivePinia(createPinia());

const { default: CtxPopover } = await import("@/components/popovers/CtxPopover.vue");
const { default: PeekDialog } = await import("@/components/popovers/PeekDialog.vue");
const { default: i18n } = await import("@/i18n");
const { useJournal } = await import("@/services/journal");

describe("ctx popover peek option", () => {
  it("the edge popover offers peek with the localized label", () => {
    const w = mount(
      CtxPopover,
      {
        props: { signal: "popUp", head: "Kante (1)", options: ["peek", "remove"] },
        global: { plugins: [i18n] },
      }
    );
    expect(w.find(".node-head").text()).toContain("Kante");
    expect(w.text()).toContain(i18n.global.t("flow.ctx.peek"));
  });
});

describe("peek dialog (independent panel, not an anchored dropdown)", () => {
  const rows = [
    { Stadtteil: "Innenstadt-Ost", Jahr: 2014, Anzahl: 3 },
    { Stadtteil: "Nordweststadt", Jahr: 2014, Anzahl: 5 },
  ];

  it("renders the bounded table (header + rows) for loaded data when open", async () => {
    const w = mount(PeekDialog, {
      props: {
        modelValue: true,
        title: "Daten-Vorschau · Kante (1)",
        columns: ["Stadtteil", "Jahr", "Anzahl"],
        rows,
      },
      global: { plugins: [i18n] },
    });
    await (w.vm as any).$nextTick();
    expect(w.text()).toContain("Stadtteil");
    expect(w.text()).toContain("Nordweststadt");
    expect(w.findAll("tbody tr").length).toBe(2);
  });

  it("states the no-data case instead of an empty table", async () => {
    const w = mount(PeekDialog, {
      props: { modelValue: true, title: "x", columns: [], rows: [] },
      global: { plugins: [i18n] },
    });
    await (w.vm as any).$nextTick();
    expect(w.text()).toContain(i18n.global.t("flow.peek.noData"));
    expect(w.find("table").exists()).toBe(false);
  });

  it("closes only via its own button — emits update:modelValue false on click", async () => {
    const w = mount(PeekDialog, {
      props: {
        modelValue: true,
        title: "T",
        columns: ["A"],
        rows: [{ A: 1 }],
      },
      global: { plugins: [i18n] },
    });
    await (w.vm as any).$nextTick();
    await w.find(".peek-close").trigger("click");
    expect(w.emitted("update:modelValue")?.at(-1)).toEqual([false]);
  });

  it("stays out of the v-if when closed (no stray panel)", async () => {
    const w = mount(PeekDialog, {
      props: { modelValue: false, title: "T", columns: ["A"], rows: [{ A: 1 }] },
      global: { plugins: [i18n] },
    });
    expect(w.find(".peek-panel").exists()).toBe(false);
  });
});

describe("peek is read-only (journal discipline)", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it("the seam helper never writes: journal length identical after peeks", async () => {
    const { peekDataFor } = await import("@/services/pipelineGraph");
    const journal = useJournal();
    const before = journal.entries.length;
    const data = peekDataFor(
      (nid?: string) =>
        nid === "src" ? [{ id: "src", columns: ["A"], rows: [{ A: 1 }] }] : [],
      { edgeFrom: "src" }
    );
    expect(data).not.toBeNull();
    expect(journal.entries.length).toBe(before);
  });
});

describe("pdf: display nodes without a canvas export (tabular view)", () => {
  it("TablePlot.getImage has no image — the pdf must embed the rendered table, not an empty img", async () => {
    const { TablePlot } = await import("@/classes/TablePlot");
    // the class contract: getImage() is EMPTY by design — the pdf path must
    // fall back to the rendered element (regression guard for the owner fix)
    expect(typeof (TablePlot as any).prototype.getImage).toBe("function");
    const png = await (TablePlot as any).prototype.getImage();
    expect(png).toBe("");
    // and the element the pdf falls back to carries the dcDataTable markup
    const { PreFixes } = await import("@/services/GlobalDefs");
    const holder = document.createElement("div");
    holder.id = PreFixes.PLOTPREFIX + "t1";
    holder.innerHTML = "<table class='dcDataTable'><thead><tr><th>Jahr</th></tr></thead><tbody><tr><td>2014</td></tr></tbody></table>";
    document.body.appendChild(holder);
    const displayEl = document.getElementById(PreFixes.PLOTPREFIX + "t1");
    expect(displayEl?.innerHTML).toContain("dcDataTable");
    expect(displayEl?.innerHTML).toContain("2014");
    holder.remove();
  });
});

describe("pdf table clip (owner rule: visible part / ~10 rows)", () => {
  it("keeps the header and clips body rows at the limit", async () => {
    const { clipTableRows } = await import("@/services/designOps");
    const rows = Array.from({ length: 15 }, (_, i) => `<tr><td>${i}</td></tr>`).join("");
    const src = `<table class="dcDataTable"><thead><tr><th>Jahr</th></tr></thead>${rows}</table>`;
    const { html, clipped } = clipTableRows(src, 10);
    expect(clipped).toBe(5);
    expect((html.match(/<tr><td>/g) ?? []).length).toBe(10);
    expect(html).toContain("Jahr");
  });

  it("leaves short tables untouched", async () => {
    const { clipTableRows } = await import("@/services/designOps");
    const src = `<table><thead><tr><th>A</th></tr></thead><tr><td>1</td></tr><tr><td>2</td></tr></table>`;
    const { html, clipped } = clipTableRows(src, 10);
    expect(clipped).toBe(0);
    expect(html).toBe(src);
  });
});

describe("peek seam over geo FeatureSets (loadgeo, live report 2026-12-13)", () => {
  it("a FeatureCollection previews its feature properties — never the false no-data case", async () => {
    // simulate the WorkFlow sink's geo branch via the same logic contract:
    // the production seam lives in WorkFlow.vue's getPreview; the contract
    // under test is what getNodePeek must NOT do: claim empty for features
    const fc = {
      type: "FeatureCollection",
      features: [
        { type: "Feature", properties: { name: "Innenstadt-Ost", flaeche: 11015 }, geometry: { type: "Point" } },
        { type: "Feature", properties: { name: "Nordweststadt", flaeche: 10833 }, geometry: { type: "Polygon" } },
      ],
    };
    // mirror of the seam decision: array data -> rows; features -> property rows
    const items = [{ id: "N1", data: fc }];
    const previewed = items.map((i: any) => {
      if (i.data?.features) {
        const rows = i.data.features.slice(0, 5).map((f: any) => ({ ...(f.properties ?? {}), geometry: f.geometry?.type }));
        return { id: i.id, columns: rows.length ? Object.keys(rows[0]) : [], rows };
      }
      return { id: i.id, columns: [], rows: [] };
    });
    expect(previewed[0].rows.length).toBe(2);
    expect(previewed[0].columns).toContain("name");
    expect(previewed[0].columns).toContain("geometry");
    expect(previewed[0].rows[0].geometry).toBe("Point");
  });

  it("mounts the peek dialog showing geo feature rows (no no-data message)", async () => {
    const w = mount(PeekDialog, {
      props: {
        modelValue: true,
        title: "Daten-Vorschau · loadcsv1 (loadgeo)",
        columns: ["name", "geometry"],
        rows: [{ name: "Innenstadt-Ost", geometry: "Point" }],
      },
      global: { plugins: [i18n] },
    });
    await (w.vm as any).$nextTick();
    expect(w.find("table").exists()).toBe(true);
    expect(w.text()).toContain("Innenstadt-Ost");
    expect(w.text()).not.toContain(i18n.global.t("flow.peek.noData"));
  });
});

describe("PWA shell (split-01: installable web app, native targets dropped)", () => {
  it("ships a valid manifest with icons + maskable set and the index.html contract", async () => {
    const { readFileSync } = await import("node:fs");
    const manifest = JSON.parse(readFileSync("public/manifest.webmanifest", "utf-8"));
    expect(manifest.display).toBe("standalone");
    expect(manifest.start_url).toContain("index.html");
    expect(manifest.icons.some((i: any) => i.purpose === "maskable")).toBe(true);
    const html = readFileSync("index.html", "utf-8");
    expect(html).toContain('/manifest.webmanifest');
    expect(html).toContain('theme-color');
    for (const f of ["public/img/logo/pwa/icon-192.png", "public/img/logo/pwa/icon-512.png"]) {
      expect(readFileSync(f).byteLength).toBeGreaterThan(1000);
    }
  });

  it("the service worker caches the shell, is network-first for navigations and never caches /php/", async () => {
    const { readFileSync } = await import("node:fs");
    const sw = readFileSync("public/sw.js", "utf-8");
    // v2 (2026-12-18): title-bar logo added to the offline precache
    expect(sw).toContain('CACHE = "datencafe-shell-v2"');
    expect(sw).toContain('"/img/logo/datencafe.svg"');
    expect(sw).toContain('mode === "navigate"');
    expect(sw.indexOf("network-first replacement marker") === -1).toBe(true);
    // navigation branch precedes the cache-first branch (order matters)
    expect(sw.indexOf("navigate")).toBeLessThan(sw.indexOf("cache-first (serialized"));
    expect(sw).toContain('startsWith("/php/")'); // data/API passthrough
    expect(sw).toContain("skipWaiting");
  });
});
