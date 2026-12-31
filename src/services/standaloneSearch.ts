// standaloneSearch (decouple-agent-and-search): the login-free dataset
// search surface state — query, grouped dataset results, the shared
// multi-select tray and the package-scoped resource fetch for the picker.
// Deliberately STANDALONE at import level: the agent graph consumes the
// selection through the lock bridge (agent.ts mirrors it), so this module
// only touches agent.ts DYNAMICALLY (sync actions) to keep the module
// graph acyclic (agent.ts statically imports clearAll from here for the
// pane-session reset). Backend: the SAME agentSearch endpoint via its
// public path (search-only, no Authorization header, anonymous rows cap
// with an explicit note) — no model access rides this store.

import { reactive, readonly } from "vue";
import { DEVPROXY } from "@/services/GlobalDefs";
import {
  DATASET_PAGE_HARD_CAP,
  DATASET_STANDALONE_FETCH_ROWS,
  DATASET_STANDALONE_LIST_ROWS,
} from "@/services/generatedConstants";

export interface StandaloneResource {
  title: string;
  mimetype: string;
  url: string;
}

export interface StandaloneDataset {
  // corpus portal id (bw, ka-tp, govdata, readi, destatis) — the tray
  // chip shows this shortcut
  portal: string;
  package: string;
  key: string;
  title: string;
  notes: string;
  resources: StandaloneResource[];
}

export interface StandaloneSearchState {
  open: boolean;
  query: string;
  loading: boolean;
  error: string;
  rowsCapNote: string;
  list: StandaloneDataset[];
  listedCount: number;
  emptyResult: boolean;
  selected: StandaloneDataset[];
}

const state = reactive<StandaloneSearchState>({
  open: false,
  query: "",
  loading: false,
  error: "",
  rowsCapNote: "",
  list: [],
  listedCount: 0,
  emptyResult: false,
  selected: [],
});

function searchBase(): string {
  return window.location.hostname.includes("localhost") ? DEVPROXY : "";
}

