// tests for the structured-data scope chip + the genesis scope routing
// (agent-pane-reset-scope-chips): govdata fq OR-unions the loader-backed
// kinds, the DB scope narrows rows by mimetype client-side, genesis stays
// table-shaped (chip no-effect) and the genesis scope chip routes the
// destatis dispatch.

import { describe, it, expect, beforeEach } from "vitest";
import { createPinia, setActivePinia } from "pinia";

// TestFetch instantiates stores at module scope — set up Pinia FIRST
setActivePinia(createPinia());

const { searchFilters, STRUCTURED_FORMATS } = await import(
  "@/services/searchFilters"
);
const { isStructuredMime, formatUri } = await import("@/services/agentTools");
const { UserStore } = await import("@/services/UserStore");
const { agentPrompts } = await import("@/services/agentPrompts");
const { useDesignOps } = await import("@/services/designOps");

function ckanJson(payload: unknown) {
  return {
    ok: true,
    status: 200,
    headers: new Headers({ "content-type": "application/json" }),
    arrayBuffer: async () =>
      new TextEncoder().encode(JSON.stringify(payload)).buffer as ArrayBuffer,
  };
}

function dbJson(payload: unknown) {
  return { ok: true, status: 200, json: async () => payload };
}

function ckanAnswer(count: number, datasets: unknown[]) {
  return { success: true, result: { count, results: datasets } };
}

function ds(name: string, format = "CSV") {
  return {
    name,
    id: `uuid-${name}`,
    title: `Titel ${name}`,
    notes: `Notizen ${name}`,
    license_id: "http://dcat-ap.de/def/licenses/cc-zero",
    num_resources: 1,
    organization: { title: "Mobilithek" },
    groups: [{ title: "Mobilität", name: "tran" }],
    resources: [{ format, download_url: `https://example.org/${name}.csv` }],
    extras: [],
  };
}

async function bootstrapTools(stub: (url: string, init?: any) => any) {
  (globalThis as any).fetch = stub as any;
  const { executeTool, initTools } = await import("@/services/agentTools");
  agentPrompts("en");
  useDesignOps().register({
    addNode: async () => null,
    configureNode: async () => false,
    connectNode: async () => null,
    removeNode: async () => false,
    removeEdge: async () => false,
    getState: () => ({ nodes: [], edges: [], journal: [] }),
    getPreview: () => [],
    getCatalog: () => ({ classnames: [] }),
    getPorts: () => [],
  } as any);
  const userStore = UserStore();
  userStore.$patch({ token: "test-token" } as any);
  (window as any).location = { hostname: "test host" } as any;
  initTools();
  return executeTool;
}

