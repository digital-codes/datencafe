// recipes/skills layer (first use 2026-12-12): list_recipes/get_recipe —
// curated procedures loaded from the committed locale JSON (en base, de
// override); the filter-by-data-class recipe is pinned here because the
// live owner flow (csv -> selvalues -> selrows port B) depends on it.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, it, expect } from "vitest";
import { createPinia, setActivePinia } from "pinia";

setActivePinia(createPinia()); // agentTools imports TestFetch -> UserStore at load

const { executeTool, getTools } = await import("@/services/agentTools");
const { agentPrompts } = await import("@/services/agentPrompts");
const ctx = { actor: "agent", writeAllowed: false } as Parameters<typeof executeTool>[2];

describe("agent recipes (skills layer)", () => {
  let enSteps = 0;
  it("registers list_recipes and get_recipe as read-only tools", () => {
    agentPrompts("en"); // initialises the registry
    const names = getTools().map((t) => t.name);
    expect(names).toContain("list_recipes");
    expect(names).toContain("get_recipe");
    expect(getTools().find((t) => t.name === "list_recipes")?.write).toBe(false);
    expect(getTools().find((t) => t.name === "get_recipe")?.write).toBe(false);
  });

  it("tool descriptions travel from the locale files (no empty manifests)", () => {
    agentPrompts("en");
    for (const t of getTools()) {
      expect(t.description.length).toBeGreaterThan(0);
    }
  });

  it("list_recipes is bounded to id/title/summary and ships the pinned flow", async () => {
    agentPrompts("en");
    const out = (await executeTool("list_recipes", {}, ctx)) as {
      ok: boolean;
      result?: { recipes: Array<{ id: string; title: string; summary: string }> };
    };
    expect(out.ok).toBe(true);
    const list = out.result!.recipes;
    expect(list.length).toBeGreaterThan(0);
    for (const r of list) {
      expect(Object.keys(r).sort()).toEqual(["id", "summary", "title"]);
    }
    expect(list.map((r) => r.id)).toContain("filter-by-data-class");
    expect(list.map((r) => r.id)).toContain("random-demo-with-trend");
    expect(list.map((r) => r.id)).toContain("dataset-stats-table");
    expect(list.map((r) => r.id)).toContain("geojson-wrapped-in-json");
    expect(list.map((r) => r.id)).toContain("show-geo-map");
    expect(list.map((r) => r.id)).toContain("drop-or-rename-columns");
    expect(list.map((r) => r.id)).toContain("multi-file-union-totals");
    expect(list.map((r) => r.id)).toContain("points-from-table");
  });

  it("get_recipe returns the full ordered steps; unknown ids self-correct", async () => {
    agentPrompts("en");
    const out = (await executeTool("get_recipe", { id: "filter-by-data-class" }, ctx)) as {
      ok: boolean;
      result?: { goal: string; steps: string[]; notes: string };
    };
    expect(out.ok).toBe(true);
    expect(out.result!.steps.length).toBeGreaterThanOrEqual(5);
    expect(out.result!.steps[0]).toMatch(/loadcsv/);
    expect(JSON.stringify(out.result)).toContain("selvalues");
    expect(JSON.stringify(out.result)).toContain("selrows");

    const trend = (await executeTool("get_recipe", { id: "random-demo-with-trend" }, ctx)) as {
      ok: boolean;
      result?: { steps: string[]; notes: string };
    };
    expect(trend.ok).toBe(true);
    // two numeric columns are a hard prerequisite for the regression line
    expect(trend.result!.steps.join(" ")).toContain("cols: 2");
    expect(trend.result!.steps.join(" ")).toContain("linregress");

    const stats = (await executeTool("get_recipe", { id: "dataset-stats-table" }, ctx)) as {
      ok: boolean;
      result?: { steps: string[]; notes: string };
    };
    expect(stats.ok).toBe(true);
    // the pairing rule: datainfo always ships WITH its table output
    expect(stats.result!.steps.join(" ")).toContain("tableplot");
    expect(stats.result!.notes).toContain("SAME plan");

    const geo = (await executeTool("get_recipe", { id: "geojson-wrapped-in-json" }, ctx)) as {
      ok: boolean;
      result?: { steps: string[]; notes: string };
    };
    expect(geo.ok).toBe(true);
    // the routing rule: FeatureCollection -> loadgeo (loadjson refuses it),
    // and the extension check is replaced by a content check
    const marker = geo.result!.steps.map((s) => s.toLowerCase()).join(" ");
    expect(marker).toContain('"type": "featurecollection"');
    expect(marker).toContain("loadgeo");
    expect(marker).toContain("pointmap");

    const map = (await executeTool("get_recipe", { id: "show-geo-map" }, ctx)) as {
      ok: boolean;
      result?: { steps: string[]; notes: string };
    };
    expect(map.ok).toBe(true);
    const blob = map.result!.steps.join(" ");
    // the app shows maps itself: pointmap renders automatically (its
    // color/text1-3 selects only refine colours/popups), no external HTML,
    // no invented nodes (the live test drifted into Leaflet html + "csvloader")
    expect(blob).toContain("pointmap");
    expect(blob).toContain("renders automatically");
    expect(blob).not.toContain("NO options");
    expect(blob).toContain("never produce external HTML");

    const drop = (await executeTool("get_recipe", { id: "drop-or-rename-columns" }, ctx)) as {
      ok: boolean;
      result?: { steps: string[]; notes: string };
    };
    expect(drop.ok).toBe(true);
    const dropBlob = drop.result!.steps.join(" ");
    // the drop rule: empty target string, same node, one call, verified
    expect(dropBlob).toContain("''");
    expect(dropBlob).toContain("configureNode");
    expect(dropBlob).toContain("getPreview");

    const totals = (await executeTool("get_recipe", { id: "multi-file-union-totals" }, ctx)) as {
      ok: boolean;
      result?: { steps: string[]; notes: string };
    };
    expect(totals.ok).toBe(true);
    const totalsBlob = totals.result!.steps.join(" ");
    // the flow: per-file loadcsv -> addrows chain -> aggvalues GROUP BY -> table
    expect(totalsBlob).toContain("loadcsv");
    expect(totalsBlob).toContain("addrows");
    expect(totalsBlob).toContain("aggvalues");
    expect(totalsBlob).toContain("Group");
    expect(totalsBlob).toContain("'Sum'");
    expect(totalsBlob).toContain("tableplot");
    expect(totalsBlob).toContain("getPreview");
    // the notes carry the totals preconditions (addrows+aggvalues teaching,
    // the combine node's index vs keys modes) and the fillna choices
    const totalsNotes = totals.result!.notes;
    expect(totalsNotes).toContain("does NOT aggregate");
    expect(totalsNotes).toContain("identical row counts");
    expect(totalsNotes).toContain("identical key order");
    expect(totalsNotes).toContain("0 is sum-neutral");
    expect(totalsNotes).toContain("Backfill");
    expect(totalsNotes).toContain("Forwardfill");

    const bad = (await executeTool("get_recipe", { id: "nope" }, ctx)) as {
      ok: boolean;
      error?: string;
    };
    expect(bad.ok).toBe(false);
    expect(bad.error).toContain("valid ids: filter-by-data-class");
  });

  it("points-from-table recipe carries the two-port contract in both locales", async () => {
    for (const lang of ["en", "de"] as const) {
      agentPrompts(lang);
      const out = (await executeTool("get_recipe", { id: "points-from-table" }, ctx)) as {
        ok: boolean;
        result?: { steps: string[]; notes: string };
      };
      expect(out.ok).toBe(true);
      const blob = out.result!.steps.join(" ");
      // connect BOTH ports (same source twice for one-table, twice-loaded for two files)
      expect(blob).toContain("geocreate");
      expect(/(same source|derselben Quelle)/i.test(blob)).toBe(true);
      expect(/(port B|Port B)/.test(blob)).toBe(true);
      // configure AFTER both inputs feed (empty selects would reject)
      expect(/(configureNode)/.test(blob)).toBe(true);
      expect(/(pointmap)/.test(blob)).toBe(true);
      // empty rows are stripped upstream (xlsxreader 0.2.0): the recipe no
      // longer mentions the removed dropEmpty toggle
      expect(blob).not.toContain("dropEmpty");
      expect(out.result!.notes).toMatch(/BOTH|BEIDE/);
      // en/de deliver the same step count
      const count = out.result!.steps.length;
      if (lang === "en") enSteps = count;
      else expect(count).toBe(enSteps);
    }
  });

  it("recipes are single-language English for every locale (no de override)", async () => {
    // the registry is initialized once with the English set
    agentPrompts("de");
    const out = (await executeTool("list_recipes", {}, ctx)) as {
      ok: boolean; result?: { recipes: Array<{ id: string; title: string }> };
    };
    const entry = out.result!.recipes.find((r) => r.id === "filter-by-data-class");
    // titles serve the model in English — not the old German merge override
    expect(entry?.title).toBeTruthy();
    expect(entry?.title).not.toContain("Datenklasse");
    expect(entry!.title.length).toBeGreaterThan(5);
    // the de recipe file is pruned to an empty set
    const deRaw = JSON.parse(
      readFileSync(resolve(__dirname, "../src/assets/agent/recipes.de.json"), "utf-8")
    ) as { recipes: unknown[] };
    expect(deRaw.recipes.length).toBe(0);
  });
});
