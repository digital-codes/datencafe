// agent tool registry (phase 08): the tools a small model can call, each
// with an MCP-shaped manifest {name, description, inputSchema} and a
// validated implementation over the app's own paths (designOps sink) or
// the phase-05 fetch stack (direct -> same-origin corsProxy).
//
// Prompt text comes from the prompts JSON loader (spec: nothing verbatim
// in code) — the descriptions are injected via setToolDescriptions().
// Write tools are gated: execute() refuses them without writeAllowed.

import { useDesignOps } from "@/services/designOps";
import { useJournal } from "@/services/journal";
import testFetch from "@/services/TestFetch";
import { sniffDelimiter, parseCsv } from "@/services/csvParse";
import { searchFilters } from "@/services/searchFilters";
import { noteUrl, isKnownUrl, normalizeUrl, type UrlSource } from "@/services/urlProvenance";
import datasetTemplate from "@/assets/datasets.template.json";

export interface ToolManifest {
  name: string;
  description: string;
  inputSchema: {
    type: "object";
    properties: Record<string, unknown>;
    required?: string[];
  };
}

export interface ToolContext {
  actor: "agent";
  // writes only run after an approved plan (or a single-op direct run)
  writeAllowed: boolean;
}

type ToolHandler = (args: Record<string, unknown>, ctx: ToolContext) => Promise<unknown>;

export interface Tool {
  name: string;
  description: string;
  inputSchema: ToolManifest["inputSchema"];
  write: boolean;
  execute: ToolHandler;
}

// portal configuration (committed template, filled per deployment): CKAN
// base urls + curated recommendation entries
export interface DatasetTemplate {
  portals: Array<{ id: string; name: string; url: string; api?: string; type?: string }>;
  recommended: Array<Record<string, unknown>>;
}

export function loadDatasetTemplate(): DatasetTemplate {
  return datasetTemplate as DatasetTemplate;
}

// ---- URL provenance (add-url-provenance-guard)

// collect resource urls from a tool result blob (result rows and their
// distributions/variants/results arrays) into the provenance registry —
// called ONLY on successful tool results, so a failed fetch never makes a
// fabricated url count as verified
function noteResultUrls(value: unknown, depth = 0): void {
  if (depth > 3 || value == null) return;
  if (Array.isArray(value)) {
    value.slice(0, 50).forEach((v) => noteResultUrls(v, depth + 1));
    return;
  }
  if (typeof value === "object") {
    const o = value as Record<string, unknown>;
    const u = o["url"];
    if (typeof u === "string") noteUrl(u, "search");
    for (const k of ["distributions", "variants", "resources", "results"]) {
      if (o[k] !== undefined) noteResultUrls(o[k], depth + 1);
    }
  }
}

// sticky provenance seeds: curated catalogue resource links. Portal base
// urls are deliberately NOT tracked — a known host never vouches for an
// invented dataset path under it.
function seedCatalogueUrls(): void {
  const source: UrlSource = "catalogue";
  for (const rec of loadDatasetTemplate().recommended) {
    const u = (rec as Record<string, unknown>)["resource"];
    if (typeof u === "string") noteUrl(u, source);
  }
}

// ------------------------------------------------------------- read stack

// direct -> same-origin corsProxy (phase-05 pattern; the manual bridge is
// a node-load concern, not a tool concern). Returns umlaut-decoded text or
// throws. TestFetch hands back raw bytes since the loader UTF-8 change.
async function fetchText(url: string): Promise<string> {
  const { decodeText, toBytes } = await import("@/services/textDecode");
  const direct = await testFetch(url, "csv");
  if (direct.success) return decodeText(toBytes(direct.data as ArrayBuffer));
  const proxied = await testFetch(url, "csv", true);
  if (proxied.success) return decodeText(toBytes(proxied.data as ArrayBuffer));
  throw new Error(`fetch failed for ${url}`);
}

// umlaut-safe byte decode + JSON.parse; a broken payload throws exactly
// like the former r.json() path did (success:false -> fall through)
async function parseJson(data: ArrayBuffer | Uint8Array | string): Promise<any> {
  const { decodeText, toBytes } = await import("@/services/textDecode");
  return JSON.parse(decodeText(toBytes(data)));
}

async function fetchJson(url: string): Promise<any> {
  try {
    const direct = await testFetch(url, "json");
    if (direct.success) return await parseJson(direct.data as ArrayBuffer);
  } catch { /* same as a failed fetch: fall through to the proxied try */ }
  try {
    const proxied = await testFetch(url, "json", true);
    if (proxied.success) return await parseJson(proxied.data as ArrayBuffer);
  } catch { /* fall through */ }
  throw new Error(`fetch failed for ${url}`);
}

