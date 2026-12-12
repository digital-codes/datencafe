// change journal (phase 08): one ordered, actor-labelled timeline of every
// design modification — agent-applied and manual. Recorded at the existing
// WorkFlow.vue chokepoints (and by the agent tools through the same paths),
// it powers undo-by-step: entries are popped in reverse order and their
// CAPTURED inverses run through the same validated executor paths.
//
// Semantics:
// - entries are append-only ("nothing discarded"); an undo marks the entry
//   and appends a reversal entry for the trace
// - node positions are NOT journalled (cosmetic, part of the design doc)
// - clearFlow is NOT journalled: clearing the workspace resets the journal
// - a design import is journalled as ONE snapshot entry (inverse: clear +
//   re-import the captured pre-import snapshot)

import { defineStore } from "pinia";

export type JournalActor = "agent" | "user";

export type JournalKind =
  | "addNode"
  | "configureNode"
  | "connectNode"
  | "removeNode"
  | "removeEdge"
  | "importDesign"
  | "undo";

// edge record captured in snapshots/inverses (0.8 flow edge shape)
export interface JournalEdge {
  id: string;
  from: string;
  to: string;
  toPort?: string;
  label?: string;
}

// full capture needed to re-add a node offline
export interface NodeSnapshot {
  json: Record<string, unknown>; // DcNode.json() incl. config/sigs/specs
  edges: JournalEdge[]; // edges that referenced this node
  storedItem?: Record<string, unknown>; // PubStore item (data!)
  position?: { x: number; y: number }; // canvas position (NOT journaled as
  // its own entry — only kept so the inverse restores the node in place)
}

// pre-import workspace capture (whole live document, per design D5)
export interface ImportSnapshot {
  design: unknown; // a 0.8 design document
}

export interface JournalEntry {
  id: number;
  actor: JournalActor;
  kind: JournalKind;
  label: string;
  undone: boolean;
  // inverse instruction executed by the DesignExecutor on undo
  inverse:
    | { op: "removeNode"; id: string }
    | { op: "configureNode"; id: string; options: unknown[] }
    | { op: "removeEdge"; id: string }
    | { op: "reAddEdge"; edge: JournalEdge }
    | { op: "reAddNode"; node: NodeSnapshot }
    | { op: "reImport"; snapshot: ImportSnapshot }
    | null; // 'undo' entries are themselves not undoable
}

// the executor is implemented by WorkFlow.vue on mount (the page owns the
// graph); the journal can never touch internal state directly
export interface DesignExecutor {
  addNode(spec: { node: NodeSnapshot }): Promise<boolean>;
  configureNode(spec: { id: string; options: unknown[] }): Promise<boolean>;
  connectNode(spec: JournalEdge): Promise<boolean>;
  removeNode(spec: { id: string }): Promise<boolean>;
  removeEdge(spec: { id: string }): Promise<boolean>;
  clearWorkspace(): Promise<boolean>;
  importSnapshot(spec: ImportSnapshot): Promise<boolean>;
}

