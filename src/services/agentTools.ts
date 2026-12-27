import { DATASET_GENESIS_CONTENT_CUT, DATASET_NOTES_CUT, DATASET_PAGE_DEFAULT, DATASET_PAGE_HARD_CAP, DATASET_RESOURCE_NAME_CUT, DATASET_RESOURCE_TITLE_CUT, DATA_BBOX_PAGES_DEFAULT, DATA_BBOX_PAGES_MAX, DATA_SEARCH_FACET_ROWS, DATA_SEARCH_KEYS_PREVIEW, DATA_SEARCH_RELATED_ROWS, DATA_SEARCH_ROWS_DEFAULT, DATA_SNIFF_PEEK_BYTES, MISC_LIVE_SEARCH_TITLE_CUT, PROVENANCE_NOTE_DEPTH_MAX, PROVENANCE_NOTE_LIST_CUT } from "@/services/generatedConstants";;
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
import { searchFilters, STRUCTURED_FORMATS } from "@/services/searchFilters";
import { capLog } from "@/services/capDebug";

// structured-kind helper (structured-only-search): a stored mimetype
// matches when it contains one of the loader-backed kind tokens (case-
// and spelling-tolerant; "geojson" matches the json kind too — geojson IS
// structured); the standalone search grouping uses it via the shared
// constant
export function isStructuredMime(value: unknown): boolean {
  const s = String(value ?? "").toLowerCase();
  return STRUCTURED_FORMATS.some((k) => s.includes(k));
}

// the genesis kategorie chip routes the established destatis portal entry
// (datasets.template.json id "destatis", type "genesis")
const GENESIS_SCOPE_PORTAL = "destatis";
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
// dataset detail page contract (improve-agent-mistral-loop-english-prompts):
// the model-facing envelope is COMPACT (one line per resource) and bounded
// by COUNT only — a numeric page (from + count) serves any resource size;
// tool results are never truncated mid-text. The default page size comes
// from the prompts config (setDatasetPageDefaults), the hard cap is a
// numeric safety bound.

export { DATASET_PAGE_HARD_CAP };
let datasetPageSize = DATASET_PAGE_DEFAULT;

// prompts loader wires the configured default page size (count, never chars)
export function setDatasetPageDefaults(cfg: { pageSize?: number } | undefined): void {
  const n = Math.floor(Number(cfg?.pageSize ?? DATASET_PAGE_DEFAULT));
  if (Number.isFinite(n) && n >= 1) datasetPageSize = Math.min(n, DATASET_PAGE_HARD_CAP);
}

export interface DatasetResource {
  title: string;
  format: string;
  url: string;
}

// the ONE envelope builder the tool result and the harness messages share
// (spec: harness re-present lines and tool lines are the same shape)
export function datasetResourceLines(resources: DatasetResource[]): string[] {
  return resources.map((r) => {
    const title = r.title && r.title !== r.url ? `${r.title} | ` : "";
    const format = r.format ? `${r.format} | ` : "";
    return `${title}${format}${r.url}`;
  });
}