// the anonymous variant of the agent search call (public path): identical
// endpoint, identical body contract, NO Authorization header — a present
// login token would only make the request "authorized", which the
// standalone surface never needs
async function anonSearch(payload: Record<string, unknown>): Promise<any> {
  const r = await fetch(`${searchBase()}/php/agentSearch.php`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!r.ok) {
    let msg = `agentSearch ${r.status}`;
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

const rowTitle = (row: Record<string, unknown>): string => String(row["title"] ?? "").trim();
const rowNotes = (row: Record<string, unknown>): string =>
  String(row["notes"] ?? String(row["notes_description"] ?? "")).trim();

// resource rows of the same package group into one selectable dataset row
// (title/notes = the first non-empty values; rows carry the per-resource
// mimetype/url so selection needs no extra round-trip)
function groupDatasets(rows: any[]): StandaloneDataset[] {
  const groups = new Map<string, StandaloneDataset>();
  for (const row of rows) {
    if (!row || typeof row !== "object") continue;
    const portal = String(row["portal"] ?? "").trim();
    const pkg = String(row["package"] ?? "").trim();
    if (!pkg) continue;
    const key = `${portal}|${pkg}`;
    let g = groups.get(key);
    if (!g) {
      g = { portal, package: pkg, key, title: "", notes: "", resources: [] };
      groups.set(key, g);
    }
    if (!g.title) g.title = rowTitle(row);
    if (!g.notes) g.notes = rowNotes(row);
    const url = String(row["url"] ?? "").trim();
    if (url && !g.resources.some((r) => r.url === url)) {
      g.resources.push({ title: rowTitle(row), mimetype: String(row["mimetype"] ?? ""), url });
    }
  }
  // structured-only results (add-geo-advanced-loaders task 4.3): keep
  // packages with at least one loadable resource — the structured
  // constant kinds (+ shapezip, which is a structured kind now) plus WFS
  // service urls; structureless-only packages are never offered
  return [...groups.values()]
    .filter((g) => g.title !== "" || g.notes !== "")
    .filter((g) => g.resources.some((r) => loaderClassFor(r.mimetype, r.url) !== null));
}

async function search(): Promise<void> {
  const q = state.query.trim();
  if (!q) return;
  state.loading = true;
  state.error = "";
  state.rowsCapNote = "";
  try {
    const r = await anonSearch({ query: q, rows: DATASET_STANDALONE_FETCH_ROWS });
    const groups = groupDatasets(Array.isArray(r?.results) ? r.results : []);
    state.list = groups.slice(0, DATASET_STANDALONE_LIST_ROWS);
    state.listedCount = groups.length;
    state.emptyResult = state.list.length === 0;
    const note = String(r?.note ?? "");
    state.rowsCapNote = note;
  } catch (e) {
    state.list = [];
    state.emptyResult = false;
    state.error = e instanceof Error ? e.message : String(e);
  } finally {
    state.loading = false;
  }
}

async function toggleSelected(key: string): Promise<void> {
  const i = state.selected.findIndex((d) => d.key === key);
  if (i >= 0) {
    state.selected.splice(i, 1);
  } else {
    const d = state.list.find((x) => x.key === key);
    if (d) state.selected.push(d);
  }
  await syncSelectionLock();
}

function isSelected(key: string): boolean {
  return state.selected.some((d) => d.key === key);
}

// the shared selection contract: the tray IS the agent's discovery lock —
// every tray change rebuilds the lock over the whole selection (one entry
// per dataset, per-dataset cached envelopes); an empty tray clears it
export async function syncSelectionLock(): Promise<void> {
  const mod = await import("@/services/agent");
  const agent = mod.useAgent();
  if (state.selected.length === 0) {
    agent.unlockDataset();
    return;
  }
  const selections = state.selected
    .filter((d) => d.package)
    .map((d) => ({
      id: d.package,
      portal: d.portal,
      title: d.title || d.package,
      resources: d.resources
        .filter((r) => r.url)
        .map((r) => ({ title: r.title, format: r.mimetype, url: r.url })),
    }));
  if (selections.length === 0) {
    agent.unlockDataset();
    return;
  }
  agent.lockDatasetSelections(selections);
}

// package-scoped resource fetch for the picker: the same public path with
// the packages facet; the anonymous rows cap applies (the picker surfaces
// the note when the package is larger than the bound)
export async function fetchPackageResources(pkg: string): Promise<{ resources: StandaloneResource[]; note: string }> {
  const q = pkg.replace(/^\|.*$/, "");
  const r = await anonSearch({
    query: q || pkg,
    rows: DATASET_PAGE_HARD_CAP,
    packages: [pkg],
  });
  const rows = Array.isArray(r?.results) ? r.results : [];
  const resources: StandaloneResource[] = [];
  for (const row of rows) {
    // defensive package filter: the endpoint facet already scopes, a
    // broader backend answer must not leak foreign rows into the picker
    if (String(row["package"] ?? "") !== pkg) continue;
    const url = String(row["url"] ?? "").trim();
    if (!url || resources.some((x) => x.url === url)) continue;
    resources.push({
      title: rowTitle(row),
      mimetype: String(row["mimetype"] ?? ""),
      url,
    });
  }
  return { resources, note: String(r?.note ?? "") };
}

// loader kind mapping (decouple-agent-and-search): the stored mimetype
// decides the loader class; geojson wins over the json token, txt/text
// maps last so structured kinds keep precedence
export function loaderClassFor(mimetype: string, url = ""): string | null {
  const u = String(url ?? "").toLowerCase();
  const s = String(mimetype ?? "").toLowerCase();
  // WFS ahead of everything (the stored 'wfs' kind AND raw service urls;
  // corpus rows may carry geojson mimetype on rewritten GetFeature links)
  if (s === "wfs" || s.includes("wfs") || u.includes("service=wfs")) return "loadwfs";
  // arcGIS REST FeatureServer/…/query endpoints (f=geojson) are geo
  // sources even with an empty corpus mimetype (ka-tp POI rows)
  if (/\/(?:featureserver|mapserver)\/\d+\/query/.test(u)) return "loadgeo";
  if (s.includes("shape") || u.endsWith(".zip") || u.includes(".zip?")) return "loadshapezip";
  if (s.includes("geojson")) return "loadgeo";
  if (s.includes("csv")) return "loadcsv";
  if (s.includes("xlsx") || s.includes("excel")) return "loadexcel";
  if (s.includes("json")) return "loadjson";
  if (s.includes("txt") || s.includes("text")) return "loadtext";
  return null;
}

function setOpen(value: boolean): void {
  state.open = value;
}

function setQuery(value: string): void {
  state.query = value;
}

// pane-session reset (agent.ts) clears the tray with the lock
export function clearAll(): void {
  state.selected = [];
  state.list = [];
  state.emptyResult = false;
  state.rowsCapNote = "";
  state.error = "";
}

// the picker's full package fetch enriches the tray entry in place (the
// lock must carry the COMPLETE resource list, not the 60-row window);
// returns the enriched tray entry or null when the dataset was deselected
export function enrichSelected(pkg: string, resources: StandaloneResource[]): StandaloneDataset | null {
  let hit: StandaloneDataset | null = null;
  for (const d of state.selected) {
    if (d.package === pkg) {
      d.resources = resources;
      hit = d;
      void syncSelectionLock();
    }
  }
  // the LIST row enriches too (the info preview reads it even when the
  // dataset is not selected)
  for (const d of state.list) {
    if (d.package === pkg && !state.selected.includes(d)) {
      d.resources = resources;
      hit = hit ?? d;
    }
  }
  return hit;
}

export function standaloneSearch() {
  return {
    state: readonly(state),
    search,
    toggleSelected,
    isSelected,
    setOpen,
    setQuery,
    fetchPackageResources,
    loaderClassFor,
    enrichSelected,
    syncSelectionLock,
    clearAll,
  };
}

// picker labels: corpus resource rows often repeat the DATASET title
// (ka-tp AGS FeatureServer rows: every url is ".../query?where=..."), so
// the row label derives from the url when the title is missing or
// identical to the package title — path tail + the meaningful query
// params (noise params dropped) keep the entries distinguishable
const NOISE_PARAMS = ["f", "outfields", "returngeometry", "service", "version", "request", "outputformat", "srsname", "resulttype"];

export function resourceDisplayLabel(title: string, url: string, datasetTitle = ""): string {
  const t = String(title ?? "").trim();
  if (t && t !== String(datasetTitle ?? "").trim()) return t;
  try {
    const u = new URL(url, window.location.href);
    const path = decodeURIComponent(u.pathname).split("/").filter(Boolean);
    const tail = path.slice(-2).join("/");
    const qs = [...u.searchParams.entries()]
      .filter(([k]) => !NOISE_PARAMS.includes(k.toLowerCase()))
      .map(([k, v]) => `${k}=${v}`)
      .slice(0, 2)
      .join(" · ");
    const label = (tail || u.hostname) + (qs ? " · " + qs : "");
    return label || url;
  } catch {
    return url;
  }
}
