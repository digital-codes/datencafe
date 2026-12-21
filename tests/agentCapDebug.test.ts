// tests for the cap-debug alerting (owner request 2026-12-21): every
// capped/truncated surface reports its exact code site + clip settings in
// the pane while the deployment config.ini [DEBUG] debug flag is echoed
// by the relay; default is silent.

import { describe, it, expect, beforeEach, vi } from "vitest";
import { createPinia, setActivePinia } from "pinia";

setActivePinia(createPinia());

describe("capDebug util", () => {
  it("is silent by default (no sink call, no console.warn)", async () => {
    const { capLog, capDebugEnabled } = await import("@/services/capDebug");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const sink = vi.fn();
    (await import("@/services/capDebug")).setCapSink(sink);
    expect(capDebugEnabled()).toBe(false);
    capLog("site.x", { cap: 5 });
    expect(sink).not.toHaveBeenCalled();
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  it("enabled mode reports site + clip settings to the sink and console", async () => {
    const mod = await import("@/services/capDebug");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const sink = vi.fn();
    mod.setCapSink(sink);
    mod.setCapDebug(true);
    expect(mod.capDebugEnabled()).toBe(true);
    mod.capLog("src/services/agent.ts buildWire", { maxChars: 60000, msgsBefore: 9, msgsAfter: 4 });
    expect(sink).toHaveBeenCalledWith(
      "src/services/agent.ts buildWire",
      "maxChars=60000 msgsBefore=9 msgsAfter=4"
    );
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][0]).toContain("[cap] src/services/agent.ts buildWire");
    warn.mockRestore();
    mod.setCapDebug(false);
    mod.setCapSink(null);
  });
});

describe("agent store cap-debug wiring", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.unstubAllGlobals();
  });

  it("latches the relay debug flag from a successful response", async () => {
    const { UserStore } = await import("@/services/UserStore");
    const us: any = UserStore();
    vi.spyOn(us, "jwtVerify").mockResolvedValue(true);
    us.$patch({ token: "t", key: "k" } as any);
    const mod = await import("@/services/capDebug");
    mod.setCapDebug(false);
    const { useAgent } = await import("@/services/agent");
    const agent = useAgent();
    vi.stubGlobal("fetch", vi.fn(async () => ({
      ok: true, status: 200,
      json: async () => ({ status: "ok", model: "m", provider: "p", debug: true,
        message: { role: "assistant", content: "answer", tool_calls: null } }),
    })));
    await agent.greet("en");
    // greet does not hit the relay; send does and latches debug=true
    await agent.send("hello", "en");
    expect(mod.capDebugEnabled()).toBe(true);
  });

  it("a capped surface pushes a visible [cap] note when debug is on", async () => {
    const { UserStore } = await import("@/services/UserStore");
    const us: any = UserStore();
    vi.spyOn(us, "jwtVerify").mockResolvedValue(true);
    us.$patch({ token: "t", key: "k" } as any);
    const mod = await import("@/services/capDebug");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    mod.setCapDebug(true);
    const { useAgent } = await import("@/services/agent");
    const agent = useAgent();
    // the run registers the visible sink per send
    const fetchMock = vi.fn(async () => ({
      ok: true, status: 200,
      json: async () => ({ status: "ok", model: "m", provider: "p", debug: true,
        message: { role: "assistant", content: "text-only", tool_calls: null } }),
    }));
    vi.stubGlobal("fetch", fetchMock);
    await agent.send("run", "en");
    // now shrink the budget: the next wire build must trim and alert
    const prompts = (await import("@/services/agentPrompts")).agentPrompts("en");
    agent.push({ role: "assistant", content: "x".repeat(8000) } as any);
    const small = { ...prompts, config: { ...prompts.config, maxChars: 1200 } };
    const wire = (agent as any).buildWire(small);
    expect(wire.length).toBeLessThan((agent.messages as any[]).length + 1);
    const capNotes = (agent.messages as any[]).filter((m) => String(m.content).startsWith("[cap] "));
    expect(capNotes.length).toBeGreaterThanOrEqual(1);
    expect(String(capNotes[0].content)).toContain("maxChars=1200");
    expect(String(capNotes[0].content)).toContain("src/services/agent.ts buildWire");
    warn.mockRestore();
    mod.setCapDebug(false);
  });
});
