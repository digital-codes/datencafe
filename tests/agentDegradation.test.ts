// degradation check (phase 08, task 5.2): with the proxy unreachable the
// chat surfaces the prompts-JSON noServer message and the workbench state
// (journal, pipeline) stays untouched — the assistant never blocks the app.

import { describe, it, expect, beforeEach, vi } from "vitest";
import { createPinia, setActivePinia } from "pinia";

setActivePinia(createPinia());

const { useAgent } = await import("@/services/agent");
const { agentPrompts } = await import("@/services/agentPrompts");
const { useDesignOps } = await import("@/services/designOps");

describe("agent degradation (no proxy)", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it("surfaces the noServer message when the proxy is unreachable", async () => {
    // no WorkFlow sink + fetch fails: the agent must degrade gracefully
    useDesignOps().register({
      addNode: async () => null,
      configureNode: async () => false,
      connectNode: async () => null,
      removeNode: async () => false,
      getState: () => ({ nodes: [], edges: [], journal: [] }),
      getPreview: () => [],
      getCatalog: () => ({ classnames: [] }),
      getPorts: () => [],
    } as any); // placeholder sink (never called in this test)
    const agent = useAgent();
    // global fetch: unreachable (jsdom default has no server on the origin)
    vi.stubGlobal("fetch", vi.fn(async () => {
      throw new TypeError("fetch failed");
    }));
    agent.push({ role: "assistant", content: "ignored" }); // make empty false
    await agent.send("hello", "en");
    expect(agent.proxyState).toBe("down");
    const msgs = agent.messages.map((m) => m.content);
    expect(msgs).toContain(agentPrompts("en").texts.noServer);
    // the workbench continues: sending again is possible, no stuck flag
    expect(agent.running).toBe(false);
  });

  it("reports the not-logged-in case as degradation too", async () => {
    const agent = useAgent();
    await agent.send("hi", "en"); // no UserStore token in this fresh store
    expect(agent.proxyState).toBe("down");
    expect(agent.lastError).toContain("not logged in");
  });
});
