// unit tests for the change journal (phase 08): actor-labelled entries,
// captured inverses per kind, reverse-order undo, offline restore of
// removed nodes, import snapshots and drift refusal, reversal entries
// appended ("nothing discarded").

import { describe, it, expect, beforeEach } from "vitest";
import { createPinia, setActivePinia } from "pinia";

setActivePinia(createPinia());

const { useJournal } = await import("@/services/journal");
type DesignExecutor = import("@/services/journal").DesignExecutor;
type JournalEntry = import("@/services/journal").JournalEntry;
type NodeSnapshot = import("@/services/journal").NodeSnapshot;

// fake executor: simulates the live graph (nodes, edges, options, store);
// mirrors the WorkFlow contract: recording happens AFTER the executor call
function makeFakeExecutor() {
  const nodes = new Map<string, NodeSnapshot>();
  const edges = new Map<string, { id: string; from: string; to: string; toPort?: string }>();
  const options = new Map<string, unknown[]>();
  const storeItems = new Map<string, any>();
  let importedDesign: any = null;
  const calls: string[] = [];
  let refuseNextRemove = false;

  let uuid = 0;
  const executor: DesignExecutor = {
    async addNode({ node }) {
      if (nodes.has(String(node.json.id))) return false; // drift: exists
      nodes.set(String(node.json.id), node);
      if (node.storedItem) storeItems.set(String(node.json.id), node.storedItem);
      for (const e of node.edges ?? []) edges.set(e.id, e);
      calls.push("addNode:" + node.json.id);
      return true;
    },
    async configureNode({ id, options: opts }) {
      if (!nodes.has(id)) return false;
      options.set(id, opts);
      calls.push("configureNode:" + id);
      return true;
    },
    async connectNode(spec) {
      if (!nodes.has(spec.from) || !nodes.has(spec.to)) return false;
      const id = spec.id ?? "e" + ++uuid;
      edges.set(id, { id, from: spec.from, to: spec.to, toPort: spec.toPort });
      calls.push("connectNode:" + spec.from + "->" + spec.to);
      return true;
    },
    async removeNode({ id }) {
      if (refuseNextRemove) {
        refuseNextRemove = false; // one-shot drift refusal
        return false;
      }
      if (!nodes.has(id)) return false;
      nodes.delete(id);
      storeItems.delete(id);
      calls.push("removeNode:" + id);
      return true;
    },
    async removeEdge({ id }) {
      if (!edges.has(id)) return false;
      edges.delete(id);
      calls.push("removeEdge:" + id);
      return true;
    },
    async clearWorkspace() {
      nodes.clear();
      edges.clear();
      options.clear();
      storeItems.clear();
      calls.push("clearWorkspace");
      return true;
    },
    async importSnapshot({ design }) {
      importedDesign = design;
      calls.push("importSnapshot");
      return true;
    },
  };
  return { executor, nodes, edges, options, storeItems, calls, importedDesign: () => importedDesign, refuseRemoveOnce: () => (refuseNextRemove = true) };
}

