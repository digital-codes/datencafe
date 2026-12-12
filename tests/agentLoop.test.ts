// run-loop anti-churn guards (live test: identical getCatalog repeats
// burned the whole step budget; small models also emit tool-call salvos)
import { describe, it, expect } from "vitest";
import { createPinia, setActivePinia } from "pinia";

setActivePinia(createPinia());
const { repeatGuard } = await import("@/services/agent");

describe("read-repeat guard", () => {
  it("allows the same deterministic read up to SAME_CALL_CAP, then refuses", () => {
    const st = { lastSig: "", count: 0 };
    const sig = JSON.stringify(["getCatalog", {}]);
    expect(repeatGuard(st, sig, false).skip).toBe(false);
    expect(repeatGuard(st, sig, false).skip).toBe(false);
    expect(repeatGuard(st, sig, false).skip).toBe(false);
    const fourth = repeatGuard(st, sig, false);
    expect(fourth.skip).toBe(true);
    expect(fourth.error).toContain("previous result stands");
  });

  it("a different call or a write resets counting", () => {
    const st = { lastSig: "", count: 0 };
    const sig = JSON.stringify(["getCatalog", {}]);
    repeatGuard(st, sig, false);
    repeatGuard(st, sig, false);
    expect(repeatGuard(st, JSON.stringify(["getState", {}]), false).skip).toBe(false);
    expect(st.count).toBe(1);
    // a write always runs and clears the guard (design changed)
    expect(repeatGuard(st, JSON.stringify(["addNode", { type: "loadcsv" }]), true).skip).toBe(false);
    expect(st.count).toBe(0);
    expect(repeatGuard(st, sig, false).skip).toBe(false);
  });
});

describe("catalog pre-warm (wire)", () => {
  it("rides the system content so the first query plans without inventory", async () => {
    const { useDesignOps } = await import("@/services/designOps");
    useDesignOps().register({
      addNode: async () => null,
      configureNode: async () => false,
      connectNode: async () => null,
      removeNode: async () => false,
      removeEdge: async () => false,
      getState: () => ({ nodes: [], edges: [], journal: [] }),
      getPreview: () => [],
      getCatalog: () => ({
        classnames: [
          { id: "loadcsv", group: "source", display: false, label: "CSV laden", info: "Laedt eine CSV.", inputs: [] },
          { id: "selrows", group: "processing", display: false, label: "Zeilen filtern", info: "Filtert Zeilen.", inputs: ["A", "B"] },
        ],
      }),
      getPorts: () => [],
    } as any);
    const { useAgent } = await import("@/services/agent");
    const agent = useAgent();
    const prompt = (await import("@/services/agentPrompts")).agentPrompts("en");
    const wire = agent.buildWire(prompt);
    expect(wire[0].role).toBe("system");
    const sys = String(wire[0].content);
    expect(sys).toContain("NODE CATALOG");
    expect(sys).toContain("loadcsv [source] CSV laden");
    expect(sys).toContain("(inputs: A/B)");
  });
});