export const useJournal = defineStore("journal", {
  state: () => ({
    entries: [] as JournalEntry[],
    nextId: 1,
    cursor: -1, // index of the last applied entry
    lastError: "" as string,
    executor: null as DesignExecutor | null,
  }),
  getters: {
    // tip of the undo stack (the entry the next undo would reverse)
    tip: (state): JournalEntry | null => {
      for (let i = state.cursor; i >= 0; i--) {
        const e = state.entries[i];
        if (e && e.kind !== "undo" && !e.undone) return e;
      }
      return null;
    },
    canUndo(): boolean {
      return this.tip !== null;
    },
    // compact digest for the agent planning stage (most recent first)
    tail: (state) => (n: number) => {
      const out: Array<{ actor: JournalActor; kind: JournalKind; label: string; undone: boolean }> = [];
      for (let i = state.entries.length - 1; i >= 0 && out.length < n; i--) {
        const e = state.entries[i];
        out.push({ actor: e.actor, kind: e.kind, label: e.label, undone: e.undone });
      }
      return out;
    },
  },
  actions: {
    registerExecutor(exec: DesignExecutor) {
      this.executor = exec;
    },
    unregisterExecutor() {
      this.executor = null;
    },
    // reset without touching the workspace (clearFlow responsibility)
    reset() {
      this.entries = [];
      this.cursor = -1;
      this.nextId = 1;
      this.lastError = "";
    },

    // ------------------------------------------------ recording
    // record* helpers assume the caller has ALREADY applied the action
    // through the validated paths; the journal only captures the inverse.
    recordAdd(actor: JournalActor, id: string, label?: string) {
      this.push(actor, {
        kind: "addNode",
        label: label ?? `added node ${id}`,
        inverse: { op: "removeNode", id },
      });
    },
    recordConfigure(
      actor: JournalActor,
      id: string,
      prevOptions: unknown[],
      label?: string
    ) {
      this.push(actor, {
        kind: "configureNode",
        label: label ?? `configured ${id}`,
        inverse: { op: "configureNode", id, options: prevOptions },
      });
    },
    recordConnect(actor: JournalActor, edge: JournalEdge, label?: string) {
      this.push(actor, {
        kind: "connectNode",
        label: label ?? `connected ${edge.from} -> ${edge.to}${edge.toPort ? ":" + edge.toPort : ""}`,
        inverse: { op: "removeEdge", id: edge.id },
      });
    },
    recordRemoveEdge(
      actor: JournalActor,
      edge: JournalEdge,
      label?: string
    ) {
      this.push(actor, {
        kind: "removeEdge",
        label: label ?? `removed edge ${edge.from} -> ${edge.to}`,
        inverse: { op: "reAddEdge", edge },
      });
    },
    recordRemove(
      actor: JournalActor,
      snapshot: NodeSnapshot,
      label?: string
    ) {
      this.push(actor, {
        kind: "removeNode",
        label: label ?? `removed node ${String(snapshot.json?.id ?? "?")}`,
        inverse: { op: "reAddNode", node: snapshot },
      });
    },
    recordImport(actor: JournalActor, snapshot: ImportSnapshot, label?: string) {
      this.push(actor, {
        kind: "importDesign",
        label: label ?? "imported design",
        inverse: { op: "reImport", snapshot },
      });
    },

    push(
      actor: JournalActor,
      spec: { kind: JournalKind; label: string; inverse: JournalEntry["inverse"] }
    ): number {
      const id = this.nextId++;
      this.entries.push({
        id,
        actor,
        kind: spec.kind,
        label: spec.label,
        undone: false,
        inverse: spec.inverse,
      });
      this.cursor = this.entries.length - 1;
      return id;
    },

    // ------------------------------------------------ undo engine
    // pops the last applied entry (reverse order) and applies its captured
    // inverse through the executor; on success the entry is marked and a
    // reversal entry is appended
    async undo(actor: JournalActor = "user"): Promise<boolean> {
      const entry = this.tip;
      if (!entry || !this.executor) {
        this.lastError = entry ? "no executor attached" : "nothing to undo";
        return false;
      }
      const ok = await this.applyInverse(entry);
      if (!ok) {
        // executor refused (state drifted) — entry stays applicable
        return false;
      }
      entry.undone = true;
      this.cursor = this.entries.indexOf(entry) - 1;
      // reversal recorded as its own entry (not itself undoable)
      this.entries.push({
        id: this.nextId++,
        actor,
        kind: "undo",
        label: "undo: " + entry.label,
        undone: false,
        inverse: null,
      });
      this.cursor = this.entries.length - 1;
      return true;
    },

    // revert N steps (chat "revert build"); stops at the first refusal.
    // Returns the undone entries (labels + actors, in hand-back order =
    // reverse application) and an honest refused reason when fewer were
    // possible than requested (empty journal / drift / missing inverse).
    async undoSteps(
      steps: number,
      actor: JournalActor = "user"
    ): Promise<{
      undone: Array<{ id: number; label: string; actor: JournalActor; kind: string }>;
      refused?: string;
    }> {
      const undone: Array<{ id: number; label: string; actor: JournalActor; kind: string }> = [];
      let refused: string | undefined;
      const n = Math.max(0, steps);
      for (let i = 0; i < n; i++) {
        const entry = this.tip;
        if (!(await this.undo(actor))) {
          refused = !entry
            ? undone.length > 0
              ? `reverted ${undone.length} of ${n} requested — journal tip reached`
              : "nothing to undo"
            : this.lastError || "executor refused (state drift or missing inverse)";
          break;
        }
        undone.push({
          id: entry!.id,
          label: entry!.label,
          actor: entry!.actor,
          kind: entry!.kind,
        });
      }
      return { undone, refused };
    },

    async applyInverse(entry: JournalEntry): Promise<boolean> {
      const exec = this.executor!;
      const inv = entry.inverse;
      if (!inv) {
        this.lastError = "entry has no inverse";
        return false;
      }
      try {
        switch (inv.op) {
          case "removeNode":
            return await exec.removeNode({ id: inv.id });
          case "configureNode":
            return await exec.configureNode({ id: inv.id, options: inv.options });
          case "removeEdge":
            return await exec.removeEdge({ id: inv.id });
          case "reAddEdge":
            return await exec.connectNode(inv.edge);
          case "reAddNode":
            return await exec.addNode({ node: inv.node });
          case "reImport": {
            if (!(await exec.clearWorkspace())) return false;
            return await exec.importSnapshot(inv.snapshot);
          }
          default:
            this.lastError = "unknown inverse op";
            return false;
        }
      } catch (e) {
        this.lastError = String((e as Error)?.message ?? e);
        return false;
      }
    },
  },
});