describe("structured-only searching (chip removed)", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    searchFilters().clear();
  });

  it("isStructuredMime matches the loader-backed kinds tolerantly", () => {
    expect(isStructuredMime("CSV")).toBe(true);
    expect(isStructuredMime("GeoJSON")).toBe(true);
    expect(isStructuredMime("application/json")).toBe(true);
    expect(isStructuredMime("xlsx")).toBe(true);
    expect(isStructuredMime("application/pdf")).toBe(false);
    expect(isStructuredMime(undefined)).toBe(false);
  });

  it("govdata live search unions the structured kinds into the fq UNCONDITIONALLY", async () => {
    searchFilters().setScope("govdata");
    const urls: string[] = [];
    const executeTool = await bootstrapTools((url: string) => {
      urls.push(String(url));
      return ckanJson(ckanAnswer(1, [ds("csv-only")]));
    });
    const r: any = await executeTool(
      "search_datasets",
      { query: "spiel" },
      { actor: "agent", writeAllowed: false }
    );
    if (!r.ok) console.log("GOVDATA tool error:", r.error);
    expect(r.ok).toBe(true);
    expect(urls.length).toBe(1);
    const fq = decodeURIComponent(new URL(urls[0]).searchParams.get("fq") ?? "");
    for (const kind of STRUCTURED_FORMATS) {
      expect(fq).toContain(formatUri(kind));
    }
    const rows = (r.result as any).results ?? [];
    expect(rows[0].filterEcho).toEqual({
      scope: "govdata",
      live: true,
    });
  });

  it("explicit tool formats still win over the structured union", async () => {
    searchFilters().setScope("govdata");
    const urls: string[] = [];
    const executeTool = await bootstrapTools((url: string) => {
      urls.push(String(url));
      return ckanJson(ckanAnswer(0, []));
    });
    const r: any = await executeTool(
      "search_datasets",
      { query: "spiel", formats: ["shp"] },
      { actor: "agent", writeAllowed: false }
    );
    if (!r.ok) console.log("FMT tool error:", r.error);
    expect(r.ok).toBe(true);
    const fq = decodeURIComponent(new URL(urls[0]).searchParams.get("fq") ?? "");
    expect(fq).toContain(formatUri("shp"));
    expect(fq).not.toContain(formatUri("geojson"));
  });

  it("db rows pass through as the server filters (no client narrowing, no echo)", async () => {
    const posts: any[] = [];
    const db = {
      status: "ok",
      results: [
        // the SERVER filters now — a pdf row that still arrives (mocked
        // backend without the filter) PASSES THROUGH (no client echo)
        { title: "Karte", mimetype: "application/pdf", url: "https://a/x.pdf" },
        { title: "Tabelle", mimetype: "CSV", url: "https://a/y.csv" },
      ],
    };
    const executeTool = await bootstrapTools((url: string, init?: any) => {
      if (String(url).includes("/php/agentSearch.php")) {
        posts.push(JSON.parse(init.body));
        return dbJson(db);
      }
      return ckanJson(ckanAnswer(0, []));
    });
    const r: any = await executeTool(
      "search_datasets",
      { query: "schuldaten" },
      { actor: "agent", writeAllowed: false }
    );
    if (!r.ok) console.log("DB tool error:", r.error);
    expect(r.ok).toBe(true);
    expect(posts.length).toBe(1);
    // the DB branch returns the rows as a bare result array — NO client
    // narrowing, NO structured restriction in the payload, NO echo
    const out = Array.isArray(r.result) ? r.result : ((r.result ?? {}).results ?? []);
    expect(out.map((x: any) => x.title)).toEqual(["Karte", "Tabelle"]);
    expect(out[0].filterEcho).toBeUndefined();
    expect(posts[0].structured).toBeUndefined();

// (no-chip pass-through is pinned by every pre-existing all-chips-off search test)
  });
});

describe("genesis scope chip routing", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    searchFilters().clear();
  });

  it("the genesis scope chip routes the search to the destatis portal", async () => {
    searchFilters().setScope("genesis");
    const urls: string[] = [];
    const dbPosts: string[] = [];
    const executeTool = await bootstrapTools((url: string, init?: any) => {
      urls.push(String(url));
      if (String(url).includes("/php/agentSearch.php") && init?.body) {
        dbPosts.push(String(init.body));
        return dbJson({ status: "ok", results: [] });
      }
      // destatis answers fetch().json() shaped (find/find envelope)
      return {
        ok: true,
        status: 200,
        json: async () => ({ results: [] }),
        arrayBuffer: async () =>
          new TextEncoder().encode(JSON.stringify({ results: [] })).buffer as ArrayBuffer,
      };
    });
    const r: any = await executeTool(
      "search_datasets",
      { query: "61241-0001" },
      { actor: "agent", writeAllowed: false }
    );
    if (!r.ok) console.log("genesis tool error:", r.error);
    expect(r.ok).toBe(true);
    expect(urls.length).toBe(1);
    expect(urls[0]).toContain("genesis.destatis.de");
    expect(urls[0]).toContain("find/find");
    expect(dbPosts.length).toBe(0); // never narrowed through the DB payload
  });
});
