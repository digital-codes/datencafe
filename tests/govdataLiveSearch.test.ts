// tests for the live GovData CKAN search (add-govdata-remote-search):
// portal routing (absolute api url vs path), bbox-filtered paging over the
// spatial GeoJSON extra, facet label->URI mapping, live result contract and
// the honest failure path (no DB fallback).

import { describe, it, expect, beforeEach } from "vitest";
import { createPinia, setActivePinia } from "pinia";

setActivePinia(createPinia());

const { portalApiBase, formatUri, geometryBbox, bboxIntersects } = await import(
  "@/services/agentTools"
);
const { searchFilters } = await import("@/services/searchFilters");

// build a fetch() stub return the way TestFetch consumes it: arrayBuffer
// bytes + a content-type header
function ckanResponse(payload: unknown) {
  return {
    ok: true,
    status: 200,
    headers: new Headers({ "content-type": "application/json" }),
    arrayBuffer: async () =>
      new TextEncoder().encode(JSON.stringify(payload)).buffer as ArrayBuffer,
  };
}

// CKAN-shaped package_search answer; datasets carry extras/resources the
// same way ckan.govdata.de delivers them (verified live 2026-12-20)
function ckAnswer(count: number, datasets: unknown[]) {
  return { success: true, result: { count, results: datasets } };
}

const KARLSRUHE_POLY = {
  type: "Polygon",
  coordinates: [[[8.35, 48.95], [8.45, 48.95], [8.45, 49.1], [8.35, 49.1], [8.35, 48.95]]],
};
const KONSTANZ_POLY = {
  type: "Polygon",
  coordinates: [[[9.63, 49.7], [9.8, 49.7], [9.8, 49.8], [9.63, 49.8], [9.63, 49.7]]],
};

function ds(name: string, spatial: unknown, format = "CSV", uuid?: string) {
  return {
    name,
    id: uuid ?? `uuid-${name}`,
    title: `Titel ${name}`,
    notes: `Notizen ${name}`,
    license_id: "http://dcat-ap.de/def/licenses/cc-zero",
    num_resources: 1,
    organization: { title: "Mobilithek" },
    groups: [{ title: "Mobilität", name: "tran" }],
    resources: [{ format, download_url: `https://example.org/${name}.csv` }],
    extras: spatial == null ? [] : [{ key: "spatial", value: JSON.stringify(spatial) }],
  };
}

