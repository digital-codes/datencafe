// tests for add-dataset-discovery-lock: selection-card lock, search
// refusal while locked, run-start unlock on user instruction, cached
// detail serve for the locked id, discard/reset clearing, coverage
// binding to the locked urls (gapped "alle" plans) and — for 3.4 — the
// selector card parse without any write-gate side effect.
import { describe, it, expect, beforeEach, vi } from "vitest";
import { createPinia, setActivePinia } from "pinia";

const plainRun = (message: any) => ({
  ok: true, status: 200,
  json: async () => ({
    status: "ok", model: "m", provider: "p",
    message: { role: "assistant", ...message },
  }),
});
const tc = (id: string, name: string, args: string) =>
  ({ id, type: "function", function: { name, arguments: args } });

const LOCK_SEL = {
  id: "allgemeinbildende-schulen",
  portal: "ka-tp",
  title: "Allgemeinbildende Schulen",
  resources: [
    { title: "Grundschulen", format: "CSV", url: "https://transparenz.karlsruhe.de/x/grundschulen.csv" },
    { title: "Gymnasien", format: "CSV", url: "https://transparenz.karlsruhe.de/x/gymnasien.csv" },
  ],
};

async function freshAgent() {
  const { useDesignOps } = await import("@/services/designOps");
  useDesignOps().register({
    addNode: async () => "N1",
    configureNode: async () => true,
    connectNode: async () => "e1",
    removeNode: async () => true,
    removeEdge: async () => true,
    getState: () => ({ nodes: [], edges: [] }),
    getPreview: () => [],
    getCatalog: () => ({ classnames: [{ id: "loadcsv", group: "source", display: false, label: "CSV load", info: "loads csv.", inputs: [] }] }),
    getPorts: () => [],
  } as any);
  const { UserStore } = await import("@/services/UserStore");
  const us: any = UserStore();
  vi.spyOn(us, "jwtVerify").mockResolvedValue(true);
  us.$patch({ token: "t", key: "k" } as any);
  const { useAgent } = await import("@/services/agent");
  const { agentPrompts } = await import("@/services/agentPrompts");
  const agent = useAgent();
  return { agent, prompts: agentPrompts("en") };
}

// relay + agentSearch double router: tool executes of the discovery tools
// hit agentSearch.php; the model turns hit agentChat.php
function stubRouter(seq: any[], searchBody?: unknown): { fetchMock: any; calls: string[] } {
  const calls: string[] = [];
  let i = 0;
  const fetchMock = vi.fn(async (url: unknown) => {
    const u = String(url);
    calls.push(u);
    if (u.includes("agentChat")) {
      return seq[Math.min(i++, seq.length - 1)];
    }
    if (u.includes("package_show")) {
      const ckan = {
        success: true,
        result: {
          name: "allgemeinbildende-schulen",
          title: "Allgemeinbildende Schulen",
          resources: [
            { name: "Grundschulen", format: "CSV", url: "https://transparenz.karlsruhe.de/x/grundschulen.csv" },
            { name: "Gymnasien", format: "CSV", url: "https://transparenz.karlsruhe.de/x/gymnasien.csv" },
          ],
        },
      };
      return {
        ok: true, status: 200,
        headers: new Headers({ "content-type": "application/json" }),
        json: async () => ckan,
        text: async () => JSON.stringify(ckan),
        arrayBuffer: async () =>
          new TextEncoder().encode(JSON.stringify(ckan)).buffer as ArrayBuffer,
      };
    }
    const body = searchBody ?? { status: "ok", results: [] };
    return {
      ok: true, status: 200,
      headers: new Headers({ "content-type": "application/json" }),
      json: async () => body,
      text: async () => JSON.stringify(body),
      arrayBuffer: async () =>
        new TextEncoder().encode(JSON.stringify(body)).buffer as ArrayBuffer,
    };
  });
  vi.stubGlobal("fetch", fetchMock);
  return { fetchMock, calls };
}

const toolResults = (agent: any) =>
  (agent.messages as any[]).filter((m) => m.role === "tool").map((m) => String(m.content));