// agent search endpoint (same origin; JWT like the other /php endpoints)
async function callAgentSearch(payload: Record<string, unknown>): Promise<any> {
  const { UserStore } = await import("@/services/UserStore");
  const userStore = UserStore();
  if (!userStore.exists()) throw new Error("not logged in");
  const token = await userStore.getToken();
  const base = window.location.hostname.includes("localhost")
    ? (await import("@/services/GlobalDefs")).DEVPROXY
    : "";
  const r = await fetch(`${base}/php/agentSearch.php`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  });
  if (!r.ok) throw new Error(`agentSearch ${r.status}`);
  return await r.json();
}

// related-dataset endpoint (add-faceted-dataset-search): siblings /
// similar / equivalents by seed document id; same JWT gate as the search
async function callAgentRelated(payload: Record<string, unknown>): Promise<any> {
  const { UserStore } = await import("@/services/UserStore");
  const userStore = UserStore();
  if (!userStore.exists()) throw new Error("not logged in");
  const token = await userStore.getToken();
  const base = window.location.hostname.includes("localhost")
    ? (await import("@/services/GlobalDefs")).DEVPROXY
    : "";
  const r = await fetch(`${base}/php/agentRelated.php`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  });
  if (!r.ok) {
    let msg = `agentRelated ${r.status}`;
    try {
      const j = await r.json();
      if (j?.error) msg = String(j.error);
    } catch { /* status-only */ }
    throw new Error(msg);
  }
  return await r.json();
}

// thin facets read for the pane (chip bootstrap): facets-only request,
// no binding on the model — exported for AgentPane
export async function fetchFacets(match = ""): Promise<Record<string, any>> {
  const r = await callAgentSearch({ query: "", rows: 0, facets: true, facetPackage: match });
  return r?.facets ?? {};
}

const truncate = (s: unknown, n: number) =>
  String(s ?? "").length > n ? String(s).slice(0, n) + "…" : String(s ?? "");

// geo two-port contract at wire time (owner request 2026-12-16, change
// geo-points-from-table): when a geocreate still misses its coordinates input
// (port B), the connectNode tool result carries a tip naming it and the
// same-source-to-both-ports allowance; derived from getState — no signature
// change in designOps.connectNode, no tip for other classes or fed nodes
function geoConnectTip(
  ops: ReturnType<typeof useDesignOps>,
  to: string
): string | undefined {
  try {
    const state = ops.getState();
    const node = state.nodes.find((n) => n.id === to);
    if (!node || (node as any).classname !== "geocreate") return undefined;
    const incoming = state.edges.filter((e) => e.to === to);
    if (incoming.length === 0 || incoming.length >= 2) return undefined;
    return (
      "geocreate needs BOTH inputs: port A = properties frame, port B = coordinates frame. " +
      "The coordinates input (port B) is still missing — connecting the SAME source node to both ports " +
      "is fine (single table with coordinate columns), otherwise wire a separate coordinate table."
    );
  } catch (e) {
    return undefined;
  }
}

// --------------------------------------------------------- CKAN backends

// chip filters: chips win only where the model set NO explicit argument
// (spec precedence: explicit tool arguments override chips); the merged
// scope rides the payload and is stamped onto the rows as filterEcho so
// the model can confirm the actual search scope honestly
function mergeChipFilters(args: {
  portal?: string;
  portals?: string[];
  locations?: string[];
  groups?: string[];
  packages?: string[];
}): Record<string, unknown> {
  const chips = searchFilters().active();
  const merged: Record<string, unknown> = {};
  const echo: Record<string, unknown> = {};
  const take = (key: "portal" | "portals" | "locations" | "groups" | "packages", val: unknown) => {
    merged[key] = val;
    if (key === "packages") return; // echo only the chip-visible dimensions
    echo[key] = val;
  };
  // explicit arguments always win over chips
  if (args.portal) take("portal", args.portal);
  else if (chips.portal) take("portals", [chips.portal]);
  if (args.portals?.length) take("portals", args.portals);
  if (args.locations) take("locations", args.locations);
  else if (chips.locations?.length) take("locations", chips.locations);
  if (args.groups) take("groups", args.groups);
  else if (chips.groups?.length) take("groups", chips.groups);
  if (args.packages?.length) take("packages", args.packages);
  if (Object.keys(echo).length > 0) merged.filterEcho = echo;
  return merged;
}

