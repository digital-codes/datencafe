import { CATALOG_BRIEF_BOUND, CATALOG_FUNCTION_BOUND, CATALOG_INFO_BOUND } from "@/services/generatedConstants";;
// design operations seam (phase 08): WorkFlow.vue registers its validated
// node operations here on setup — the page owns the graph, so all agent
// tool calls (and any future non-component caller) go through this sink.
// Writes carry a journal actor ('agent' or 'user'); journaling still
// happens at the WorkFlow chokepoints, exactly like manual operations.

import { defineStore } from "pinia";
import { marked } from "marked";
import type { JournalActor } from "@/services/journal";
import { storyScalar } from "@/services/StringUtils";
import { capLog } from "@/services/capDebug";

// one serialised node for getState(): id, class, display, live options,
// listening signals and per-port data schemas (specs, phase 07)
export interface DesignNodeState {
  id: string;
  classname: string;
  type: string;
  display: boolean;
  options: Array<{ id: string; label?: string; current?: unknown; value?: unknown; select?: boolean; type?: string }>;
  sigs: Array<{ signal: string; port: string }>;
  specs: Array<{ port: string; columns: string[]; types: string[] }>;
}

export interface DesignState {
  nodes: DesignNodeState[];
  edges: Array<{ id: string; from: string; to: string; toPort?: string; label?: string }>;
  journal: Array<{ actor: JournalActor; kind: string; label: string; undone: boolean }>;
}

// cheap design fingerprint for the agent loop guard (change
// add-agent-loop-guard): the shape that counts as "same design" — node
// identity + configured option currents + edges, order-normalised. The
// journal is EXCLUDED on purpose: it grows on every write (incl. refused
// ones), so two unproductive writes must fingerprint equal. Exported for
// tests.
export function designFingerprint(state: DesignState): string {
  const nodes = [...state.nodes]
    .map((n) => {
      const opts = Array.isArray(n.options)
        ? n.options
            .map(
              (o) =>
                `${o.id}=${JSON.stringify(
                  o.current !== undefined ? o.current : (o.value ?? "")
                )}`
            )
            .sort()
            .join(";")
        : "";
      return `${n.id}|${n.classname}|${opts}`;
    })
    .sort();
  const edges = [...state.edges]
    .map((e) => `${e.from}|${e.to}|${e.toPort ?? ""}`)
    .sort();
  return `N[${nodes.join("|")}]E[${edges.join("|")}]`;
}

export interface PreviewData {
  id: string;
  columns: string[];
  rows: Array<Array<unknown>>;
  // captured node warning (e.g. loadjson refusing a FeatureCollection with
  // the loadgeo advice) — surfaced so the agent's read loop can respect it
  warning?: string;
}

// the catalogue digest the tools expose: per node the id, group, display
// flag, localized label + description (nodeTypes.json info texts) and the
// declared input ports — so the model knows what each node is, what it
// needs and whether/when it can be configured (option details stay
// per-node runtime knowledge learned via getState)
export interface CatalogPort {
  id: string;
  kind?: string; // dataframe | featureset (change geo-bridge-nodes)
}

export interface CatalogEntry {
  id: string;
  group: string;
  display: boolean;
  label: string;
  info: string;
  function?: string; // machine-oriented implementation description (nodeTypes.json)
  inputs: CatalogPort[];
  out: string; // declared output kind: dataframe | featureset
}

export interface CatalogDigest {
  classnames: CatalogEntry[];
}

// two-tier catalog (2026-12-21): with a class id the digest answer carries
// THIS class's full entry (label + full info + bounded fn text + ports)
export interface CatalogDetail {
  classname: CatalogEntry;
}

export interface DesignOpsSink {
  addNode(type: string, actor?: JournalActor): Promise<string | null>;
  configureNode(
    id: string,
    currents: Record<string, unknown>,
    actor?: JournalActor
  ): Promise<boolean>;
  connectNode(
    from: string,
    to: string,
    toPort?: string,
    actor?: JournalActor
  ): Promise<string | null>;
  removeNode(id: string, actor?: JournalActor): Promise<boolean>;
  removeEdge(id: string, actor?: JournalActor): Promise<boolean>;
  getState(): DesignState;
  getPreview(nodeId?: string): PreviewData[];
  getCatalog(classid?: string): CatalogDigest;
  getPorts(classname: string): string[];
}

