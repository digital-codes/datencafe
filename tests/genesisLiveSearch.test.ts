// tests for the GENESIS-Online live search (add-genesis-live-search):
// portal routing to the canonical REST base, urlencoded anonymous body
// contract, row mapping + genesis-live marker, bound note, API warning
// passthrough, honest failure without DB fallback, no provenance seeding
// from url-less search rows, get_genesis_data mapping incl. provenance
// seeding of the loader url, and the configureNode gate accepting it.

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { createPinia, setActivePinia } from "pinia";

setActivePinia(createPinia());

const { executeTool, initTools, getTools } = await import("@/services/agentTools");
const { resetProvenance, isKnownUrl, noteUrl } = await import("@/services/urlProvenance");
const { useDesignOps } = await import("@/services/designOps");

const ctx = { actor: "agent" as const, writeAllowed: true };

// fake design-ops sink (agentTools.test.ts pattern): loadcsv/loadjson matter
function makeSink(calls: string[]) {
  return {
    async addNode(type: string) {
      calls.push("addNode:" + type);
      return type === "loadcsv" || type === "loadjson" ? "N1" : null;
    },
    async configureNode(id: string, currents: Record<string, unknown>) {
      calls.push(`configureNode:${id}:${JSON.stringify(Object.keys(currents))}`);
      return true;
    },
    async connectNode() {
      return null;
    },
    async removeNode() {
      return false;
    },
    async removeEdge() {
      return false;
    },
    getState() {
      return { nodes: [], edges: [] as Array<{ id: string; from: string; to: string }> };
    },
  };
}

// the genesis bridge rides the JWT login (agentSearch pattern)
async function loginTestToken() {
  const { UserStore } = await import("@/services/UserStore");
  UserStore().$patch({ token: "test-token", key: "test-key" } as any);
}

type Hit = { Code: string; Content: string; Time?: string; Valid?: string };
let findHits: Hit[] = [];

function envelope(extra: Record<string, unknown> = {}) {
  return {
    Ident: { Service: "find", Method: "find" },
    Status: { Code: 0, Content: "erfolgreich", Type: "Information" },
    Parameter: { term: "t", category: "Tabellen" },
    Tables: findHits,
    Statistics: null,
    Copyright: "© Statistisches Bundesamt (Destatis), 2026",
    ...extra,
  };
}

function stubFetch(handler: (url: string, init?: RequestInit) => Promise<Response>) {
  vi.stubGlobal("fetch", vi.fn(handler) as any);
}

const restBase = "https://genesis.destatis.de/genesisWS/rest/2020/find/find";
const loaderUrl = "http://localhost/php/genesisData.php?service=json&name=61111-0001&language=de";

beforeEach(() => {
  initTools();
  resetProvenance();
  findHits = [];
});
afterEach(() => {
  vi.unstubAllGlobals();
  resetProvenance();
});

describe("destatis live search routing + contract", () => {
  beforeEach(() => {
    findHits = [
      { Code: "61111-0001", Content: "Verbraucherpreisindex: Deutschland, Jahre", Time: "", Valid: "true" },
      { Code: "61111-0002", Content: "Verbraucherpreisindex: Deutschland, Monate" },
    ];
    stubFetch(async () => new Response(JSON.stringify(envelope()), { status: 200 }));
  });

  it("routes portal:destatis to the canonical REST base, urlencoded, NO credentials", async () => {
    const fetchMock = (global as any).fetch;
    const r = await executeTool("search_datasets", { query: "Verbraucherpreisindex", portal: "destatis" }, ctx);
    expect(r.ok).toBe(true);
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url).startsWith(restBase)).toBe(true);
    const body = String(init.body);
    expect(body.startsWith("term=")).toBe(true); // urlencoded, never JSON
    expect(body).toContain("category=Tabellen");
    expect(body).not.toContain("username=");
    expect(body).not.toContain("password=");
    const rows = r.result as Array<any>;
    expect(rows.length).toBe(2);
    expect(rows[0].id).toBe("61111-0001");
    expect(rows[0].portal).toBe("destatis");
    expect(rows[0].search).toBe("genesis-live");
    expect(rows[1].valid).toBe("true"); // default flows in
  });

  it("maps the Statistiken category + en language", async () => {
    stubFetch(async () =>
      new Response(
        JSON.stringify(
          envelope({ Tables: null, Statistics: [{ Code: "61111", Content: "Verbraucherpreisindex für Deutschland" }] })
        ),
        { status: 200 }
      )
    );
    const r = await executeTool(
      "search_datasets",
      { query: "Verbraucherpreis", portal: "destatis", category: "Statistiken", language: "en" },
      ctx
    );
    const rows = r.result as Array<any>;
    expect(rows[0].id).toBe("61111");
    expect(rows[0].title).toContain("Verbraucherpreisindex für Deutschland");
  });

  it("rides the bound note on the last row when pagelength is reached", async () => {
    findHits = Array.from({ length: 5 }, (_, i) => ({ Code: `61111-000${i}`, Content: "T" }));
    const r = await executeTool(
      "search_datasets",
      { query: "t", portal: "destatis", rows: 5 },
      ctx
    );
    const rows = r.result as Array<any>;
    expect(String(rows[4].note)).toContain("weitere Treffer möglich");
    expect(rows[3].note).toBeUndefined();
  });

  it("maps an API warning (Code 22) to a note, not a failure", async () => {
    stubFetch(async () =>
      new Response(
        JSON.stringify(
          envelope({
            Status: {
              Code: 22,
              Content: "erfolgreich (Mindestens ein Parameter enthält ungültige Werte. Er wurde angepasst.: KATEGORIE)",
              Type: "Warnung",
            },
            Tables: findHits = [{ Code: "61111-0001", Content: "T" }],
          })
        ),
        { status: 200 }
      )
    );
    const r = await executeTool("search_datasets", { query: "Verbraucherpreis", portal: "destatis" }, ctx);
    const rows = r.result as Array<any>;
    expect(r.ok).toBe(true);
    expect(rows.length).toBe(1);
    expect(String(rows[0].apiNote)).toContain("KATEGORIE");
  });

  it("fails honestly without any DB fallback when the API answers Code 15", async () => {
    stubFetch(async () =>
      new Response(JSON.stringify({ Code: 15, Content: "Sie sind nicht berechtigt …", Type: "ERROR" }), { status: 200 })
    );
    const r = await executeTool("search_datasets", { query: "x", portal: "destatis" }, ctx);
    expect(r.ok).toBe(false);
    expect(String(r.error)).toMatch(/GENESIS live search failed/);
  });

  it("never seeds provenance from url-less genesis rows", async () => {
    await executeTool("search_datasets", { query: "t", portal: "destatis" }, ctx);
    expect(isKnownUrl(restBase)).toBe(false);
    expect(isKnownUrl("https://genesis.destatis.de/genesisWS/rest/2020/data/table")).toBe(false);
  });
});

