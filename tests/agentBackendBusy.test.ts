// transient backend failures: the MODEL side times out (hosted serverless,
// 90 s caps) — the relay stays up, so the honest answer is a busy-pause
// note, NOT "server down" and NOT a budget burn (live test 2026-12-12)
import { describe, it, expect, beforeEach, vi } from "vitest";
import { createPinia, setActivePinia } from "pinia";

setActivePinia(createPinia());

const { useAgent } = await import("@/services/agent");
const { agentPrompts } = await import("@/services/agentPrompts");
const { UserStore } = await import("@/services/UserStore");

const TRANSIENT =
  "Agent failed (Function process_single_item_agent timed out after 90.0 seconds), API failed (API request returned None after all retries)";

function mockRelayHttpException(status: number, error: string) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({
      ok: false,
      status,
      json: async () => ({ status: "error", error }),
    }))
  );
}

describe("transient backend timeouts (backendBusy)", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    UserStore().$patch({ token: "test-token", key: "test-key" } as any);
  });

  it("pauses with backendBusy while the relay stays marked up", async () => {
    const agent = useAgent();
    mockRelayHttpException(502, TRANSIENT);
    await agent.send("hallo", "de");
    const last = agent.messages.at(-1);
    expect(last?.content).toBe(agentPrompts("de").texts.backendBusy);
    expect(agent.proxyState).toBe("up");
    expect(agent.running).toBe(false);
    // the busy note is NOT the budget-stop message
    expect(last?.content).not.toContain("Schritt-");
  });

  it("non-transient relay errors keep the existing degradation path", async () => {
    const agent = useAgent();
    mockRelayHttpException(500, "Internal relay error");
    await agent.send("hello", "en");
    expect(agent.proxyState).toBe("down");
    const msgs = agent.messages.map((m) => m.content);
    expect(msgs).toContain(agentPrompts("en").texts.noServer);
  });
});