async function ckanSearch(
  query: string,
  opts: {
    rows?: number;
    tags?: string[];
    portal?: string;
    where?: "db" | "portal";
    portals?: string[];
    locations?: string[];
    groups?: string[];
    packages?: string[];
    facets?: boolean;
    facetPackage?: string;
    category?: string;
    language?: string;
  }
) {
  const tpl = loadDatasetTemplate();
  const portal =
    tpl.portals.find((p) => p.id === (opts.portal ?? "")) ?? tpl.portals[0];
  if (!portal) throw new Error("no dataset portal configured");
  // GENESIS branch (add-genesis-live-search): the destatis portal is only
  // a live search (no corpus import exists) — facet counts and the DB
  // fallback never apply; scope switches here on the portal TYPE.
  if ((portal as any).type === "genesis") {
    if (opts.facets) throw new Error("facet counts exist only for the indexed corpus — call search_datasets without facets for the GENESIS live search");
    return destatisSearch(portal, query, opts);
  }
  // DB-first (owner decision 2026-12-15): the default mode queries the
  // indexed Postgres corpus (hybrid vector/trigram); the live portal
  // keyword search runs only on the explicit where="portal" or as the
  // graceful fallback below. Facet requests (facets: true) stay on the
  // indexed corpus — facet counts cannot come from a live portal.
  if (opts.where !== "portal" || opts.facets) {
    try {
      // server-side hybrid search (pgvector + pg_trgm), bounded like Solr
      const chips = mergeChipFilters(opts);
      const r = await callAgentSearch({
        query,
        ...(opts.portal ? { portal: opts.portal } : {}),
        rows: opts.rows ?? 6,
        tags: opts.tags ?? [],
        ...(opts.facets ? { facets: true, facetPackage: opts.facetPackage ?? "" } : {}),
        ...chips,
      });
      const results: Array<Record<string, unknown>> = (r as any).results ?? [];
      const echo = chips.filterEcho as Record<string, unknown> | undefined;
      const mapped = results.map((row: Record<string, unknown>) => ({
        ...row,
        search: "db",
        ...(echo ? { filterEcho: echo } : {}),
      }));
      if (opts.facets) {
        return { results: mapped, facets: (r as any).facets ?? null };
      }
      return mapped;
    } catch (e) {
      // facets never fall back to a live keyword search (no facet counts
      // without the index) — surface the degradation honestly instead
      if (opts.facets) throw e;
      // degrade to keyword search with a note (spec: graceful)
      const results = await ckanKeywordSearch(portal, query, opts);
      return results.map((row: Record<string, unknown>) => ({
        ...row,
        note: "vector search unavailable, keyword fallback",
      }));
    }
  }
  return ckanKeywordSearch(portal, query, opts);
}

// GENESIS-Online live search (add-genesis-live-search): the Statistische
// Bundesamt database is far too large for a corpus import; `find/find` is
// the ONE anonymous-open REST service (POST urlencoded; credentials ride
// as HTTP headers only and are never sent from the browser). CORS is an
// origin echo (verified), so browser-direct works with a same-origin
// genesisData.php passthrough fallback where a deployment provides it.
// The API has no page/total semantics: one bounded request, the bound
// note rides the LAST row when pagelength is reached (honest hint).
async function destatisSearch(
  portal: { id: string; name: string; url: string; api?: string },
  query: string,
  opts: { rows?: number; tags?: string[]; category?: string; language?: string }
) {
  const category = opts.category === "Statistiken" ? "Statistiken" : "Tabellen";
  const language = opts.language === "en" ? "en" : "de";
  const pagelength = Math.min(Math.max(opts.rows ?? 50, 1), 200);
  const form = new URLSearchParams({
    term: query,
    category,
    pagelength: String(pagelength),
    language,
  });
  const base = String(portal.api ?? "https://genesis.destatis.de/genesisWS/rest/2020").replace(/\/$/, "");
  let data: any = null;
  try {
    const r = await fetch(`${base}/find/find`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: form.toString(),
    });
    if (r.ok) data = await r.json();
  } catch {
    /* browser-CORS or network hiccup: try the same-origin passthrough */
  }
  if (!data) data = await callGenesisData({ service: "find", term: query, category, pagelength, language });
  const status = data?.Status ?? data; // the API ships top-level error envelopes, too
  if (status.Type === "ERROR") {
    throw new Error(
      `GENESIS live search failed (Code ${status.Code ?? "?"}): ${String(status.Content ?? "").slice(0, 120)} — ` +
        "anonymous find/find only needs no account; a persistent Code 15 hints at a server/proxy setup"
    );
  }
  const warning = status.Type === "Warnung" ? `API-Hinweis (Code ${status.Code}): ${status.Content}` : "";
  const hits = Array.isArray(data?.[category === "Statistiken" ? "Statistics" : "Tables"])
    ? data[category === "Statistiken" ? "Statistics" : "Tables"]
    : [];
  return hits.map((h: any, i: number) => ({
    portal: portal.id,
    id: String(h.Code ?? ""),
    datasetId: String(h.Code ?? ""),
    title: truncate(h.Content, 140),
    time: String(h.Time ?? ""),
    valid: String(h.Valid ?? "true"),
    search: "genesis-live",
    ...(i === hits.length - 1 && hits.length >= pagelength
      ? { note: `weitere Treffer möglich — Suchbegriff eingrenzen (max ${pagelength} Treffer angezeigt)` }
      : {}),
    ...(i === hits.length - 1 && warning ? { apiNote: warning } : {}),
  }));
}