// ------------------------------------------------------------- validation
// shared pure validators so every caller (WorkFlow sink, agent tool tests)
// rejects invalid actions against the app's real option/ports shapes.

// map {optionId -> current} onto the live option list; refuses unknown
// option ids and select values outside the option's value list
export function mapCurrents(
  options: Array<{ id: string; value?: unknown; current?: unknown }>,
  currents: Record<string, unknown>
): { ok: boolean; nextOptions: Array<Record<string, unknown>> } {
  let ok = true;
  const nextOptions = options.map((o) => {
    if (currents[o.id] === undefined) return { ...o };
    if (
      Array.isArray(o.value) &&
      (o.value as unknown[]).includes(currents[o.id]) === false
    ) {
      ok = false;
      return { ...o };
    }
    return { ...o, current: currents[o.id] };
  });
  for (const id of Object.keys(currents)) {
    if (!options.some((o) => o.id === id)) ok = false;
  }
  return { ok, nextOptions: nextOptions as Array<Record<string, unknown>> };
}

// compact per-node description bound for the catalog digest: the whole
// catalog must fit ONE tool result; a truncated catalog used to trigger
// identical getCatalog re-calls until the step budget stopped the run
// (live test 2026-12-12). Cap-debug alert when the bound actually cuts.
export function boundCatalogInfo(info: string, max = CATALOG_INFO_BOUND): string {
  const s = info.replace(/\s+/g, " ").trim();
  if (s.length > max) {
    capLog("src/services/designOps.ts boundCatalogInfo", {
      cap: String(max),
      originalLen: String(s.length),
    });
    return s.slice(0, max - 1) + "…";
  }
  return s;
}

// bound for the machine-oriented function description in the catalog
// digest: the full nodeTypes.json text may be longer, but the digest copy
// is truncated here so the whole catalog still fits ONE tool result
// (a truncated catalog used to trigger identical getCatalog re-calls
// until the budget stopped the run). Cap-debug alert when it cuts.
// brief per-class digest line bound (two-tier catalog, 2026-12-21):
// the model-facing NODE CATALOG anchor carries a SHORT description so the
// anchor fits the context budget with room for history; the full fn:
// contract per class rides the getCatalog(classid) detail answer
export function boundCatalogBrief(info: string, max = CATALOG_BRIEF_BOUND): string {
  // NO cap-debug alert here: the short line IS the two-tier contract —
  // the clip pair with the full per-class detail fetch (owner decision
  // 2026-12-21, same family as "previewing 5 rows is not clipping")
  const s = info.replace(/\s+/g, " ").trim();
  return s.length > max ? s.slice(0, max - 1) + "…" : s;
}

export function boundCatalogFunction(fn: string | undefined, max = CATALOG_FUNCTION_BOUND): string {
  if (!fn) return "";
  const s = fn.replace(/\s+/g, " ").trim();
  if (s.length > max) {
    capLog("src/services/designOps.ts boundCatalogFunction", {
      cap: String(max),
      originalLen: String(s.length),
    });
    return s.slice(0, max - 1) + "…";
  }
  return s;
}

// one catalog-anchor line per node class: ports render as "id:kind"
// (A:dataframe, B:dataframe) and the output kind closes the line — the
// pre-anchor used to join the raw input OBJECTS with "/" and showed
// "[object Object]/[object Object]" (live session 2026-12-16: the model
// could not read the required port formats). Exported for tests.
export function catalogLine(entry: {
  id: string;
  group: string;
  label: string;
  info: string;
  function?: string;
  inputs: Array<{ id: string; kind?: string }>;
  out?: string;
}): string {
  const fn = entry.function ? ` | fn: ${entry.function}` : "";
  const inputs = entry.inputs.length
    ? ` (inputs: ${entry.inputs
        .map((p) => `${p.id}${p.kind ? `:${p.kind}` : ""}`)
        .join(", ")})`
    : "";
  const out = entry.out ? ` -> out:${entry.out}` : "";
  return `${entry.id} [${entry.group}] ${entry.label}: ${entry.info}${fn}${inputs}${out}`;
}