function noteResultUrls(value: unknown, depth = 0): void {
  if (depth > PROVENANCE_NOTE_DEPTH_MAX || value == null) return;
  if (Array.isArray(value)) {
    value.slice(0, PROVENANCE_NOTE_LIST_CUT).forEach((v) => noteResultUrls(v, depth + 1));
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

// portal API base (add-govdata-remote-search): `api` may be an absolute
// URL — govdata.de's CKAN Action API lives on the separate host
// ckan.govdata.de (govdata.de itself answers 404) — or a path appended to
// the portal base url (unchanged behaviour for path-form portals)
export function portalApiBase(portal: { url: string; api?: string }): string {
  if (portal.api && /^https?:\/\//i.test(portal.api)) return portal.api;
  return `${portal.url}${portal.api ?? "/api/3/action"}`;
}

// res_format facet labels -> EU authority file-type URIs (verified live:
// the GovData index filters on the full URI form and reports the labels in
// search_facets; unknown labels are passed through unchanged)
export function formatUri(label: string): string {
  return `http://publications.europa.eu/resource/authority/file-type/${String(label).trim().toUpperCase()}`;
}

// geometry bounding box from the DCAT-AP.de `spatial` extra (serialized
// GeoJSON: Point, Polygon, MultiPolygon; Feature/FeatureCollection wrappers
// dereferenced; non-JSON strings -> null). Point maps to a degenerate box.
export function geometryBbox(spatial: unknown): { w: number; s: number; e: number; n: number } | null {
  let g: any = spatial;
  if (typeof g === "string") {
    try {
      g = JSON.parse(g);
    } catch {
      return null;
    }
  }
  if (g == null || typeof g !== "object") return null;
  if (g.type === "Feature") g = g.geometry;
  else if (g.type === "FeatureCollection") g = (g.features ?? [])[0]?.geometry;
  if (g == null || typeof g !== "object" || typeof g.type !== "string") return null;
  const acc: { w: number; s: number; e: number; n: number } = {
    w: Infinity, s: Infinity, e: -Infinity, n: -Infinity,
  };
  const visit = (coords: any): void => {
    if (!Array.isArray(coords)) return;
    if (coords.length >= 2 && typeof coords[0] === "number" && typeof coords[1] === "number") {
      acc.w = Math.min(acc.w, coords[0]);
      acc.e = Math.max(acc.e, coords[0]);
      acc.s = Math.min(acc.s, coords[1]);
      acc.n = Math.max(acc.n, coords[1]);
      return;
    }
    for (const c of coords) visit(c);
  };
  if (g.type === "Point" && Array.isArray(g.coordinates)) visit([g.coordinates]);
  else if (g.type === "GeometryCollection") (g.geometries ?? []).forEach((sub: any) => sub && visit(sub.coordinates));
  else visit(g.coordinates);
  return acc.w <= acc.e && acc.s <= acc.n ? acc : null;
}

// simple bounding-box overlap (the spatial filter granularity of the live
// search: approximate, geometry-bbox based)
export function bboxIntersects(a: {w:number;s:number;e:number;n:number}, b: {w:number;s:number;e:number;n:number}): boolean {
  return a.w <= b.e && a.e >= b.w && a.s <= b.n && a.n >= b.s;
}

// thin facets read for the pane (chip bootstrap): facets-only request,
// no binding on the model — exported for AgentPane
export async function fetchFacets(match = ""): Promise<Record<string, any>> {
  const r = await callAgentSearch({ query: "", rows: 0, facets: true, facetPackage: match });
  return r?.facets ?? {};
}

const truncate = (s: unknown, n: number) => {
  const v = String(s ?? "");
  if (v.length > n) {
    capLog("src/services/agentTools.ts truncate", { cap: String(n), originalLen: String(v.length) });
    return v.slice(0, n) + "…";
  }
  return v;
};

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
function mergeChipFilters(
  args: {
    portal?: string;
    portals?: string[];
    locations?: string[];
    groups?: string[];
    packages?: string[];
    formats?: string[];
    orgs?: string[];
  },
  liveMode = false
): Record<string, unknown> {
  const chips = searchFilters().active() as {
    scope?: "db" | "govdata" | "genesis";
    portal?: string;
    locations?: string[];
    groups?: string[];
    live?: boolean;
    formats?: string[];
    orgs?: string[];
  };
  const merged: Record<string, unknown> = {};
  const echo: Record<string, unknown> = {};
  const take = (
    key:
      | "portal"
      | "portals"
      | "locations"
      | "groups"
      | "packages"
      | "live"
      | "formats"
      | "orgs"
      | "scope",
    val: unknown,
    doEcho = true
  ) => {
    merged[key] = val;
    if (key === "packages" || !doEcho) return; // echo only the chip-visible dimensions
    echo[key] = val;
  };
  if (liveMode) {
    // live scope (add-govdata-remote-search): the DB-only dimensions
    // (locations, packages) are meaningless against the live catalog —
    // portal identity, CKAN group slugs, res_format labels and origin
    // slugs ride along
    if (args.portal) take("portal", args.portal);
    else if (chips.portal) take("portal", chips.portal);
    if (chips.scope === "govdata") take("scope", "govdata");
    if (args.groups) take("groups", args.groups);
    else if (chips.groups?.length) take("groups", chips.groups);
    if (args.formats) take("formats", args.formats);
    else if (chips.formats?.length) take("formats", chips.formats);
    if (args.orgs) take("orgs", args.orgs);
    else if (chips.orgs?.length) take("orgs", chips.orgs);
    if (chips.live === true) take("live", true);
    if (Object.keys(echo).length > 0) merged.filterEcho = echo;
    return merged;
  }
  // scope chips (agent-pane-reset-scope-chips): the genesis kategorie
  // routes the dispatch (portal: "genesis"), not the DB portals filter
  if (chips.scope === "genesis") take("scope", "genesis");
  // explicit arguments always win over chips
  if (args.portal) take("portal", args.portal);
  else if (chips.scope === "genesis") take("portal", GENESIS_SCOPE_PORTAL);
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
    formats?: string[];
    orgs?: string[];
    sort?: "" | "created" | "modified";
    page?: number;
    facets?: boolean;
    facetPackage?: string;
    category?: string;
    language?: string;
    bbox?: { w: number; s: number; e: number; n: number };
    pages?: number;
  }
) {
  // DB-first (owner decision 2026-12-15) with a live-scope exception
  // (add-govdata-remote-search): where="portal" (model) or the live chip
  // (user pin, only when the model set NO explicit where) routes to the
  // live CKAN Action API of the addressed portal — govdata now included
  // (its api is the absolute ckan.govdata.de URL). The live path supports
  // facets, sort, paging and the client-side bbox filter; it NEVER falls
  // back to the DB corpus (scopes are distinct by design).
  const chips = searchFilters().active() as {
    scope?: "db" | "govdata" | "genesis";
    portal?: string;
    locations?: string[];
    groups?: string[];
    live?: boolean;
    formats?: string[];
    orgs?: string[];
  };
  const wantLive =
    opts.where === "portal" ||
    (opts.where === undefined && (chips.live === true || chips.scope === "govdata"));
  const tpl = loadDatasetTemplate();
  if (wantLive) {
    const portal =
      tpl.portals.find((p) => p.id === (opts.portal ?? "")) ??
      tpl.portals.find((p) => p.id === (chips.portal ?? "")) ??
      tpl.portals.find((p) => p.id === "govdata") ??
      tpl.portals[0];
    // GENESIS dispatch on the live-chip/where="portal" flow too: a destatis
    // portal has no CKAN API — the where="db" flow checks below
    if ((portal as any).type === "genesis") {
      if (opts.facets) throw new Error("facet counts exist only for the indexed corpus — call search_datasets without facets for the GENESIS live search");
      return destatisSearch(portal, query, opts);
    }
    const live: any = await ckanPortalSearch(portal, query, {
      rows: opts.rows,
      tags: opts.tags,
      groups: opts.groups ?? chips.groups,
      // structured chip (agent-pane-reset-scope-chips): OR-union the
      // loader-backed kinds into the res_format fq (label -> URI mapping
      // as today); explicit tool formats still win
      // structured-only searching: the OR-union is UNCONDITIONAL (the app
      // never surfaces files it cannot load)
      formats:
        opts.formats ??
        Array.from(new Set([...(chips.formats ?? []), ...STRUCTURED_FORMATS])),
      orgs: opts.orgs ?? chips.orgs,
      sort: opts.sort,
      page: opts.page,
      facets: opts.facets,
      bbox: opts.bbox,
      pages: opts.pages,
    });
    const merged = mergeChipFilters(opts, true);
    const echo = merged.filterEcho as Record<string, unknown> | undefined;
    const rows = (live.results ?? []).map((row: Record<string, unknown>) => ({
      ...row,
      ...(echo ? { filterEcho: echo } : {}),
    }));
    return { ...live, results: rows };
  }
  // genesis scope chip routes the DB-facing dispatch to the destatis
  // portal (portal: "genesis"); the explicit tool argument keeps winning
  const scopedPortal =
    opts.portal ?? (chips.scope === "genesis" ? GENESIS_SCOPE_PORTAL : undefined);
  const portal =
    tpl.portals.find((p) => p.id === (scopedPortal ?? "")) ?? tpl.portals[0];
  if (!portal) throw new Error("no dataset portal configured");
  // GENESIS branch (add-genesis-live-search): the destatis portal is only
  // a live search (no corpus import exists) — scope switches here on the
  // portal TYPE; the live-chip/where="portal" flow checked the type inside
  // the wantLive block above, this dispatch covers the explicit where="db"
  // flow before the DB block
  if ((portal as any).type === "genesis") {
    if (opts.facets) throw new Error("facet counts exist only for the indexed corpus — call search_datasets without facets for the GENESIS live search");
    return destatisSearch(portal, query, opts);
  }
  {
    try {
      // server-side hybrid search (pgvector + pg_trgm), bounded like Solr;
      // the live-only chip dimensions (live/formats) never enter the DB
      // payload
      const dbChips = mergeChipFilters(
        scopedPortal ? { ...opts, portal: scopedPortal } : opts,
        false
      );
      const { live: _live, formats: _formats, ...dbPayload } = dbChips as any;
      void _live;
      void _formats;
      const r = await callAgentSearch({
        query,
        ...(opts.portal ? { portal: opts.portal } : {}),
        rows: opts.rows ?? 6,
        tags: opts.tags ?? [],
        ...(opts.facets ? { facets: true, facetPackage: opts.facetPackage ?? "" } : {}),
        ...dbPayload,
      });
      const results: Array<Record<string, unknown>> = (r as any).results ?? [];
      const echo = dbChips.filterEcho as Record<string, unknown> | undefined;
      const raw = (
        results as Array<Record<string, unknown>>
      ).map((row: Record<string, unknown>) => ({
        ...row,
        search: "db",
        ...(echo ? { filterEcho: echo } : {}),
      })) as Array<Record<string, unknown>>;
      // structured-only searching: the SERVER restricts DB result sets to
      // loadable rows (dataset-search: structured-only searching) — the
      // former client-side narrowing + structuredDropped echo are gone
      if (opts.facets) {
        return { results: raw, facets: (r as any).facets ?? null };
      }
      return raw;
    } catch (e) {
      // facets never fall back to a live keyword search (no facet counts
      // without the index) — surface the degradation honestly instead
      if (opts.facets) throw e;
      // degrade to keyword search with a note (spec: graceful)
      const fallback: any = await ckanPortalSearch(portal, query, {
        rows: opts.rows,
        tags: opts.tags,
      });
      return (fallback.results ?? []).map((row: Record<string, unknown>) => ({
        ...row,
        note: "vector search unavailable, keyword fallback",
      }));
    }
  }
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
  const pagelength = Math.min(Math.max(opts.rows ?? DATA_SEARCH_ROWS_DEFAULT, 1), DATASET_PAGE_HARD_CAP);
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
      `GENESIS live search failed (Code ${status.Code ?? "?"}): ${String(status.Content ?? "").slice(0, MISC_LIVE_SEARCH_TITLE_CUT)} — ` +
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
    title: truncate(h.Content, DATASET_GENESIS_CONTENT_CUT),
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

// live CKAN portal search (add-govdata-remote-search): full surface for the
// GovData Action API — q + fq (tags, CKAN group slugs, res_format labels ->
// EU authority URIs, organization slugs), sort, page->start paging, facet
// counts (facet.field URL-encoded + facet.limit/mincount), and a bounded
// CLIENT-side bbox filter over the spatial GeoJSON extra (server-side
// ext_bbox is ignored by ckan.govdata.de — verified 2026-12-20). Explicit
// failure only: no silent empties, and the caller performs NO DB fallback
// for this path. results carry search:"portal-live" so the UI can
// distinguish them from DB-served rows.
export async function ckanPortalSearch(
  portal: { id: string; name: string; url: string; api?: string },
  query: string,
  opts: {
    rows?: number;
    tags?: string[];
    groups?: string[];
    formats?: string[];
    orgs?: string[];
    sort?: "" | "created" | "modified";
    page?: number;
    facets?: boolean;
    bbox?: { w: number; s: number; e: number; n: number };
    pages?: number;
  }
): Promise<any> {
  const rows = Math.min(Math.max(Math.floor(opts.rows ?? DATA_SEARCH_RELATED_ROWS), 0), DATA_SEARCH_FACET_ROWS);
  const params = new URLSearchParams();
  params.set("q", query);
  params.set("rows", String(rows));
  const fq: string[] = [];
  if (opts.tags?.length) fq.push("tags:" + opts.tags.map((t) => `"${t}"`).join(" OR "));
  if (opts.groups?.length) {
    fq.push("groups:(" + opts.groups.map((t) => `"${t}"`).join(" OR ") + ")");
  }
  if (opts.formats?.length) {
    fq.push(
      "res_format:(" +
        opts.formats.map((t) => `"${formatUri(t)}"`).join(" OR ") +
        ")"
    );
  }
  if (opts.orgs?.length) {
    fq.push("organization:(" + opts.orgs.map((t) => `"${t}"`).join(" OR ") + ")");
  }
  if (fq.length) params.set("fq", fq.join(" AND "));
  if (opts.sort === "created") params.set("sort", "metadata_created desc");
  if (opts.sort === "modified") params.set("sort", "metadata_modified desc");
  if (opts.facets) {
    // ckan.govdata.de wants a URL-encoded JSON list + bounded facets
    params.set("facet.field", JSON.stringify(["res_format", "groups", "organization"]));
    params.set("facet.limit", "8");
    params.set("facet.mincount", "1");
  }
  const base = portalApiBase(portal);
  const mapPortalDataset = (d: any): Record<string, unknown> => {
    const rs = d.resources ?? [];
    const pick = rs.find((r: any) => r.download_url) ?? rs.find((r: any) => r.access_url) ?? null;
    return {
      portal: portal.id,
      id: d.name ?? "",
      datasetId: d.id ?? "",
      title: truncate(d.title, DATASET_RESOURCE_TITLE_CUT),
      notes: truncate(d.notes, DATASET_NOTES_CUT),
      license: d.license_id ?? "",
      group: d.groups?.[0]?.title || d.groups?.[0]?.name || "",
      resources: d.num_resources ?? rs.length,
      mimetype: pick?.format ?? null,
      url: pick ? pick.download_url ?? pick.access_url : null,
      search: "portal-live",
    };
  };
  const requestOnce = async (p: URLSearchParams): Promise<any> => {
    let data: any;
    try {
      data = await fetchJson(`${base}/package_search?${p.toString()}`);
    } catch (e) {
      throw new Error(`GovData live search failed (${portal.id}): ${String(e instanceof Error ? e.message : e)}`);
    }
    if (!data?.success) {
      throw new Error(`GovData live search refused (${portal.id})`);
    }
    return data.result ?? {};
  };
  // --- bbox mode: bounded page fetch + local intersection ----------
  if (opts.bbox) {
    const b = opts.bbox;
    const validBbox =
      [b.w, b.s, b.e, b.n].every(Number.isFinite) && b.w <= b.e && b.s <= b.n;
    if (!validBbox) {
      throw new Error(`GovData live search: invalid bbox ${JSON.stringify(b)} — need w<=e, s<=n degrees`);
    }
    const pages = Math.min(Math.max(Math.floor(opts.pages ?? DATA_BBOX_PAGES_DEFAULT), 1), DATA_BBOX_PAGES_MAX);
    const hits: Array<Record<string, unknown>> = [];
    // page-bound dedupe: mock/repeated results carry the same datasets on
    // consecutive pages (real-world: stable relevance order over moving windows)
    const seen = new Set<string>();
    let fetchedPages = 0;
    for (let i = 0; i < pages; i++) {
      params.set("start", String(i * rows));
      const result = await requestOnce(params);
      const rs = result.results ?? [];
      fetchedPages++;
      if (rs.length === 0) break;
      for (const d of rs) {
        const dsKey = d.id ?? d.name ?? "";
        if (seen.has(dsKey)) continue;
        const spatial = (d.extras ?? []).find((e: any) => e.key === "spatial")?.value;
        const g = geometryBbox(spatial);
        if (!g || !bboxIntersects(g, opts.bbox)) continue;
        seen.add(dsKey);
        hits.push(mapPortalDataset(d));
      }
    }
    return {
      results: hits,
      total: hits.length,
      bboxPages: fetchedPages,
      bboxPagesNote: `geodatenfilter within the first ${fetchedPages} * ${rows} portal results (client-side bbox)`,
    };
  }
  // --- plain path ----------------------------------------------------
  const page = Math.max(1, Math.floor(opts.page ?? 1));
  if (page > 1) params.set("start", String((page - 1) * rows));
  const result = await requestOnce(params);
  const mapped = (result.results ?? []).map(mapPortalDataset);
  if (opts.facets) {
    const sf = result.search_facets ?? {};
    const facets: Record<string, unknown> = {};
    for (const [cKey, outKey] of [
      ["res_format", "formats"],
      ["groups", "groups"],
      ["organization", "orgs"],
    ] as const) {
      const items = sf[cKey]?.items ?? [];
      // chip readability: EU authority URIs (res_format) compact to their
      // suffix (the display_name carries the raw URI on catalog facets)
      const compact = (s: string): string =>
        typeof s === "string" && s.startsWith("http") && s.includes("/file-type/")
          ? (s.split("/file-type/")[1] ?? s)
          : s;
      facets[outKey] = items.map((it: any) => ({
        value: it.name,
        label: compact(it.display_name ?? it.name),
        count: it.count,
      }));
    }
    return { results: mapped, facets, total: result.count ?? 0 };
  }
  return { results: mapped, total: result.count ?? 0 };
}

// live-facet bootstrap for the pane's live mode (format/origin chips ride
// the facet counts of the live catalog)
export async function fetchLiveFacets(
  portalArg?: string
): Promise<{ formats: any[]; groups: any[]; orgs: any[] }> {
  const tpl = loadDatasetTemplate();
  const portal =
    tpl.portals.find((p) => p.id === (portalArg ?? "govdata")) ?? tpl.portals[0];
  const r: any = await ckanPortalSearch(portal, "", { rows: 0, facets: true });
  return r.facets ?? { formats: [], groups: [], orgs: [] };
}

// ------------------------------------------------------------ tool set

// per-run contract cache (reduce-agent-read-redundancy): a repeated
// getCatalog {classid} for an already-served class is REFUSED with a short
// note instead of re-answering the fn: text — the contract already rides
// the conversation history
const servedContracts = new Set<string>();

export function resetReadBudget(): void {
  servedContracts.clear();
}

// model-facing slim state (reduce-agent-read-redundancy): the app-shaped
// getState is full (labels/types/signals for the pane), the AGENT answer
// drops empty sigs/specs, per-option label/type display strings and the
// journal field entirely (owner decision: history handling is not part of
// the model surface). Complete entries, count-bounded, never mid-text cut.
export function getStateForModel(full: {
  nodes?: Array<Record<string, unknown>>;
  edges?: unknown[];
}): Record<string, unknown> {
  return {
    nodes: (full.nodes ?? []).map((n) => {
      const options = Array.isArray(n["options"])
        ? (n["options"] as Array<Record<string, unknown>>).map((o) => ({
            id: o["id"],
            ...(o["current"] !== undefined ? { current: o["current"] } : { value: o["value"] }),
          }))
        : n["options"];
      return {
        id: n["id"],
        classname: n["classname"],
        options,
        ...(n["warning"] !== undefined ? { warning: n["warning"] } : {}),
      };
    }),
    edges: full.edges ?? [],
  };
}

// discovery lock bridge (add-dataset-discovery-lock): the agent store
// mirrors its current lock here so tool executes see it WITHOUT importing
// the store (circular import). null = no lock; run-start unlock detection
// clears both sides before an instructed search. v2 (decouple-agent-and-
// search): entries = the whole selection, one per dataset — get_dataset
// serves ANY entry from its cached envelope
export interface DiscoveryLockEntry {
  id: string;
  portal: string;
  title: string;
  urls: string[];
  dist: unknown[];
  envelope: Record<string, unknown>;
}
export interface DiscoveryLockBridge {
  id: string;
  portal: string;
  title: string;
  urls: string[];
  envelope: Record<string, unknown>;
  entries: DiscoveryLockEntry[];
}
let discoveryLock: DiscoveryLockBridge | null = null;
export function setDiscoveryLock(lock: DiscoveryLockBridge | null): void {
  discoveryLock = lock;
}

export function buildTools(): Tool[] {
  const ops = useDesignOps;
  return [
    {
      name: "getCatalog",
      description: "",
      write: false,
      inputSchema: {
        type: "object",
        properties: {
          classid: {
            type: "string",
            description:
              "ONE node classname to fetch the FULL contract for (fn text with every option id, defaults, limits); omit for the brief digest",
          },
        },
      },
      execute: async (args) => {
        const classid = args.classid ? String(args.classid) : undefined;
        if (classid) {
          if (servedContracts.has(classid)) {
            throw new Error(`contractRefused:${classid}`);
          }
          servedContracts.add(classid);
        }
        return ops().getCatalog(classid);
      },
    },
    {
      name: "getState",
      description: "",
      write: false,
      inputSchema: { type: "object", properties: {} },
      execute: async () => getStateForModel(ops().getState() as any),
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
              columns: keys.slice(0, DATA_SEARCH_KEYS_PREVIEW),
              rows: Array.isArray(parsed) ? parsed.slice(0, 3) : [parsed],
              hint: "JSON — use loadjson (warns and refuses FeatureCollections)",
            };
          } catch {
            /* not JSON after all — fall through to the CSV path */
          }
        }
        const delim = sniffDelimiter(text.slice(0, DATA_SNIFF_PEEK_BYTES));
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
              "also return facet counts; on the indexed corpus (portal/location/group facets, facetPackage typeahead) and on the LIVE path (format/group/origin counts of the CKAN catalog)",
          },
          facetPackage: { type: "string", description: "match string for the package typeahead facet" },
          formats: {
            type: "array",
            items: { type: "string" },
            description:
              "res_format labels (CSV, GEOJSON, JSON, XML, HTML, ...) to scope to; live path only (mapped to the EU authority URIs)",
          },
          orgs: {
            type: "array",
            items: { type: "string" },
            description: "organization slugs (open-nrw, mcloud, ...) to scope to; live path only",
          },
          sort: {
            type: "string",
            enum: ["relevance", "created", "modified"],
            description: "live path ordering: relevance (default), created = newest first, modified = recently changed",
          },
          page: { type: "number", description: "live path 1-based page over rows (start=(page-1)*rows)" },
          bbox: {
            type: "object",
            properties: { w: { type: "number" }, s: { type: "number" }, e: { type: "number" }, n: { type: "number" } },
            required: ["w", "s", "e", "n"],
            description:
              "live path georeference filter (client-side bbox, west/south/east/north degrees): fetches bounded pages and keeps datasets whose spatial GeoJSON (extra) geometry intersects the box; the answer states the page bound",
          },
          pages: { type: "number", description: "bbox mode pages to fetch (1..10, default 5)" },
          where: {
            type: "string",
            enum: ["db", "portal"],
            description:
              'db (default) = search the indexed search database; portal = LIVE CKAN search of the open-data portal (works for govdata via ckan.govdata.de; never with locations/packages)',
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
        // discovery lock (add-dataset-discovery-lock): the accepted
        // selection card's dataset keeps the discovery stage — a repeated
        // search without a user instruction is refused honestly (marker
        // text; the loop names the lock + the unlock paths) and NO
        // upstream query is spent
        if (discoveryLock) {
          throw new Error(`discoveryLocked:${discoveryLock.title}`);
        }
        const result = await ckanSearch(String(args.query ?? ""), {
          rows: args.rows ? Number(args.rows) : undefined,
          tags: Array.isArray(args.tags) ? (args.tags as string[]) : undefined,
          portal: args.portal ? String(args.portal) : undefined,
          // explicit db wins over the live chip; undefined lets the chip act
          where: args.where === "portal" ? "portal" : args.where === "db" ? "db" : undefined,
          portals: Array.isArray(args.portals) ? (args.portals as string[]) : undefined,
          locations: Array.isArray(args.locations) ? (args.locations as string[]) : undefined,
          groups: Array.isArray(args.groups) ? (args.groups as string[]) : undefined,
          packages: Array.isArray(args.packages) ? (args.packages as string[]) : undefined,
          formats: Array.isArray(args.formats) ? (args.formats as string[]) : undefined,
          orgs: Array.isArray(args.orgs) ? (args.orgs as string[]) : undefined,
          sort: args.sort ? (String(args.sort) as any) : undefined,
          page: args.page ? Number(args.page) : undefined,
          bbox:
            args.bbox && typeof args.bbox === "object"
              ? {
                  w: Number((args.bbox as any).w ?? NaN),
                  s: Number((args.bbox as any).s ?? NaN),
                  e: Number((args.bbox as any).e ?? NaN),
                  n: Number((args.bbox as any).n ?? NaN),
                }
              : undefined,
          pages: args.pages ? Number(args.pages) : undefined,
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
      // get_dataset (compact numeric-page envelope): details of one
      // dataset as header (id/title/total/from/count) plus one compact
      // line per resource, `from`/`count` page window over the resource
      // list — count-bounded, never mid-text truncated. Every served url
      // (first page and later pages alike) registers as known provenance.
      name: "get_dataset",
      description: "",
      write: false,
      inputSchema: {
        type: "object",
        properties: {
          id: { type: "string", description: "CKAN dataset name" },
          portal: { type: "string" },
          from: {
            type: "number",
            description: "zero-based resource index to start the page at (default 0)",
          },
          count: {
            type: "number",
            description:
              "maximum resources for this page; the answer states total and the applied window when the dataset has more resources (default page size from the app config)",
          },
        },
        required: ["id"],
      },
      execute: async (args) => {
        const reqId = String(args.id ?? "");
        // discovery lock (add-dataset-discovery-lock): the LOCKED dataset's
        // detail answers from the stored envelope (byte-stable, no backend
        // round-trip, survives history eviction); a foreign dataset id
        // still answers from the backend only when unlocked — refuse
        // honestly otherwise (the lock keeps the discovery stage).
        // v2: ANY dataset of the locked selection serves its own cached
        // envelope (decouple-agent-and-search)
        const lockEntries = discoveryLock?.entries?.length
          ? discoveryLock.entries
          : discoveryLock
            ? [
                {
                  id: discoveryLock.id,
                  portal: discoveryLock.portal,
                  title: discoveryLock.title,
                  urls: discoveryLock.urls,
                  dist: [],
                  envelope: discoveryLock.envelope,
                },
              ]
            : [];
        const lockEntry = lockEntries.find((e) => e.id === reqId) ?? null;
        if (lockEntry) {
          const cached = { ...lockEntry.envelope, fromCache: true };
          noteResultUrls(cached);
          return cached;
        }
        if (discoveryLock) {
          throw new Error(`discoveryLockedForeign:${reqId}`);
        }
        const tpl = loadDatasetTemplate();
        const portal = tpl.portals.find((p) => p.id === (args.portal ? String(args.portal) : "")) ?? tpl.portals[0];
        if (!portal) throw new Error("no dataset portal configured");
        const data = await fetchJson(
          `${portalApiBase(portal)}/package_show?id=${encodeURIComponent(String(args.id ?? ""))}`
        );
        if (!data?.success) throw new Error("CKAN package_show refused");
        const d = data.result ?? {};
        const all: DatasetResource[] = (d.resources ?? [])
          .map((r: any) => ({
            title: truncate(r.name ?? r.description, DATASET_RESOURCE_NAME_CUT),
            format: r.format ?? "",
            url: r.url ?? "",
          }))
          .filter((r: DatasetResource) => r.url !== "");
        const from = Math.max(0, Math.floor(Number(args.from ?? 0)) || 0);
        const reqCount =
          args.count === undefined
            ? datasetPageSize
            : Math.max(1, Math.floor(Number(args.count)) || 1);
        const count = Math.min(reqCount, DATASET_PAGE_HARD_CAP);
        const page = all.slice(from, from + count);
        if (page.length < all.length) {
          // numeric page cap: the answer states total/window and a
          // follow-up `from` lists the rest (spec: count bounds, never
          // mid-text truncation)
          capLog("src/services/agentTools.ts get_dataset (numeric page)", {
            total: String(all.length),
            from: String(from),
            served: String(page.length),
          });
        }
        // count-bounded compact page (improve-agent-mistral-loop-english-
        // prompts): no description/notes narration — one line per resource
        const dataset = {
          portal: portal.id,
          id: d.name,
          title: truncate(d.title, DATASET_RESOURCE_TITLE_CUT),
          total: all.length,
          from,
          count: page.length,
          resources: datasetResourceLines(page),
          distributions: page,
        };
        noteResultUrls(dataset);
        return dataset;
      },
    },
    {
      // GENESIS data path (add-genesis-live-search; add-genesis-json-out;
      // switch-genesis-json-to-ffcsv): the table code from a destatis
      // search resolves through the same-origin JWT-gated bridge into a
      // bounded preview + a SAME-ORIGIN loaderUrl (service=json — a
      // LONG-format record array, one object per VALUE keyed by the
      // ffcsv tokens: time, N_variable_attribute_code/_label, value,
      // value_unit; category labels verbatim; tables over ~40k values
      // arrive as year windows merged into one sorted answer) the
      // loadjson node ingests (the url key seeds provenance via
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
              `url not from a verified source: ${truncate(urlValue, DATASET_RESOURCE_NAME_CUT)} — loader urls must be copied byte-for-byte from search_datasets/get_dataset/find_related_datasets/peek_dataset results, the curated catalogue, or a link the user pasted in chat. Nothing was changed. Re-search, run peek_dataset, or ask the user for the link.`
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