describe("change journal", () => {
  let journal: ReturnType<typeof useJournal>;

  beforeEach(() => {
    setActivePinia(createPinia());
    journal = useJournal();
  });

  it("records add/configure/connect with actor labels and undoes in reverse order", async () => {
    const h = makeFakeExecutor();
    journal.registerExecutor(h.executor);

    // caller applies first, records afterwards (WorkFlow contract)
    await h.executor.addNode({ node: { json: { id: "loadcsv1" }, edges: [] } });
    await h.executor.addNode({ node: { json: { id: "joindata1" }, edges: [] } });
    journal.recordAdd("agent", "loadcsv1");
    journal.recordAdd("agent", "joindata1");
    await h.executor.connectNode({ id: "e1", from: "loadcsv1", to: "joindata1", toPort: "A" });
    journal.recordConnect("agent", { id: "e1", from: "loadcsv1", to: "joindata1", toPort: "A" });
    journal.recordConfigure("user", "loadcsv1", [{ id: "sep", current: "," }]);

    expect(journal.canUndo).toBe(true);
    expect(journal.tail(2)[0].kind).toBe("configureNode");
    expect(journal.tail(2)[0].actor).toBe("user");

    // undo pops configure first, then the connect, then the adds
    expect(await journal.undo("user")).toBe(true);
    expect(h.calls.at(-1)).toBe("configureNode:loadcsv1");
    expect(await journal.undo("user")).toBe(true);
    expect(h.calls.at(-1)).toBe("removeEdge:e1");
    expect(await journal.undo("user")).toBe(true);
    expect(h.calls.at(-1)).toBe("removeNode:joindata1");
    expect(await journal.undo("user")).toBe(true);
    expect(h.calls.at(-1)).toBe("removeNode:loadcsv1");
    expect(journal.canUndo).toBe(false);
    // reversal entries recorded, originals marked (nothing discarded)
    expect(journal.entries.filter((e: JournalEntry) => e.kind === "undo").length).toBe(4);
    expect(journal.entries[0].undone).toBe(true);
  });

  it("restores a removed node offline from the captured snapshot", async () => {
    const h = makeFakeExecutor();
    journal.registerExecutor(h.executor);

    const snapshot: NodeSnapshot = {
      json: { id: "loadcsv1", config: { options: [] }, sigs: [] },
      edges: [{ id: "e9", from: "loadcsv1", to: "plot1", toPort: "A" }],
      storedItem: { id: "loadcsv1", data: [[1]], root: true, loaded: true },
    };
    // the removal already happened (live state lacks the node)
    journal.recordRemove("user", snapshot);

    expect(await journal.undo("user")).toBe(true);
    expect(h.calls).toContain("addNode:loadcsv1");
    expect(h.storeItems.has("loadcsv1")).toBe(true); // offline data restored
    expect(h.edges.has("e9")).toBe(true); // edges reconnected
  });

  it("undoes a design import as one snapshot entry", async () => {
    const h = makeFakeExecutor();
    journal.registerExecutor(h.executor);

    const design = { version: "0.8", nodes: [{ id: "n1" }] };
    journal.recordImport("agent", { design });

    expect(await journal.undo("user")).toBe(true);
    expect(h.calls.slice(-2)).toEqual(["clearWorkspace", "importSnapshot"]);
    expect(h.importedDesign()).toEqual(design);
  });

  it("refuses and stays applicable when the executor reports drift", async () => {
    const h = makeFakeExecutor();
    journal.registerExecutor(h.executor);

    await h.executor.addNode({ node: { json: { id: "loadcsv1" }, edges: [] } });
    journal.recordAdd("agent", "loadcsv1");
    // drift: the executor refuses the inverse
    h.refuseRemoveOnce();
    expect(await journal.undo("user")).toBe(false);
    // entry remains applicable; a matching executor call succeeds later
    expect(await journal.undo("user")).toBe(true);
    expect(h.calls.at(-1)).toBe("removeNode:loadcsv1");
  });

  it("reverts multiple steps, appending a reversal entry per step", async () => {
    const h = makeFakeExecutor();
    journal.registerExecutor(h.executor);

    await h.executor.addNode({ node: { json: { id: "n1" }, edges: [] } });
    await h.executor.addNode({ node: { json: { id: "n2" }, edges: [] } });
    journal.recordAdd("agent", "n1");
    journal.recordAdd("agent", "n2");

    const { undone, refused } = await journal.undoSteps(2, "user");
    expect(undone.map((u) => u.label)).toEqual(["added node n2", "added node n1"]);
    expect(undone.map((u) => u.kind)).toEqual(["addNode", "addNode"]);
    expect(undone.map((u) => u.actor)).toEqual(["agent", "agent"]);
    expect(refused).toBeUndefined();
    expect(h.calls.at(-1)).toBe("removeNode:n1");
    expect(journal.entries.filter((e: JournalEntry) => e.kind === "undo").length).toBe(2);
  });

  it("undoSteps: reverse-order mix of actors, undo entries not undoable, honest excess report", async () => {
    const h = makeFakeExecutor();
    journal.registerExecutor(h.executor);

    // caller applies first, records afterwards (WorkFlow contract)
    await h.executor.addNode({ node: { json: { id: "n10" }, edges: [] } });
    journal.recordAdd("agent", "n10");
    journal.recordConfigure("user", "n10", [{ id: "url", current: "/a.csv" }]);

    // request more than the tip can give: both available entries revert,
    // the over-request is reported honestly
    const { undone, refused } = await journal.undoSteps(5, "agent");
    expect(undone.map((u) => [u.kind, u.actor])).toEqual([
      ["configureNode", "user"],
      ["addNode", "agent"],
    ]);
    expect(refused).toBe("reverted 2 of 5 requested — journal tip reached");
    // the two reversal entries exist and are NOT undoable (canUndo false)
    const undoEntries = journal.entries.filter((e: JournalEntry) => e.kind === "undo");
    expect(undoEntries.length).toBe(2);
    // each reversal ran through the executor: configure-restore + node removal
    expect(h.calls.filter((c: string) => c.startsWith("configureNode")).length).toBe(1);
    expect(h.calls.filter((c: string) => c.startsWith("removeNode")).length).toBe(1);
    expect(journal.canUndo).toBe(false);
  });

  it("undo without executor or entries refuses cleanly", async () => {
    expect(await journal.undo()).toBe(false);
    journal.registerExecutor(makeFakeExecutor().executor);
    expect(await journal.undo()).toBe(false);
    expect(journal.canUndo).toBe(false);
  });
});

// label parity (change agent-smallmodel-tuning group 5): the canvas allocates
// the REAL edge label (running edge number) and the journal entries capture
// exactly that label, so an undo re-add reproduces the same edge label.
describe("journal edge label parity", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it("recordConnect stores the edge (with the allocated canvas label) verb", async () => {
    const journal = useJournal();
    journal.recordConnect("agent", {
      id: "e2",
      from: "loadcsv1",
      to: "selrows1",
      toPort: "A",
      label: "e2-A" as any,
    } as any);
    const entry: any = (journal.entries as any[]).at(-1);
    expect(entry.kind).toBe("connectNode");
    expect(entry.label).toBe("connected loadcsv1 -> selrows1:A");
  });

  it("recordRemoveEdge captures the actual edge label for the undo re-add", async () => {
    const journal = useJournal();
    journal.recordRemoveEdge("user", {
      id: "e3",
      from: "selrows1",
      to: "barplot1",
      toPort: "A",
      label: "e3-A.2" as any,
    } as any);
    const entry: any = (journal.entries as any[]).at(-1);
    expect(entry.kind).toBe("removeEdge");
    const inverse: any = (entry as any).inverse;
    expect(inverse.op).toBe("reAddEdge");
    expect(String(inverse.edge?.label)).toBe("e3-A.2");
  });
});