// same-origin genesisData.php bridge (JWT like agentSearch; the file
// service is the only open one — loaders ride DcNode.fetchFile directly)
async function callGenesisData(payload: Record<string, unknown>): Promise<any> {
  const { UserStore } = await import("@/services/UserStore");
  const userStore = UserStore();
  if (!userStore.exists()) throw new Error("not logged in");
  const token = await userStore.getToken();
  const base = window.location.hostname.includes("localhost")
    ? (await import("@/services/GlobalDefs")).DEVPROXY
    : "";
  const r = await fetch(`${base}/php/genesisData.php?service=${encodeURIComponent(String(payload.service ?? ""))}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  });
  if (!r.ok) {
    let msg = `genesisData ${r.status}`;
    try {
      const j = await r.json();
      if (j?.error) msg = String(j.error);
    } catch {
      /* status-only */
    }
    throw new Error(msg);
  }
  return await r.json();
}

async function ckanKeywordSearch(
  portal: { id: string; name: string; url: string; api?: string },
  query: string,
  opts: { rows?: number; tags?: string[] }
) {
  const params = new URLSearchParams();
  params.set("q", query);
  params.set("rows", String(Math.min(Math.max(opts.rows ?? 6, 1), 25)));
  if (opts.tags && opts.tags.length > 0) {
    params.set("fq", "tags:" + opts.tags.map((t) => `"${t}"`).join(" OR "));
  }
  const data = await fetchJson(`${portal.url}${portal.api ?? "/api/3/action"}/package_search?${params}`);
  if (!data?.success) throw new Error("CKAN search refused");
  return (data.result?.results ?? []).slice(0, 10).map((d: any) => ({
    portal: portal.id,
    id: d.name,
    title: truncate(d.title, 120),
    notes: truncate(d.notes, 200),
    license: d.license_id ?? "",
    resources: d.num_resources ?? 0,
  }));
}

// ------------------------------------------------------------ tool set

export function buildTools(): Tool[] {
  const ops = useDesignOps;
  return [
    {
      name: "getCatalog",
      description: "",
      write: false,
      inputSchema: { type: "object", properties: {} },
      execute: async () => ops().getCatalog(),
    },
    {
      name: "getState",
      description: "",
      write: false,
      inputSchema: { type: "object", properties: {} },
      execute: async () => ops().getState(),
    },
    {
      name: "getPreview",
      description: "",
      write: false,
      inputSchema: {
        type: "object",
        properties: { nodeId: { type: "string", description: "node id (default: all)" } },
      },
      execute: async (args) => ops().getPreview(args.nodeId ? String(args.nodeId) : undefined),
    },
    {
      name: "peek_dataset",
      description: "",
      write: false,
      inputSchema: {
        type: "object",
        properties: { url: { type: "string" } },
        required: ["url"],
      },
      execute: async (args) => {
        const url = String(args.url ?? "");
        if (!/^https?:\/\//i.test(url)) throw new Error("invalid resource url");
        const text = await fetchText(url);
        // provenance: the peeked url counts as seen (fetchText succeeded)
        noteUrl(url, "search");
        // JSON sniff BEFORE the CSV path (owner live report 2026-12-13: a
        // .json URL CSV-parsed into garbage, hiding that it is a
        // FeatureCollection — the model planned loadjson, which refuses):
        // decide the FORMAT for the model, never guess a loader
        if (/^\s*[[{]/.test(text)) {
          try {
            const parsed = JSON.parse(text);
            if (parsed?.type?.toLowerCase() === "featurecollection" && Array.isArray(parsed.features)) {
              const feats = parsed.features as Array<any>;
              const props = feats[0]?.properties ?? {};
              return {
                url,
                format: "geojson",
                type: "FeatureCollection",
                features: feats.length,
                columns: ["geometry", ...Object.keys(props)],
                rows: feats.slice(0, 3).map((f: any) => ({ ...(f?.properties ?? {}), geometry: f?.geometry?.type ?? "?" })),
                hint: "GeoJSON FeatureCollection — use the loadgeo loader; loadjson REFUSES FeatureCollections",
              };
            }
            const keys = Array.isArray(parsed)
              ? [...new Set(parsed.slice(0, 3).flatMap((r: any) => Object.keys(r ?? {})))]
              : Object.keys(parsed);
            return {
              url,
              format: "json",
              columns: keys.slice(0, 12),
              rows: Array.isArray(parsed) ? parsed.slice(0, 3) : [parsed],
              hint: "JSON — use loadjson (warns and refuses FeatureCollections)",
            };
          } catch {
            /* not JSON after all — fall through to the CSV path */
          }
        }
        const delim = sniffDelimiter(text.slice(0, 4000));
        const rows = parseCsv(text, { delimiter: delim });
        if (rows.length === 0) throw new Error("resource has no rows");
        const header = rows[0];
        const sample = rows.slice(1, 4);
        // infer dtypes from the sample (number else string)
        const types = header.map((_, c) => {
          const vals = sample.map((r) => r[c]);
          const nums = vals.filter((v) => v !== "" && !isNaN(Number(v)));
          return nums.length === vals.filter((v) => v !== "").length && nums.length > 0
            ? "number"
            : "string";
        });
        return { url, format: "csv", delimiter: delim, columns: header, types, rows: sample.slice(0, 3) };
      },
    },
    {
      name: "search_datasets",
      description: "",
      write: false,
      inputSchema: {
        type: "object",
        properties: {
          query: { type: "string" },
          rows: { type: "number" },
          tags: { type: "array", items: { type: "string" } },
          portal: {
            type: "string",
            description:
              "portal id from datasets template — destatis runs the anonymous GENESIS-Online live search (tables/statistics codes)",
          },
          portals: {
            type: "array",
            items: { type: "string" },
            description: "portal ids to scope to (OR list)",
          },
          locations: {
            type: "array",
            items: { type: "string" },
            description: "location values (cities, e.g. karlsruhe) to scope to",
          },
          groups: {
            type: "array",
            items: { type: "string" },
            description: "CKAN group slugs (regi, envi, tran, educ, ...) to scope to",
          },
          packages: {
            type: "array",
            items: { type: "string" },
            description: "exact package names to scope to",
          },
          facets: {
            type: "boolean",
            description:
              "also return facet counts (portal/location/group) under the active filters; facetPackage + match string returns <=10 package typeahead values",
          },
          facetPackage: { type: "string", description: "match string for the package typeahead facet" },
          where: {
            type: "string",
            enum: ["db", "portal"],
            description:
              'db (default) = search the indexed search database; portal = live keyword search in the open-data portal (only when the user explicitly asks for portal contents; never with facets)',
          },
          category: {
            type: "string",
            description:
              'GENESIS-Online object category for portal:"destatis" (live search): Tabellen (default) or Statistiken',
          },
          language: {
            type: "string",
            description: "content language for the destatis GENESIS live search (de default, en)",
          },
        },
        required: ["query"],
      },
      execute: async (args) => {
        const result = await ckanSearch(String(args.query ?? ""), {
          rows: args.rows ? Number(args.rows) : undefined,
          tags: Array.isArray(args.tags) ? (args.tags as string[]) : undefined,
          portal: args.portal ? String(args.portal) : undefined,
          where: args.where === "portal" ? "portal" : "db",
          portals: Array.isArray(args.portals) ? (args.portals as string[]) : undefined,
          locations: Array.isArray(args.locations) ? (args.locations as string[]) : undefined,
          groups: Array.isArray(args.groups) ? (args.groups as string[]) : undefined,
          packages: Array.isArray(args.packages) ? (args.packages as string[]) : undefined,
          facets: args.facets === true,
          facetPackage: args.facetPackage ? String(args.facetPackage) : undefined,
          category: args.category ? String(args.category) : undefined,
          language: args.language ? String(args.language) : undefined,
        });
        noteResultUrls(result);
        return result;
      },
    },
    {
      // related datasets (add-faceted-dataset-search): combinations for the
      // chat assistant — sibling resources of one dataset, similar
      // alternates (min similarity from [SEARCH]), equivalents incl. copies
      // in other portals and same-topic rows in other locations
      name: "find_related_datasets",
      description: "",
      write: false,
      inputSchema: {
        type: "object",
        properties: {
          id: {
            type: "string",
            description: "document id ('portal:package:key') from a previous search_datasets result",
          },
          mode: {
            type: "string",
            enum: ["siblings", "similar", "equivalents"],
            description:
              "siblings = other resources of the SAME dataset (complementary formats); similar = topical alternates (never copies); equivalents = exact copies in other portals + same-topic rows in other locations (comparison use case)",
          },
          rows: { type: "number", description: "1..6 (default 6)" },
          locations: { type: "array", items: { type: "string" } },
          portals: { type: "array", items: { type: "string" } },
          groups: { type: "array", items: { type: "string" } },
          packages: { type: "array", items: { type: "string" } },
        },
        required: ["id", "mode"],
      },
      execute: async (args) => {
        const mode = String(args.mode ?? "");
        if (!["siblings", "similar", "equivalents"].includes(mode)) {
          throw new Error('invalid mode "' + mode + '" — valid modes: siblings, similar, equivalents');
        }
        if (!args.id) throw new Error("missing id (document id of a previous search result)");
        const r = await callAgentRelated({
          id: String(args.id),
          mode,
          ...(args.rows ? { rows: Math.max(1, Math.min(Number(args.rows), 6)) } : {}),
          ...(Array.isArray(args.portals) ? { portals: args.portals } : {}),
          ...(Array.isArray(args.locations) ? { locations: args.locations } : {}),
          ...(Array.isArray(args.groups) ? { groups: args.groups } : {}),
          ...(Array.isArray(args.packages) ? { packages: args.packages } : {}),
        });
        const results = r?.results ?? [];
        noteResultUrls(results);
        return { mode, results };
      },
    },
    {
      name: "get_dataset",
      description: "",
      write: false,
      inputSchema: {
        type: "object",
        properties: {
          id: { type: "string", description: "CKAN dataset name" },
          portal: { type: "string" },
        },
        required: ["id"],
      },
      execute: async (args) => {
        const tpl = loadDatasetTemplate();
        const portal = tpl.portals.find((p) => p.id === (args.portal ? String(args.portal) : "")) ?? tpl.portals[0];
        if (!portal) throw new Error("no dataset portal configured");
        const data = await fetchJson(
          `${portal.url}${portal.api ?? "/api/3/action"}/package_show?id=${encodeURIComponent(String(args.id ?? ""))}`
        );
        if (!data?.success) throw new Error("CKAN package_show refused");
        const d = data.result ?? {};
        const dataset = {
          portal: portal.id,
          id: d.name,
          title: truncate(d.title, 120),
          notes: truncate(d.notes, 300),
          distributions: (d.resources ?? []).slice(0, 8).map((r: any) => ({
            title: truncate(r.name ?? r.description, 100),
            format: r.format ?? "",
            url: r.url ?? "",
          })),
        };
        noteResultUrls(dataset);
        return dataset;
      },
    },
    {
      // GENESIS data path (add-genesis-live-search; add-genesis-json-out):
      // the table code from a destatis search resolves through the
      // same-origin JWT-gated bridge into a bounded preview + a SAME-ORIGIN
      // loaderUrl (service=json — danfo {data,columns} shape) the loadjson
      // node ingests (the url key seeds provenance via
      // noteResultUrls; loaderUrl is an explicit alias beside it)
      name: "get_genesis_data",
      description: "",
      write: false,
      inputSchema: {
        type: "object",
        properties: {
          code: {
            type: "string",
            description: "GENESIS table code exactly as found by search_datasets (e.g. 61111-0001)",
          },
          language: { type: "string", description: "de (default) or en" },
        },
        required: ["code"],
      },
      execute: async (args) => {
        const code = String(args.code ?? "").trim();
        if (!/^[0-9]{5}(?:-[0-9]{4,6})?$/.test(code)) {
          throw new Error(`invalid GENESIS table code "${code}" — copy it byte-for-byte from a destatis search result (e.g. 61111-0001)`);
        }
        const language = args.language === "en" ? "en" : "de";
        const r = await callGenesisData({ service: "data", code, language });
        noteResultUrls(r);
        return r;
      },
    },
    {
      name: "addNode",
      description: "",
      write: true,
      inputSchema: {
        type: "object",
        properties: { type: { type: "string", description: "node classname from getCatalog" } },
        required: ["type"],
      },
      execute: async (args) => {
        const id = await ops().addNode(String(args.type ?? ""));
        return { id };
      },
    },
    {
      name: "configureNode",
      description: "",
      write: true,
      inputSchema: {
        type: "object",
        properties: {
          id: { type: "string" },
          currents: { type: "object", description: "optionId -> value" },
        },
        required: ["id", "currents"],
      },
      execute: async (args) => {
        const currents = (args.currents ?? {}) as Record<string, unknown>;
        // provenance gate (spec: Agent URL provenance gate): an absolute
        // http(s) loader url must have been SEEN this session — tool
        // results, catalogue, a user paste, or an existing url option in
        // the design state. Fabricated addresses are refused with the fix
        // named; the node config is untouched (invalid-action pattern).
        const urlValue = currents["url"];
        if (typeof urlValue === "string" && /^https?:\/\//i.test(urlValue)) {
          const want = normalizeUrl(urlValue);
          const known =
            want !== null &&
            (isKnownUrl(urlValue) ||
              ops()
                .getState()
                .nodes.some((n) =>
                  n.options.some(
                    (o) =>
                      o.id === "url" &&
                      normalizeUrl(String(o.current ?? o.value ?? "")) === want
                  )
                ));
          if (!known) {
            throw new Error(
              `url not from a verified source: ${truncate(urlValue, 100)} — loader urls must be copied byte-for-byte from search_datasets/get_dataset/find_related_datasets/peek_dataset results, the curated catalogue, or a link the user pasted in chat. Nothing was changed. Re-search, run peek_dataset, or ask the user for the link.`
            );
          }
        }
        await ops().configureNode(String(args.id ?? ""), currents);
        return { ok: true };
      },
    },
    {
      name: "connectNode",
      description: "",
      write: true,
      inputSchema: {
        type: "object",
        properties: {
          from: { type: "string" },
          to: { type: "string" },
          toPort: { type: "string" },
        },
        required: ["from", "to"],
      },
      execute: async (args) => {
        const to = String(args.to ?? "");
        const id = await ops().connectNode(
          String(args.from ?? ""),
          to,
          args.toPort ? String(args.toPort) : undefined
        );
        const tip = geoConnectTip(ops(), to);
        return tip ? { id, tip } : { id };
      },
    },
    {
      name: "removeNode",
      description: "",
      write: true,
      inputSchema: {
        type: "object",
        properties: { id: { type: "string" } },
        required: ["id"],
      },
      execute: async (args) => {
        await ops().removeNode(String(args.id ?? ""));
        return { ok: true };
      },
    },
    {
      name: "removeEdge",
      description: "",
      write: true,
      inputSchema: {
        type: "object",
        properties: {
          id: { type: "string", description: "edge id from getState" },
          from: { type: "string", description: "source node id (alternative to id)" },
          to: { type: "string", description: "target node id (with from)" },
        },
      },
      execute: async (args) => {
        const ops = useDesignOps();
        let id = String(args.id ?? "");
        if (id === "" && (args.from || args.to)) {
          const from = args.from ? String(args.from) : "";
          const to = args.to ? String(args.to) : "";
          const edges = ops.getState().edges;
          const hit = edges.find((e) =>
            (from === "" || e.from === from) && (to === "" || e.to === to)
          );
          if (!hit) {
            throw new Error(
              `no edge matches from=${from || "*"} to=${to || "*"} — valid edges: ${
                edges.map((e) => `${e.id}:${e.from}->${e.to}`).join(", ") || "none"
              }`
            );
          }
          id = hit.id;
        }
        await ops.removeEdge(id);
        return { ok: true };
      },
    },
    {
      name: "revertDesign",
      description: "",
      write: true,
      inputSchema: {
        type: "object",
        properties: {
          steps: {
            type: "number",
            description: "journal entries to revert (default 1; large numbers clamp to the journal tip)",
          },
        },
      },
      execute: async (args) => {
        const journal = useJournal();
        const requested = Math.max(1, Math.floor(Number(args.steps ?? 1) || 1));
        const { undone, refused } = await journal.undoSteps(requested, "agent");
        return { requested, undone, ...(refused ? { refused } : {}) };
      },
    },
    {
      // recipe read tools (the "skills" layer, first use 2026-12-12): the
      // model pulls a curated procedure only when the task matches, so the
      // context stays bounded even for small models
      name: "list_recipes",
      description: "",
      write: false,
      inputSchema: { type: "object", properties: {} },
      execute: async () => ({ recipes: listRecipes() }),
    },
    {
      name: "get_recipe",
      description: "",
      write: false,
      inputSchema: {
        type: "object",
        properties: { id: { type: "string", description: "recipe id from list_recipes" } },
        required: ["id"],
      },
      execute: async (args) => {
        const id = String(args.id ?? "");
        const found = recipes.find((r) => r.id === id);
        if (!found) {
          throw new Error(
            `unknown recipe "${id}" — valid ids: ${recipes.map((r) => r.id).join(", ")}`
          );
        }
        return found;
      },
    },
  ];
}

// runtime registry: manifests get their prompt text from the locale files
let tools: Tool[] = [];

// curated procedures ("recipes"/skills), loaded from the committed locale
// JSON by agentPrompts (setRecipes) — title/steps in de/en, fallback en
export interface AgentRecipe {
  id: string;
  title: string;
  summary: string;
  goal: string;
  steps: string[];
  notes: string;
}

let recipes: AgentRecipe[] = [];

export function setRecipes(list: AgentRecipe[]) {
  recipes = Array.isArray(list) ? list : [];
}

// recipe lookup for the run-loop hints (auto-surfacing, see agent.ts)
export function getRecipeById(id: string): AgentRecipe | null {
  return recipes.find((r) => r.id === id) ?? null;
}

// bounded read for list_recipes (id/title/summary only)
export function listRecipes(): Array<Pick<AgentRecipe, "id" | "title" | "summary">> {
  return recipes.map((r) => ({ id: r.id, title: r.title, summary: r.summary }));
}

export function initTools(): ToolManifest[] {
  // catalogue seeds ride every entry point (idempotent) so the session's
  // trusted urls survive any registry reset/resetProvenance usage
  seedCatalogueUrls();
  if (tools.length === 0) {
    tools = buildTools();
  }
  return manifests();
}

export function manifests(): ToolManifest[] {
  return getTools().map((t) => ({
    name: t.name,
    description: t.description,
    inputSchema: t.inputSchema,
  }));
}

// OpenAI-compatible wire format (Ollama /v1, hosted endpoints): MCP-shaped
// manifests internal to the app, translated per request
export function openAITools(): Array<{
  type: "function";
  function: { name: string; description: string; parameters: ToolManifest["inputSchema"] };
}> {
  return manifests().map((m) => ({
    type: "function" as const,
    function: {
      name: m.name,
      description: m.description,
      parameters: m.inputSchema,
    },
  }));
}

export function setToolDescriptions(descriptions: Record<string, string>) {
  for (const t of tools) {
    t.description = descriptions[t.name] ?? t.description;
  }
}

export function getTools(): Tool[] {
  if (tools.length === 0) initTools();
  return tools;
}

// one validated call from the chat loop; write tools refuse without an
// approved plan (spec: invalid actions leave the graph unchanged)
export async function executeTool(
  name: string,
  args: Record<string, unknown>,
  ctx: ToolContext
): Promise<{ ok: boolean; result?: unknown; error?: string }> {
  const tool = getTools().find((t) => t.name === name);
  if (!tool) {
    return { ok: false, error: `unknown tool "${name}"` };
  }
  if (tool.write && !ctx.writeAllowed) {
    return {
      ok: false,
      error: `refused: "${name}" modifies the design and needs an approved plan`,
    };
  }
  // required-argument check against the manifest
  const missing = (tool.inputSchema.required ?? []).filter(
    (k) => args[k] === undefined
  );
  if (missing.length > 0) {
    return { ok: false, error: `missing required argument(s): ${missing.join(", ")}` };
  }
  try {
    const result = await tool.execute(args, ctx);
    return { ok: true, result };
  } catch (e) {
    return { ok: false, error: String((e as Error)?.message ?? e) };
  }
}

// ------------------------------------------------ tool-call extraction
// small models often emit tool calls as text with tag envelopes (e.g.
// <toolcall>{...}</toolcall>) instead of native tool_calls. Accept the
// common variants; a call without a tool name is reported as repairable.

export interface ExtractedCall {
  tool: string;
  arguments: Record<string, unknown>;
}

export function extractToolCalls(content: string): {
  calls: ExtractedCall[];
  stripped: string;
  repairable: boolean; // tag envelope(s) present but unusable (no tool name)
} {
  const calls: ExtractedCall[] = [];
  let repairable = false;
  // accepts "toolcall", "tool_call", "toolCall" spellings
  const tagRe = /<tool[ _]?call[a-z]*>([\s\S]*?)<\/tool[ _]?call[a-z]*>/gi;
  let stripped = content;
  let found = false;
  let m: RegExpExecArray | null;
  while ((m = tagRe.exec(content)) !== null) {
    found = true;
    let inner = m[1].trim();
    if (inner.startsWith("```")) {
      inner = inner.replace(/^```[a-z]*\n?/i, "").replace(/```$/, "").trim();
    }
    let obj: any;
    try {
      obj = JSON.parse(inner);
    } catch {
      repairable = true;
      continue;
    }
    const c = callFromObject(obj);
    if (c) {
      calls.push(c);
    } else {
      repairable = true;
    }
  }
  if (found) stripped = content.replace(tagRe, "").trim();

  // provider-independent fallback: bare or fenced JSON tool objects without
  // tags (llama.cpp models often answer that way); also the {"action":…}
  // envelope from the JSON-fallback prompt
  if (calls.length === 0) {
    const jsonCandidates: string[] = [];
    const fenceRe = /```(?:json)?\s*([\s\S]*?)```/gi;
    let fm: RegExpExecArray | null;
    while ((fm = fenceRe.exec(stripped)) !== null) jsonCandidates.push(fm[1].trim());
    jsonCandidates.push(stripped.trim());
    for (const cand of jsonCandidates) {
      // parseJsonLoose finds the first {...} even in chattering prose
      const c = callFromObject(parseJsonLoose(cand));
      if (c) {
        calls.push(c);
        // consumed the whole answer
        stripped = stripped.replace(cand, "").trim();
        break;
      }
    }
  }
  return { calls, stripped: stripped.trim(), repairable: repairable && calls.length === 0 };
}

