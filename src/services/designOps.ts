// design operations seam (phase 08): WorkFlow.vue registers its validated
// node operations here on setup — the page owns the graph, so all agent
// tool calls (and any future non-component caller) go through this sink.
// Writes carry a journal actor ('agent' or 'user'); journaling still
// happens at the WorkFlow chokepoints, exactly like manual operations.

import { defineStore } from "pinia";
import type { JournalActor } from "@/services/journal";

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
  inputs: CatalogPort[];
  out: string; // declared output kind: dataframe | featureset
}

export interface CatalogDigest {
  classnames: CatalogEntry[];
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
  getCatalog(): CatalogDigest;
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
// catalog must fit ONE tool result (the chat loop caps result strings;
// a truncated catalog used to trigger identical getCatalog re-calls
// until the step budget stopped the run — live test 2026-12-12)
export function boundCatalogInfo(info: string, max = 240): string {
  const s = info.replace(/\s+/g, " ").trim();
  return s.length > max ? s.slice(0, max - 1) + "…" : s;
}

// hard id uniqueness (owner rule after live test: the agent minted 4
// nodes with the same name — after a design import nextNode resets and
// blind counters can collide): bumps a numeric suffix until the id is
// free; exported for tests
export function uniqueIdWithin(
  existing: string[],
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
        const valid = node.options.map((o) => o.id).join(", ");
        throw new Error(
          `cannot configure node "${id}" — invalid option id(s): ${Object.keys(currents).join(", ")}; valid ids: ${valid}`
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
    getCatalog(): CatalogDigest {
      return this.require().getCatalog();
    },
    getPorts(classname: string): string[] {
      return this.require().getPorts(classname);
    },
  },
});
