// tests for the dataset resource coverage (fix-dataset-coverage-gaps):
// get_dataset lists EVERY resource of a multi-file dataset (bound 25),
// dataset order, provenance urls seeded.

import { describe, it, expect, beforeEach, vi } from "vitest";
import { createPinia, setActivePinia } from "pinia";

setActivePinia(createPinia());

function ckanShow(resources: any[]) {
  const payload = JSON.stringify({
    success: true,
    result: {
      name: "altersstruktur-der-bevolkerung",
      title: "Altersstruktur der Bevölkerung",
      notes: "Altersverteilung je Stadtteil",
      resources,
    },
  });
  // TestFetch consumes bytes + content-type
  return {
    ok: true,
    status: 200,
    headers: new Headers({ "content-type": "application/json" }),
    arrayBuffer: async () =>
      new TextEncoder().encode(payload).buffer as ArrayBuffer,
  };
}

function res(name: string) {
  return {
    name,
    format: "CSV",
    url: `https://transparenz.karlsruhe.de/data/altersstruktur-der-bevolkerung-${name}.csv`,
  };
}

async function getDatasetWith(resources: any[]) {
  (globalThis as any).fetch = (async () => ckanShow(resources)) as any;
  const { UserStore } = await import("@/services/UserStore");
  const us = UserStore();
  vi.spyOn(us as any, "jwtVerify").mockResolvedValue(true);
  us.$patch({ token: "t", key: "k" } as any);
  (window as any).location = { hostname: "test host" } as any;
  const { initTools, executeTool } = await import("@/services/agentTools");
  initTools();
  return executeTool;
}

describe("get_dataset lists every resource", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it("a 12-resource dataset answers with all 12 distributions", async () => {
    const names = ["unter-3", "3-bis-6", "6-bis-15", "15-bis-18", "18-bis-25",
      "25-bis-45", "45-bis-65", "65-bis-75", "75-bis-85", "85-plus",
      "65-plus-total", "anteil-45-65"];
    const resources = names.map((n) => res(n));
    const executeTool = await getDatasetWith(resources);
    const r: any = await executeTool(
      "get_dataset",
      { id: "altersstruktur-der-bevolkerung" },
      { actor: "agent", writeAllowed: false }
    );
    expect(r.ok).toBe(true);
    expect(r.result.distributions.length).toBe(12);
    expect(r.result.distributions.map((d: any) => d.url)).toEqual(
      resources.map((r) => r.url)
    );
  });

  it("an oversized dataset keeps the 25 bound in dataset order", async () => {
    const resources = Array.from({ length: 28 }, (_, i) => res(`r${i}`));
    const executeTool = await getDatasetWith(resources);
    const r: any = await executeTool(
      "get_dataset",
      { id: "huge" },
      { actor: "agent", writeAllowed: false }
    );
    expect(r.result.distributions.length).toBe(25);
    expect(r.result.distributions[24].url).toContain("r24");
  });
});