// normalise one candidate object into a call, or null
function callFromObject(obj: any): ExtractedCall | null {
  if (typeof obj !== "object" || obj === null) return null;
  // accepted: {name, arguments} | {type:'function', name|function} |
  // {function:{name,arguments}} | {tool, arguments} | {action:{tool,arguments}}
  if (obj.action && typeof obj.action.tool === "string") {
    return { tool: obj.action.tool, arguments: obj.action.arguments ?? {} };
  }
  const name = obj.name ?? obj.function?.name ?? obj.tool;
  if (typeof name !== "string" || name === "") return null;
  let args = obj.arguments ?? obj.function?.arguments ?? {};
  if (typeof args === "string") {
    try {
      args = JSON.parse(args);
    } catch {
      args = {};
    }
  }
  return { tool: name, arguments: args as Record<string, unknown> };
}

// JSON.parse that tolerates stray text before/after (and AROUND) the
// object: models append chatter, tool-limit notes, fences
function parseJsonLoose(text: string): any {
  const s = text.trim();
  try {
    return JSON.parse(s);
  } catch {
    /* fallthrough */
  }
  const start = s.indexOf("{");
  if (start === -1) return null;
  for (let j = s.indexOf("}", start); j !== -1; j = s.indexOf("}", j + 1)) {
    try {
      return JSON.parse(s.slice(start, j + 1));
    } catch {
      /* try the next closing brace */
    }
  }
  return null;
}