describe("govdata live search", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    searchFilters().clear();
  });

  it("portalApiBase: path form appends, absolute api used verbatim", async () => {
    expect(portalApiBase({ url: "https://a.b", api: "/api/3/action" })).toBe("https://a.b/api/3/action");
    expect(portalApiBase({ url: "https://a.b", api: undefined })).toBe("https://a.b/api/3/action");
    expect(portalApiBase({ url: "https://govdata.de", api: "https://ckan.govdata.de/api/3/action" })).toBe(
      "https://ckan.govdata.de/api/3/action"
    );
  });

  it("formatUri maps labels to the EU authority file-type URIs", async () => {
    expect(formatUri("CSV")).toBe("http://publications.europa.eu/resource/authority/file-type/CSV");
    expect(formatUri("geojson")).toBe("http://publications.europa.eu/resource/authority/file-type/GEOJSON");
  });

  it("geometryBbox parses the spatial GeoJSON variants; bboxIntersects", async () => {
    const p = geometryBbox(KARLSRUHE_POLY);
    expect(p).toEqual({ w: 8.35, s: 48.95, e: 8.45, n: 49.1 });
    expect(geometryBbox(JSON.stringify({ type: "Point", coordinates: [8.4, 49.0] }))).toEqual({
      w: 8.4, s: 49.0, e: 8.4, n: 49.0,
    });
    expect(geometryBbox({ type: "Feature", geometry: { type: "Point", coordinates: [8.42, 49.02] } })).toEqual({
      w: 8.42, s: 49.02, e: 8.42, n: 49.02,
    });
    expect(geometryBbox("not json")).toBeNull();
    expect(geometryBbox(null)).toBeNull();
    expect(bboxIntersects({ w: 8.3, s: 48.9, e: 8.5, n: 49.15 }, p ?? ({} as any))).toBe(true);
    expect(
      bboxIntersects({ w: 19, s: 54.5, e: 21, n: 56 }, p ?? ({} as any))
    ).toBe(false);
  });

  it("live search routes govdata to ckan.govdata.de and maps the result contract", async () => {
    const urls: string[] = [];
    (globalThis as any).fetch = async (url: string) => {
      urls.push(String(url));
      return ckanResponse(ckAnswer(440, [ds("fahrrad-konstanz", null)]));
    };
    const { executeTool } = await import("@/services/agentTools");
    const res = await executeTool(
      "search_datasets",
      { query: "fahrrad", rows: 3, where: "portal" },
      { actor: "agent", writeAllowed: false }
    );
    expect(res.ok).toBe(true);
    expect(urls[0]).toContain("https://ckan.govdata.de/api/3/action/package_search");
    expect(urls[0]).toContain("rows=3");
    const r: any = res.result;
    expect(r.total).toBe(440);
    expect(r.results[0].search).toBe("portal-live");
    expect(r.results[0].url).toBe("https://example.org/fahrrad-konstanz.csv");
    expect(r.results[0].datasetId).toBe("uuid-fahrrad-konstanz");
    expect(r.results[0].mimetype).toBe("CSV");
    expect(r.results[0].license).toContain("cc-zero");
  });

  it("fq carries tags + groups + format URIs + orgs; page maps to start", async () => {
    const urls: string[] = [];
    (globalThis as any).fetch = async (url: string) => {
      urls.push(String(url));
      return ckanResponse(ckAnswer(16, []));
    };
    const { executeTool } = await import("@/services/agentTools");
    const res = await executeTool(
      "search_datasets",
      {
        query: "fahrrad",
        where: "portal",
        tags: ["rad"],
        groups: ["tran"],
        formats: ["CSV"],
        orgs: ["open-nrw"],
        sort: "created",
        page: 2,
        rows: 25,
      },
      { actor: "agent", writeAllowed: false }
    );
    expect(res.ok).toBe(true);
    const q = new URL(urls[0]).searchParams;
    const fq = q.get("fq") ?? "";
    expect(fq).toContain('tags:"rad"');
    expect(fq).toContain('groups:("tran")');
    expect(fq).toContain(
      'res_format:("http://publications.europa.eu/resource/authority/file-type/CSV")'
    );
    expect(fq).toContain('organization:("open-nrw")');
    expect(q.get("sort")).toBe("metadata_created desc");
    expect(q.get("start")).toBe("25");
    expect(q.get("rows")).toBe("25");
  });

  it("facets return mapped labels + counts (search_facets, URI labels compact)", async () => {
    (globalThis as any).fetch = async () =>
      ckanResponse({
        success: true,
        result: {
          count: 440,
          results: [],
          search_facets: {
            res_format: {
              items: [
                {
                  name: "http://publications.europa.eu/resource/authority/file-type/CSV",
                  display_name: "CSV",
                  count: 241,
                },
                {
                  name: "http://publications.europa.eu/resource/authority/file-type/WMS_SRVC",
                  display_name: "http://publications.europa.eu/resource/authority/file-type/WMS_SRVC",
                  count: 22002,
                },
              ],
            },
            organization: {
              items: [{ name: "open-nrw", display_name: "Open.NRW", count: 106 }],
            },
          },
        },
      });
    const { executeTool } = await import("@/services/agentTools");
    const res = await executeTool(
      "search_datasets",
      { query: "fahrrad", where: "portal", facets: true },
      { actor: "agent", writeAllowed: false }
    );
    expect(res.ok).toBe(true);
    const r: any = res.result;
    expect(r.total).toBe(440);
    expect(r.facets.formats[0]).toEqual({
      value: "http://publications.europa.eu/resource/authority/file-type/CSV",
      label: "CSV",
      count: 241,
    });
    // display_name itself is the raw URI -> compacted to the suffix
    expect(r.facets.formats[1].label).toBe("WMS_SRVC");
    expect(r.facets.orgs[0]).toEqual({ value: "open-nrw", label: "Open.NRW", count: 106 });
  });

  it("bbox filter keeps only spatial-intersecting datasets and states the page bound", async () => {
    let calls = 0;
    (globalThis as any).fetch = async () => {
      calls++;
      return ckanResponse(
        ckAnswer(1548, [
          ds("karlsruhe-set", KARLSRUHE_POLY),
          ds("konstanz-set", KONSTANZ_POLY),
          ds("no-geo", null),
        ])
      );
    };
    const { executeTool } = await import("@/services/agentTools");
    const res = await executeTool(
      "search_datasets",
      {
        query: "boden",
        where: "portal",
        bbox: { w: 8.3, s: 48.95, e: 8.48, n: 49.1 },
        pages: 2,
      },
      { actor: "agent", writeAllowed: false }
    );
    expect(res.ok).toBe(true);
    const r: any = res.result;
    expect(calls).toBe(2); // bounded page set
    expect(r.bboxPages).toBe(2);
    expect(r.total).toBe(1); // local count, deduped across pages, not the API count
    expect((r.results as any[]).map((x) => x.id)).toEqual(["karlsruhe-set"]);
    expect(r.bboxPagesNote).toContain("client-side");
  });

  it("an empty second page stops the bbox loop early", async () => {
    let calls = 0;
    (globalThis as any).fetch = async () => {
      calls++;
      if (calls === 1) return ckanResponse(ckAnswer(1, [ds("karlsruhe-set", KARLSRUHE_POLY)]));
      return ckanResponse(ckAnswer(1, []));
    };
    const { executeTool } = await import("@/services/agentTools");
    const res = await executeTool(
      "search_datasets",
      { query: "boden", where: "portal", bbox: { w: 8.3, s: 48.9, e: 8.5, n: 49.2 } },
      { actor: "agent", writeAllowed: false }
    );
    expect(res.ok).toBe(true);
    const r: any = res.result;
    expect(calls).toBe(2);
    expect(r.bboxPages).toBe(2);
    expect(r.total).toBe(1);
  });

  it("API failure is explicit and never falls back to the DB", async () => {
    (globalThis as any).fetch = async () => ({
      ok: false,
      status: 502,
      headers: new Headers(),
      arrayBuffer: async () => new TextEncoder().encode("<html>down</html>").buffer as ArrayBuffer,
    });
    const { executeTool } = await import("@/services/agentTools");
    const res = await executeTool(
      "search_datasets",
      { query: "x", where: "portal" },
      { actor: "agent", writeAllowed: false }
    );
    expect(res.ok).toBe(false);
    expect(String(res.error)).toContain("GovData live search failed (govdata)");
  });

  it("the live chip routes to the live path; explicit where=db wins", async () => {
    searchFilters().setLive(true);
    const urls: string[] = [];
    const posts: any[] = [];
    const myFetch: any = async (url: string, init?: any) => {
      if (String(url).includes("/php/agentSearch.php")) {
        posts.push(JSON.parse(init.body));
        return { ok: true, status: 200, json: async () => ({ status: "ok", results: [] }) };
      }
      urls.push(String(url));
      return ckanResponse(ckAnswer(1, [ds("live-only", null)]));
    };
    (globalThis as any).fetch = myFetch;
    const { executeTool, initTools } = await import("@/services/agentTools");
    const { agentPrompts } = await import("@/services/agentPrompts");
    const { useDesignOps } = await import("@/services/designOps");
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
    const { UserStore } = await import("@/services/UserStore");
    const userStore = UserStore();
    userStore.$patch({ token: "test-token" } as any);
    (window as any).location = { hostname: "test host" } as any;
    initTools();

    const live = await executeTool(
      "search_datasets",
      { query: "spiel" },
      { actor: "agent", writeAllowed: false }
    );
    expect(live.ok).toBe(true);
    expect(urls.length).toBe(1);
    expect(urls[0]).toContain("ckan.govdata.de");
    const r: any = live.result;
    expect(r.results[0].search).toBe("portal-live");
    expect(r.results[0].filterEcho).toEqual({ scope: "govdata", live: true });
    expect(r.results[0].total ?? (r as any).total).toBeTruthy();

    // explicit db beats the chip
    searchFilters().clear();
    searchFilters().setLive(true);
    await executeTool(
      "search_datasets",
      { query: "spiel", where: "db" },
      { actor: "agent", writeAllowed: false }
    );
    expect(posts.length).toBe(1);
    expect(posts[0].live).toBeUndefined();
    expect(posts[0].formats).toBeUndefined();
  });
});
