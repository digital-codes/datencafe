// tests for the pane session lifecycle (agent-pane-reset-scope-chips): the
// agent store reset aborts an in-flight run and returns every run/discipline
// state to fresh-pane defaults; the WorkFlow reset hooks ride clearFlow and
// the design import while agent-driven writes never reset.

import { describe, it, expect, beforeEach } from "vitest";
import { createPinia, setActivePinia } from "pinia";
import { readFileSync } from "node:fs";
import { join } from "node:path";

setActivePinia(createPinia());
const { useAgent } = await import("@/services/agent");
const { searchFilters } = await import("@/services/searchFilters");

describe("agent store reset (pane session lifecycle)", () => {
  beforeEach(() => searchFilters().clear());

  it("aborts an in-flight run and empties the conversation", () => {
    const agent = useAgent();
    const controller = new AbortController();
    agent.$patch({
      running: true,
      stopRequested: false,
      planApproved: true,
      pendingPlan: true,
      stepBudgetUsed: 3,
      lastError: "irgendwas",
      greeted: true,
      budgetTruncated: true,
      runController: controller,
      nextId: 42,
    } as any);
    agent.push({ role: "user", content: "baue etwas" } as any);
    agent.push({ role: "assistant", content: "Plan …", plan: [{ n: 1, detail: "x" }] } as any);
    expect(agent.messages.length).toBe(2);

    agent.reset();

    expect(controller.signal.aborted).toBe(true); // in-flight run aborted
    expect((agent as any).runController).toBeNull();
    expect(agent.messages.length).toBe(0);
    expect(agent.running).toBe(false);
    expect(agent.stopRequested).toBe(false);
    expect(agent.planApproved).toBe(false);
    expect(agent.pendingPlan).toBe(false);
    expect(agent.stepBudgetUsed).toBeNull();
    expect(agent.lastError).toBe("");
    expect((agent as any).greeted).toBe(false); // fresh greeting
    expect((agent as any).budgetTruncated).toBe(false);
    expect(agent.empty).toBe(true);
  });

  it("reset + immediate send puts the user message on the wire (no greeting to strip)", async () => {
    const { agentPrompts } = await import("@/services/agentPrompts");
    const agent = useAgent();
    agent.reset();
    agent.push({ role: "user", content: "hallo" } as any);
    const wire = agent.buildWire(agentPrompts("de"));
    expect(wire.some((m) => m.role === "user" && m.content === "hallo")).toBe(true);
  });

  it("the wire still strips the leading greeting, never the user turn", async () => {
    const { agentPrompts } = await import("@/services/agentPrompts");
    const agent = useAgent();
    const prompt = agentPrompts("de");
    agent.reset();
    agent.greet("de");
    agent.push({ role: "user", content: "hallo" } as any);
    const wire = agent.buildWire(prompt);
    expect(wire.some((m) => m.role === "assistant" && m.content === prompt.texts.greeting)).toBe(false);
    expect(wire.some((m) => m.role === "user" && m.content === "hallo")).toBe(true);
  });

  it("the pane-side filter half defaults via the store's clear()", () => {
    const f = searchFilters();
    f.setScope("genesis");
    f.setStructured(true);
    f.clear(); // the resetAgentPane hook pairs agent.reset() with this
    expect((f.state as any).scope).toBe("db");
    expect((f.state as any).structured).toBe(false);
  });
});

describe("WorkFlow reset hooks (source-level contract pins)", () => {
  const sfc = readFileSync(
    join(__dirname, "..", "src", "components", "WorkFlow.vue"),
    "utf8"
  );

  it("clearFlow resets the agent pane", () => {
    const body = sfc.slice(sfc.indexOf("async function clearFlow"));
    expect(body).toContain("resetAgentPane()");
  });

  it("initFlow (design import) resets the agent pane", () => {
    const body = sfc.slice(sfc.indexOf("async function initFlow"));
    expect(body).toContain("resetAgentPane()");
  });

  it("the reset helper aborts via the store and clears the filters", () => {
    const body = sfc.slice(
      sfc.indexOf("function resetAgentPane"),
      sfc.indexOf("async function clearFlow")
    );
    expect(body).toContain("useAgent().reset()");
    expect(body).toContain("searchFilters().clear()");
  });

  it("agent-driven node actions do not reset the pane", () => {
    for (const fn of [
      "async addNode(",
      "async configureNode(",
      "async connectNode(",
      "async removeNode(",
    ]) {
      const start = sfc.indexOf(fn);
      expect(start).toBeGreaterThan(-1);
      const body = sfc.slice(start, start + 1200);
      expect(body).not.toContain("resetAgentPane");
    }
  });
});
