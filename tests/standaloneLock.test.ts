// tests for decouple-agent-and-search (lock v2 in agentTools): the
// shared selection bridge serves ANY locked dataset's cached envelope,
// refuses foreign ids, and the search_datasets refusal names the
// selection; legacy single-lock bridges (no entries) keep serving the
// primary envelope. Direct bridge + buildTools drives, no agent run.
import { describe, it, expect, beforeEach, vi } from "vitest";
import { createPinia, setActivePinia } from "pinia";

const env1 = {
  portal: "ka-tp",
  id: "schulen",
  title: "Schulen",
  total: 2,
  from: 0,
  count: 2,
  resources: ["Schulen A | CSV | https://x/a.csv", "Schulen B | CSV | https://x/b.csv"],
  distributions: [
    { title: "Schulen A", format: "CSV", url: "https://x/a.csv" },
    { title: "Schulen B", format: "CSV", url: "https://x/b.csv" },
  ],
};
const env2 = {
  portal: "bw",
  id: "parken",
  title: "Parken",
  total: 1,
  from: 0,
  count: 1,
  resources: ["Parkplätze | CSV | https://y/p.csv"],
  distributions: [{ title: "Parkplätze", format: "CSV", url: "https://y/p.csv" }],
};

const bridge = {
  id: "schulen",
  portal: "ka-tp",
  title: "2 datasets: Schulen | Parken",
  urls: ["https://x/a.csv", "https://x/b.csv", "https://y/p.csv"],
  envelope: env1,
  entries: [
    { id: "schulen", portal: "ka-tp", title: "Schulen", urls: env1.distributions.map((d) => d.url), dist: env1.distributions, envelope: env1 },
    { id: "parken", portal: "bw", title: "Parken", urls: env2.distributions.map((d) => d.url), dist: env2.distributions, envelope: env2 },
  ],
};

beforeEach(() => {
  setActivePinia(createPinia());
  vi.resetModules();
});

async function getDatasetTool() {
  const mod = await import("@/services/agentTools");
  mod.setDiscoveryLock(bridge as never);
  return mod.buildTools().find((t) => t.name === "get_dataset")!;
}
async function searchTool() {
  const mod = await import("@/services/agentTools");
  mod.setDiscoveryLock(bridge as never);
  return mod.buildTools().find((t) => t.name === "search_datasets")!;
}

describe("shared selection lock in the tool layer", () => {
  it("serves the SECOND locked dataset from its cached envelope", async () => {
    const tool = await getDatasetTool();
    const r: any = await tool.execute({ id: "parken" }, { actor: "agent", writeAllowed: true } as never);
    expect(r.fromCache).toBe(true);
    expect(r.id).toBe("parken");
    expect(r.resources[0]).toContain("https://y/p.csv");
  });

  it("serves the primary locked dataset like the legacy single lock", async () => {
    const tool = await getDatasetTool();
    const r: any = await tool.execute({ id: "schulen" }, { actor: "agent", writeAllowed: true } as never);
    expect(r.fromCache).toBe(true);
    expect(r.id).toBe("schulen");
  });

  it("refuses a foreign id honestly while locked", async () => {
    const tool = await getDatasetTool();
    await expect(tool.execute({ id: "irgendwas-anderes" }, { actor: "agent", writeAllowed: true } as never)).rejects.toThrow("discoveryLockedForeign:");
  });

  it("the search_datasets refusal names the selection", async () => {
    const tool = await searchTool();
    await expect(tool.execute({ query: "x" }, { actor: "agent", writeAllowed: true } as never)).rejects.toThrow("discoveryLocked:2 datasets: Schulen | Parken");
  });

  it("a legacy bridge without entries still serves the primary envelope", async () => {
    const mod = await import("@/services/agentTools");
    mod.setDiscoveryLock({ id: "schulen", portal: "ka-tp", title: "Schulen", urls: ["https://x/a.csv"], envelope: env1 } as never);
    const tool = mod.buildTools().find((t) => t.name === "get_dataset")!;
    const r: any = await tool.execute({ id: "schulen" }, { actor: "agent", writeAllowed: true } as never);
    expect(r.fromCache).toBe(true);
    expect(r.id).toBe("schulen");
  });
});