// escape + <br>: story metadata / story text are plain text and must reach
// the print page (v-html) escaped, with newlines as line breaks; exported
// for tests.
export function escBr(s: unknown): string {
  return String(s ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll("\n", "<br>");
}

// story metadata for print: flatten unknown values (legacy VaSelect option
// objects leaked into story.category/tags, printed as "[object Object]" —
// owner PDF 2026-12-17) to a readable scalar; empty prints as a dash,
// never "undefined"/"[object Object]". Exported for tests.
export function printMeta(v: unknown): string {
  const s = storyScalar(v);
  return s === "" ? "-" : s;
}

// printable agent-protocol HTML: full Du/Assistenz pairs — the PDF used to
// list ONLY the user queries ("Agent tasks" <li> per task) and dropped the
// assistant replies entirely, so the print showed two lines where the story
// held the whole log (owner report 2026-12-16, change geo-points-from-table).
// Tasks print as ESCAPED plain text; assistant replies are markdown (bold,
// lists — the model's natural phrasing, seen raw as "**…" in the owner PDF
// 2026-12-17) and render through the pinned marked parser. Pure + exported
// for tests.
export function agentProtocolHtml(
  tasks: string[],
  replies: string[],
  labels: { heading?: string; you?: string; assistant?: string },
  style: { h2?: string; ul?: string }
): string {
  const t = Array.isArray(tasks) ? tasks : [];
  const r = Array.isArray(replies) ? replies : [];
  if (t.length === 0 && r.length === 0) return "";
  const h2 = style?.h2 ?? "";
  const ul = style?.ul ?? "";
  const you = labels?.you ?? "Du";
  const assist = labels?.assistant ?? "Assistenz";
  const esc = (s: string) =>
    String(s).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
  const br = (s: string) => esc(s).replaceAll("\n", "<br>");
  const md = (s: string) => String(marked.parse(String(s ?? ""), { async: false })); let htm = `<h2 style='${h2}'>${labels?.heading ?? "Assistenz-Protokoll"}</h2>\n`;
  htm += `<ul style='${ul || "padding-left: 1rem; text-align:left;"}'>\n`;
  const n = Math.max(t.length, r.length);
  for (let i = 0; i < n; i++) {
    if (t[i]) {
      htm += `<li style='font-weight:600;padding-bottom:0.4rem;'><span style='font-size:0.7rem;letter-spacing:0.4px;'>${you}</span> ${br(t[i])}</li>\n`;
    }
    if (r[i]) {
      htm += `<li style='color:#5b6472;padding-bottom:0.4rem;'><span style='font-size:0.7rem;letter-spacing:0.4px;'>${assist}</span> ${md(r[i])}</li>\n`;
    }
  }
  htm += "</ul>\n";
  return htm;
}

// hard id uniqueness (owner rule after live test: the agent minted 4
// nodes with the same name — after a design import nextNode resets and
// blind counters can collide): bumps a numeric suffix until the id is
// free; exported for tests
export function uniqueIdWithin(  existing: string[],
  desired: string
): { id: string; changed: boolean } {
  const taken = new Set(existing.map(String));
  if (!taken.has(desired)) return { id: desired, changed: false };
  const m = desired.match(/^(.*?)(\d+)$/);
  const prefix = m ? m[1] : desired;
  let k = m ? parseInt(m[2], 10) : 0;
  do {
    k += 1;
  } while (taken.has(prefix + k));
  return { id: prefix + k, changed: true };
}

// pick/validate a connection port: a requested port must be declared; without
// one, the first free input is picked
export function validatePort(
  declared: string[],
  occupancy: Record<string, boolean> | undefined,
  requested?: string
): { ok: boolean; port?: string } {
  if (requested !== undefined && requested !== null) {
    return { ok: declared.includes(requested), port: requested };
  }
  const free = Object.entries(occupancy ?? {})
    .filter(([, occupied]) => !occupied)
    .map(([p]) => p);
  if (free.length === 0) return { ok: false };
  return { ok: true, port: free[0] };
}

// clip a rendered table to the first data rows (pdf embedding: the canvas
// shows the visible part of the table view — the print must not reproduce
// thousands of rows; owner rule 2026-12-13: clip at ~10). Header rows
// (thead) always stay; returns the count of removed rows. Pure, jsdom-safe.
export function clipTableRows(html: string, maxRows = 10): { html: string; clipped: number } {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const rows = Array.from(doc.querySelectorAll("table tr")).filter(
    (r) => !r.closest("thead")
  );
  if (rows.length <= maxRows) return { html, clipped: 0 };
  for (const r of rows.slice(maxRows)) r.remove();
  return { html: doc.body.innerHTML, clipped: rows.length - maxRows };
}

export const useDesignOps = defineStore("designOps", {
  state: () => ({
    sink: null as DesignOpsSink | null,
  }),
  actions: {
    register(sink: DesignOpsSink) {
      this.sink = sink;
    },
    require(): DesignOpsSink {
      if (!this.sink) {
        throw new Error("workspace not attached (no sink registered)");
      }
      return this.sink;
    },
    // -------------------------------------------------- validated writes
    async addNode(type: string, actor: JournalActor = "agent"): Promise<string> {
      const id = await this.require().addNode(type, actor);
      if (id === null) {
        // self-correction loop: name the valid ids so the model can retry
        const ids = this.require()
          .getCatalog()
          .classnames.map((c) => c.id)
          .join(", ");
        throw new Error(`unknown node type "${type}" — valid ids: ${ids}`);
      }
      return id;
    },
    async configureNode(
      id: string,
      currents: Record<string, unknown>,
      actor: JournalActor = "agent"
    ): Promise<void> {
      // configure() exceptions from the sink surface as-is (the model sees
      // the real cause); only unknown node / invalid option become false
      const ok = await this.require().configureNode(id, currents, actor);
      if (!ok) {
        const node = this.require()
          .getState()
          .nodes.find((n) => n.id === id);
        if (!node) {
          throw new Error(
            `cannot configure node "${id}" (unknown node id — check getState)`
          );
        }
      if (node.options.length === 0) {
        throw new Error(
          `cannot configure node "${id}" — no options yet: connect its data input first, then getState`
        );
      }
      const keys = Object.keys(currents);
      // dynamic selects rebuilt from input data (e.g. geocreate lat/lon) start
      // with an EMPTY value list: currents can be "correct" column names that
      // simply cannot pass yet — name that state instead of a generic error
      const unfed = keys.filter((k) => {
        const o = (node.options as Array<{ id: string; value?: unknown }>).find(
          (op) => op.id === k
        );
        return (
          o !== undefined &&
          Array.isArray(o.value) &&
          (o.value as unknown[]).length === 0
        );
      });
      if (unfed.length > 0 && unfed.length === keys.length) {
        throw new Error(
          `cannot configure node "${id}" — select option(s) ${unfed.join(", ")} have no choices yet: connect their data input first, then getState`
        );
      }
      const valid = node.options.map((o) => o.id).join(", ");
      throw new Error(
        `cannot configure node "${id}" — invalid option id(s): ${keys.join(", ")}; valid ids: ${valid}`
      );
      }
    },
    async connectNode(
      from: string,
      to: string,
      toPort?: string,
      actor: JournalActor = "agent"
    ): Promise<string> {
      const id = await this.require().connectNode(from, to, toPort, actor);
      if (id === null) {
        throw new Error(
          "connection rejected (unknown node, occupied port, or a missing/mismatched target port, or a display/output source — those have no outgoing port)"
        );
      }
      return id;
    },
    async removeNode(id: string, actor: JournalActor = "agent"): Promise<void> {
      const ok = await this.require().removeNode(id, actor);
      if (!ok) {
        throw new Error(`cannot remove node "${id}" (unknown or protected)`);
      }
    },
    async removeEdge(id: string, actor: JournalActor = "agent"): Promise<void> {
      const ok = await this.require().removeEdge(id, actor);
      if (!ok) {
        const ids = this.require().getState().edges.map((e) => e.id).join(", ");
        throw new Error(
          `cannot remove edge "${id}" (unknown id) — valid edges: ${ids || "none"}`
        );
      }
    },
    // ------------------------------------------------------------- reads
    getState(): DesignState {
      return this.require().getState();
    },
    getPreview(nodeId?: string): PreviewData[] {
      return this.require().getPreview(nodeId);
    },
    getCatalog(classid?: string): CatalogDigest {
      return this.require().getCatalog(classid);
    },
    getPorts(classname: string): string[] {
      return this.require().getPorts(classname);
    },
  },
});
