// tests for the mistral-hardened run loop (improve-agent-mistral-loop-
// english-prompts): parallel READ salvo per turn, write turn cap with the
// actionable skip note, unknown-tool recovery naming the registry, the
// text-only fallback note, and the deterministic answer-language suffix on
// the wire.

import { describe, it, expect, beforeEach, vi } from "vitest";
import { createPinia, setActivePinia } from "pinia";

setActivePinia(createPinia());

const plainRun = (message: any) => ({
  ok: true, status: 200,
  json: async () => ({
    status: "ok", model: "m", provider: "p",
    message: { role: "assistant", ...message },
  }),
});
const tc = (id: string, name: string, args: string) =>
  ({ id, type: "function", function: { name, arguments: args } });

async function freshAgent() {
  const { useDesignOps } = await import("@/services/designOps");
  useDesignOps().register({
    addNode: async (type: string) => {
      const id = "N" + Math.random().toString(36).slice(2, 6);
      return id;
    },
    configureNode: async () => true,
    connectNode: async () => "e1",
    removeNode: async () => true,
    removeEdge: async () => true,
    getState: () => ({ nodes: [], edges: [], journal: [] }),
    getPreview: () => [],
    getCatalog: () => ({ classnames: [{ id: "loadcsv", group: "source", display: false, label: "CSV load", info: "loads csv.", inputs: [] }] }),
    getPorts: () => [],
  } as any);
  const { UserStore } = await import("@/services/UserStore");
  const us: any = UserStore();
  vi.spyOn(us, "jwtVerify").mockResolvedValue(true);
  us.$patch({ token: "t", key: "k" } as any);
  const { useAgent } = await import("@/services/agent");
  const agent = useAgent();
  const { agentPrompts } = await import("@/services/agentPrompts");
  return { agent, prompts: agentPrompts("en") };
}

describe("mistral-hardened loop behaviour", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.unstubAllGlobals();
  });

  it("read salvo: three read calls execute in ONE turn (per-turn read cap)", async () => {
    const { agent } = await freshAgent();
    const seq = [
      plainRun({
        content: "", tool_calls: [
          tc("r1", "getState", "{}"),
          tc("r2", "getPreview", "{}"),
          tc("r3", "getCatalog", "{}"),
        ],
      }),
      plainRun({ content: "done", tool_calls: null }),
    ];
    let i = 0;
    vi.stubGlobal("fetch", vi.fn(async () => seq[Math.min(i++, seq.length - 1)]));
    await agent.send("inspect", "en");
    const toolContents = (agent.messages as any[])
      .filter((m) => m.role === "tool")
      .map((m) => m.toolName);
    expect(toolContents).toEqual(["getState", "getPreview", "getCatalog"]);
  });

  it("read over-cap gets the skip note with the tool name (fourth read of the turn)", async () => {
    const { agent, prompts } = await freshAgent();
    const seq = [
      plainRun({
        content: "", tool_calls: [
          tc("w1", "getState", "{}"),
          tc("w2", "getState", "{}"),
          tc("w3", "getPreview", "{}"),
          tc("w4", "getCatalog", "{}"),
        ],
      }),
      plainRun({ content: "done", tool_calls: null }),
    ];
    let i = 0;
    vi.stubGlobal("fetch", vi.fn(async () => seq[Math.min(i++, seq.length - 1)]));
    await agent.send("inspect", "en");
    const toolContents = (agent.messages as any[])
      .filter((m) => m.role === "tool")
      .map((m) => String(m.content));
    // 3 reads execute, the 4th refusal rides the template
    const expectNote = String(prompts.texts.skipNote).replace("{name}", "getCatalog");
    expect(toolContents.some((c) => c === expectNote)).toBe(true);
  });

  it("writes run one per turn: second write in the same salvo is skipped", async () => {
    const { agent } = await freshAgent();
    const seq = [
      plainRun({
        content: "", tool_calls: [
          tc("a1", "addNode", '{"type":"loadcsv"}'),
          tc("a2", "addNode", '{"type":"barplot"}'),
        ],
      }),
      plainRun({ content: "done", tool_calls: null }),
    ];
    let i = 0;
    vi.stubGlobal("fetch", vi.fn(async () => seq[Math.min(i++, seq.length - 1)]));
    await agent.send("build", "en");
    const toolContents = (agent.messages as any[])
      .filter((m) => m.role === "tool")
      .map((m) => String(m.content));
    expect(toolContents.some((c) => c.startsWith("{") && !c.startsWith("Refused"))).toBe(true);
    expect(toolContents.some((c) => c.startsWith("Refused 'addNode'"))).toBe(true);
  });

  it("unknown tool call answers with the registered tool names (self-correctable)", async () => {
    const { agent } = await freshAgent();
    vi.stubGlobal("fetch", vi.fn(async () => plainRun({
      content: "", tool_calls: [tc("u1", "get_state", "{}")],
    })));
    await agent.send("show state", "en");
    const toolContents = (agent.messages as any[])
      .filter((m) => m.role === "tool")
      .map((m) => String(m.content));
    const note = toolContents.find((c) => c.includes("get_state"));
    expect(note).toContain("Unknown tool 'get_state'");
    expect(note).toContain("Registered tools:");
    expect(note).toContain("getState");
    expect(note).toContain("search_datasets");
    // the run did NOT stop on this single mistake
    expect(String((agent as any).lastError ?? "")).toBe("");
  });

  it("tools-flip retry carries the text-only note on the flip wire", async () => {
    const { agent, prompts } = await freshAgent();
    // first fetch: transport-level refusal (tools rejected upstream) ->
    // the retry wire rides WITHOUT tools and WITH the text-only note
    const seq = [
      { ok: false, status: 400, json: async () => ({ status: "error", error: "upstream tools refused" }) },
      plainRun({ content: "plain text answer", tool_calls: null }),
    ];
    let i = 0;
    const fetchMock = vi.fn(async () => seq[Math.min(i++, seq.length - 1)]);
    vi.stubGlobal("fetch", fetchMock);
    await agent.send("plain please", "en");
    expect((agent.messages as any[]).some((m) => String(m.content).includes("plain text answer"))).toBe(true);
    // the flip request (second wire) rides WITHOUT tools and WITH the note
    expect(fetchMock.mock.calls.length).toBeGreaterThanOrEqual(2);
    const flipInit = (fetchMock.mock.calls[1] as any[])[1] as { body: string };
    const flipBody = JSON.parse(flipInit.body);
    expect(flipBody.tools).toBeUndefined();
    const flipSys = String(flipBody.messages[0].content);
    expect(flipSys).toContain("Tool calling is unavailable in this turn");
  });

  it("answer language is deterministic from the app setting (wire suffix)", async () => {
    const { useAgent } = await import("@/services/agent");
    const { agentPrompts } = await import("@/services/agentPrompts");
    const agent: any = useAgent();
    const de = agentPrompts("de");
    const en = agentPrompts("en");
    const wire = agent.buildWire(de);
    expect(String(wire[0].content)).toContain("Write your final answers in German.");
    const wireEn = agent.buildWire(en);
    expect(String(wireEn[0].content)).toContain("Write your final answers in English.");
  });
});