describe("dataset discovery lock", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.unstubAllGlobals();
  });

  it("search_datasets is refused honestly and WITHOUT an upstream query while locked", async () => {
    const { agent, prompts } = await freshAgent();
    expect(agent.lockDataset(LOCK_SEL)).toBe(true);
    const seq = [
      plainRun({ content: "", tool_calls: [tc("c1", "search_datasets", '{"query":"schulstandorte"}')] }),
      plainRun({ content: "answer aside", tool_calls: null }),
    ];
    const { calls } = stubRouter(seq);
    await agent.send("continue with the plan", "en");
    const expected = String(prompts.texts.discoveryLocked ?? "").replace("{dataset}", "Allgemeinbildende Schulen");
    expect(toolResults(agent).some((c) => c.includes("ERROR: " + expected))).toBe(true);
    // NO agentSearch round-trip happened: the refusal is harness-side
    expect(calls.some((u) => u.includes("agentSearch"))).toBe(false);
    // the lock stands (no unauthorized self-unlock)
    expect(agent.datasetLock?.id).toBe("allgemeinbildende-schulen");
  });

  it("a user-instructed re-search unlocks at run start and the search executes", async () => {
    const { agent } = await freshAgent();
    agent.lockDataset(LOCK_SEL);
    const searchBody = { status: "ok", results: [{ id: "other-ds", title: "Other" }] };
    const seq = [
      plainRun({ content: "", tool_calls: [tc("c1", "search_datasets", '{"query":"anderes thema"}')] }),
      plainRun({ content: "fresh results", tool_calls: null }),
    ];
    const { calls } = stubRouter(seq, searchBody);
    await agent.send("suche neu nach anderem Thema", "de");
    expect(agent.datasetLock).toBe(null);
    expect(calls.some((u) => u.includes("agentSearch"))).toBe(true);
    expect(toolResults(agent).some((c) => c.includes("other-ds"))).toBe(true);
  });

  it("get_dataset answers from the locked envelope for the locked id (fromCache), without a backend call", async () => {
    const { agent } = await freshAgent();
    agent.lockDataset(LOCK_SEL);
    const { executeTool } = await import("@/services/agentTools");
    const { fetchMock } = stubRouter([], { status: "ok", results: [] });
    const res: any = await executeTool("get_dataset", { id: "allgemeinbildende-schulen" }, { actor: "agent", writeAllowed: false });
    expect(res.ok).toBe(true);
    expect(res.result?.fromCache).toBe(true);
    expect(res.result?.total).toBe(2);
    expect(res.result?.distributions?.length).toBe(2);
    expect(res.result?.resources?.[0]).toContain("grundschulen.csv");
    // no agentSearch / package_show round-trip
    expect(fetchMock.mock.calls.some((c: unknown[]) => String(c[0]).includes("agentSearch"))).toBe(false);
  });

  it("a foreign dataset id is refused while locked (discovery stays on the lock)", async () => {
    const { agent } = await freshAgent();
    agent.lockDataset(LOCK_SEL);
    stubRouter([], { status: "ok", results: [] });
    const { executeTool } = await import("@/services/agentTools");
    const res: any = await executeTool("get_dataset", { id: "some-other-dataset" }, { actor: "agent", writeAllowed: false });
    expect(res.ok).toBe(false);
    expect(String(res.error)).toContain("discoveryLockedForeign");
  });

  it("unlock (discard chip) and reset() both restore free discovery", async () => {
    const { agent } = await freshAgent();
    agent.lockDataset(LOCK_SEL);
    agent.unlockDataset();
    expect(agent.datasetLock).toBe(null);
    const searchBody = { status: "ok", results: [{ id: "fresh", title: "Fresh" }] };
    stubRouter([], searchBody);
    const { executeTool } = await import("@/services/agentTools");
    const res: any = await executeTool("search_datasets", { query: "x" }, { actor: "agent", writeAllowed: false });
    expect(res.ok).toBe(true);
    // the DB-scope tool answers a bare row array
    expect(res.result?.[0]?.id).toBe("fresh");
    // reset() clears a lock set afterwards
    agent.lockDataset(LOCK_SEL);
    expect(agent.datasetLock).not.toBe(null);
    agent.reset();
    expect(agent.datasetLock).toBe(null);
  });
});

