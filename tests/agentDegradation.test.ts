// degradation checks (phase 08, task 5.2): honest proxy state visibility —
// loginNeeded on a reachable relay while logged out, noServer when the
// relay is unreachable, probe() flip on drawer/app load.

import { describe, it, expect, beforeEach, vi } from "vitest";
import { createPinia, setActivePinia } from "pinia";

setActivePinia(createPinia());

const { useAgent } = await import("@/services/agent");
const { agentPrompts } = await import("@/services/agentPrompts");
const { useDesignOps } = await import("@/services/designOps");

function registerSinkPlaceholder() {
  useDesignOps().register({
    addNode: async () => null,
    configureNode: async () => false,
    connectNode: async () => null,
    removeNode: async () => false,
    removeEdge: async () => false,
    getState: () => ({ nodes: [], edges: [], journal: [] }),
    getPreview: () => [],
    getCatalog: () => ({ classnames: [] }),
    getPorts: () => [],
  } as any);
}

describe("agent degradation and reachability", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it("askes for login on a reachable proxy while logged out (input stays usable)", async () => {
    registerSinkPlaceholder();
    const agent = useAgent();
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    await agent.send("hello", "en");
    const last = agent.messages.at(-1);
    expect(last?.content).toBe(agentPrompts("en").texts.loginNeeded);
    expect(agent.running).toBe(false);
    // no network chatter, reachability state untouched by the login gate
    expect(fetchMock).not.toHaveBeenCalled();
    expect(agent.proxyState).toBe("unknown");
  });

  it("surfaces noServer when logged in but the relay is unreachable", async () => {
    registerSinkPlaceholder();
    const agent = useAgent();
    const userStore = (await import("@/services/UserStore")).UserStore();
    userStore.$patch({ token: "test-token" } as any);
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new TypeError("fetch failed");
      })
    );
    await agent.send("hello", "en");
    expect(agent.proxyState).toBe("down");
    const msgs = agent.messages.map((m) => m.content);
    expect(msgs).toContain(agentPrompts("en").texts.noServer);
    expect(agent.running).toBe(false);
  });

  it("probe() flips unreachable -> down on app load / login", async () => {
    const agent = useAgent();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ ok: true }))
    );
    await agent.probe();
    expect(agent.proxyState).toBe("up");
    // a fresh unreachable instance
    setActivePinia(createPinia());
    const agent2 = useAgent();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new TypeError("fetch failed");
      })
    );
    await agent2.probe();
    expect(agent2.proxyState).toBe("down");
  });
});
