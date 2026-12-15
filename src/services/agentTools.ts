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

// ------------------------------------------------------------- read stack

// direct -> same-origin corsProxy (phase-05 pattern; the manual bridge is
// a node-load concern, not a tool concern). Returns text or throws.
async function fetchText(url: string): Promise<string> {
  const direct = await testFetch(url, "csv");
  if (direct.success) return direct.data as string;
  const proxied = await testFetch(url, "csv", true);
  if (proxied.success) return proxied.data as string;
  throw new Error(`fetch failed for ${url}`);
}

async function fetchJson(url: string): Promise<any> {
  const direct = await testFetch(url, "json");
  if (direct.success) return direct.data;
  const proxied = await testFetch(url, "json", true);
  if (proxied.success) return proxied.data;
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

const truncate = (s: unknown, n: number) =>
  String(s ?? "").length > n ? String(s).slice(0, n) + "…" : String(s ?? "");

// --------------------------------------------------------- CKAN backends

async function ckanSearch(query: string, opts: { rows?: number; tags?: string[]; portal?: string; where?: "db" | "portal" }) {
  const tpl = loadDatasetTemplate();
  const portal =
    tpl.portals.find((p) => p.id === (opts.portal ?? "")) ?? tpl.portals[0];
  if (!portal) throw new Error("no dataset portal configured");
  // DB-first (owner decision 2026-12-15): the default mode queries the
  // indexed Postgres corpus (hybrid vector/trigram); the live portal
  // keyword search runs only on the explicit where="portal" or as the
  // graceful fallback below
  if (opts.where !== "portal") {
    try {
      // server-side hybrid search (pgvector + pg_trgm), bounded like Solr
      const r = await callAgentSearch({
        query,
        ...(opts.portal ? { portal: opts.portal } : {}),
        rows: opts.rows ?? 6,
        tags: opts.tags ?? [],
      });
      const results: Array<Record<string, unknown>> = (r as any).results ?? [];
      return results.map((row: Record<string, unknown>) => ({ ...row, search: "db" }));
    } catch (e) {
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
        if (!/^https?:\/\//.test(url)) throw new Error("invalid resource url");
        const text = await fetchText(url);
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
          portal: { type: "string", description: "portal id from datasets template" },
          where: {
            type: "string",
            enum: ["db", "portal"],
            description:
              'db (default) = search the indexed search database; portal = live keyword search in the open-data portal (only when the user explicitly asks for portal contents)',
          },
        },
        required: ["query"],
      },
      execute: async (args) =>
        ckanSearch(String(args.query ?? ""), {
          rows: args.rows ? Number(args.rows) : undefined,
          tags: Array.isArray(args.tags) ? (args.tags as string[]) : undefined,
          portal: args.portal ? String(args.portal) : undefined,
          where: args.where === "portal" ? "portal" : "db",
        }),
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
        return {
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
        await ops().configureNode(String(args.id ?? ""), (args.currents ?? {}) as Record<string, unknown>);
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
        const id = await ops().connectNode(
          String(args.from ?? ""),
          String(args.to ?? ""),
          args.toPort ? String(args.toPort) : undefined
        );
        return { id };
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