describe("selection envelope + coverage binding", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.unstubAllGlobals();
  });

  it("a selection envelope rides the message WITHOUT the write gate", async () => {
    const { agent, prompts } = await freshAgent();
    const envelope = JSON.stringify({
      reply: "Pick this one",
      selection: LOCK_SEL,
    });
    const seq = [
      plainRun({ content: envelope, tool_calls: null }),
      plainRun({ content: "next", tool_calls: null }),
    ];
    stubRouter(seq);
    await agent.send("show options", "en");
    const sel = [...agent.messages].reverse().find((m: any) => m.selection)?.selection;
    expect(sel?.id).toBe("allgemeinbildende-schulen");
    expect(sel?.resources?.length).toBe(2);
    // discovery-only: the write gate did NOT flip
    expect(agent.pendingPlan).toBe(false);
    expect(agent.planApproved).toBe(false);
    // and the lock chip action stores it
    expect(agent.lockDataset(sel)).toBe(true);
    expect(agent.datasetLock?.urls?.[0]).toContain("grundschulen.csv");
    void prompts;
  });

  it("an alle-intent gapped plan gets the hidden teaching sourced from the LOCK", async () => {
    const { agent, prompts } = await freshAgent();
    agent.lockDataset(LOCK_SEL);
    const plan = JSON.stringify({
      reply: "one loader only",
      plan: [
        { n: 1, tool: "addNode", arguments: { type: "loadcsv", name: "L1" } },
        {
          n: 2, tool: "configureNode",
          arguments: { id: "L1", currents: { url: "https://transparenz.karlsruhe.de/x/grundschulen.csv" } },
        },
      ],
    });
    const seq = [
      plainRun({ content: plan, tool_calls: null }),
      plainRun({ content: "replan text", tool_calls: null }),
    ];
    stubRouter(seq);
    await agent.send("mach alle Schularten von Allgemeinbildende Schulen", "en");
    const hidden = (agent.messages as any[]).filter((m) => m.hidden && m.role === "assistant");
    const teaching = hidden.find((m) => String(m.content).includes("gymnasien.csv"));
    expect(teaching, "the missing locked resource line rides the re-plan teaching").toBeTruthy();
    expect(String(teaching?.content)).toContain(String(prompts.texts.planIncomplete ?? "").slice(0, 12));
  });

  it("a subset plan is NOT gapped by the lock (no intent)", async () => {
    const { agent } = await freshAgent();
    agent.lockDataset(LOCK_SEL);
    const plan = JSON.stringify({
      reply: "just grundschulen",
      plan: [
        { n: 1, tool: "addNode", arguments: { type: "loadcsv", name: "L1" } },
        {
          n: 2, tool: "configureNode",
          arguments: { id: "L1", currents: { url: "https://transparenz.karlsruhe.de/x/grundschulen.csv" } },
        },
      ],
    });
    const seq = [plainRun({ content: plan, tool_calls: null })];
    stubRouter(seq);
    await agent.send("nur die Grundschulen", "en");
    const teaching = (agent.messages as any[]).filter(
      (m) => m.hidden && m.role === "assistant" && String(m.content).includes("gymnasien.csv")
    );
    expect(teaching.length).toBe(0);
    // presentation turn: the plan card stays pending for the chip
    expect(agent.pendingPlan).toBe(true);
  });

  it("staging enforcement: a plan in the discovery run hides + the model re-asks with the selection envelope", async () => {
    const { agent, prompts } = await freshAgent();
    // discovery detail served IN THIS RUN (arms the selection requirement)
    const detailCall = plainRun({ content: "", tool_calls: [
      tc("d1", "get_dataset", '{"id":"allgemeinbildende-schulen"}'),
    ] });
    const plan = JSON.stringify({
      reply: "loading both",
      plan: [
        { n: 1, tool: "addNode", arguments: { type: "loadcsv", name: "L1" } },
      ],
    });
    const selection = JSON.stringify({
      reply: "Please pick the dataset",
      selection: LOCK_SEL,
    });
    const seq = [detailCall, plainRun({ content: plan, tool_calls: null }), plainRun({ content: selection, tool_calls: null })];
    stubRouter(seq);
    await agent.send("mach den Vergleich aller Dateien", "en");
    // the premature plan card was hidden, nothing gates on it
    const planMsg = [...agent.messages].reverse().find((m: any) => m.plan);
    expect(planMsg?.hidden).toBe(true);
    expect(agent.pendingPlan).toBe(false);
    // the harness re-asked with the selection teaching exactly once
    const asks = (agent.messages as any[]).filter(
      (m) => m.hidden && m.role === "user" && String(m.content) === String(prompts.texts.selectionRequired)
    );
    expect(asks.length).toBe(1);
    // and the FINAL turn rides the selection envelope for the lock chip
    const sel = [...agent.messages].reverse().find((m: any) => m.selection)?.selection;
    expect(sel?.id).toBe("allgemeinbildende-schulen");
  });
});