describe("get_genesis_data tool", () => {
  it("maps the bridge answer (preview + counts + loader url + attribution) and seeds provenance", async () => {
    await loginTestToken();
    stubFetch(async () =>
      new Response(
        JSON.stringify({
          status: "ok",
          code: "61111-0001",
          language: "de",
          title: "Verbraucherpreisindex für Deutschland",
          rows: 34,
          columns: ["Jahr", "Verbraucherpreisindex (2020=100)", "Veränderung zum Vorjahr (in (%))"],
          rowSample: [
            ["1991", "61,9", "."],
            ["1992", "65,0", "+5,0"],
            ["1993", "67,9", "+4,5"],
          ],
          attribution: "© Statistisches Bundesamt (Destatis), 2026",
          loaderUrl,
          url: loaderUrl,
          statusNote: "",
        }),
        { status: 200 }
      )
    );
    const r = await executeTool("get_genesis_data", { code: "61111-0001" }, ctx);
    expect(r.ok).toBe(true);
    const out = r.result as any;
    expect(out.rows).toBe(34);
    expect(out.rowSample.length).toBe(3);
    expect(out.attribution).toContain("Statistisches Bundesamt");
    expect(out.loaderUrl).toBe(out.url);
    expect(isKnownUrl(loaderUrl)).toBe(true); // noteResultUrls saw the url key
  });

  it("refuses fabricated codes before any network call (invalid-action pattern)", async () => {
    stubFetch(async () => new Response("{}", { status: 200 }));
    const r = await executeTool("get_genesis_data", { code: "not-a-code" }, ctx);
    expect(r.ok).toBe(false);
    expect(String(r.error)).toMatch(/invalid GENESIS table code/);
    expect((global as any).fetch.mock.calls.length).toBe(0);
  });

  it("surfaces the bridge server error verbatim (named setup)", async () => {
    await loginTestToken();
    stubFetch(async () =>
      new Response(
        JSON.stringify({
          status: "error",
          error:
            "GENESIS-Konto nicht konfiguriert: [GENESIS] username/password in der Deployment-Config (config.ini) setzen — ohne Server nur die anonyme Suche",
        }),
        { status: 503 }
      )
    );
    const r = await executeTool("get_genesis_data", { code: "61111-0001" }, ctx);
    expect(r.ok).toBe(false);
    expect(String(r.error)).toMatch(/GENESIS-Konto nicht konfiguriert/);
  });
});

describe("loader provenance for the genesis bridge url", () => {
  it("lets configureNode accept the loader url returned by get_genesis_data", async () => {
    const calls: string[] = [];
    useDesignOps().register(makeSink(calls) as any);
    noteUrl(loaderUrl, "search"); // what the tool result seeding does
    const added = await executeTool("addNode", { type: "loadjson" }, ctx);
    expect(added.ok).toBe(true);
    const conf = await executeTool("configureNode", { id: "N1", currents: { url: loaderUrl } }, ctx);
    expect(conf.ok).toBe(true);
    expect(calls.some((c) => c.startsWith("configureNode:N1:"))).toBe(true);
  });

  it("still refuses an invented genesis loader url that was never returned", async () => {
    const calls: string[] = [];
    useDesignOps().register(makeSink(calls) as any);
    await executeTool("addNode", { type: "loadjson" }, ctx);
    const conf = await executeTool(
      "configureNode",
      { id: "N1", currents: { url: "http://localhost/php/genesisData.php?service=json&name=99999-9999&language=de" } },
      ctx
    );
    expect(conf.ok).toBe(false);
    expect(String(conf.error)).toMatch(/url not from a verified source/);
  });
});
