// tests for the compact numeric-page dataset envelope
// (improve-agent-mistral-loop-english-prompts): get_dataset answers with a
// compact one-line-per-resource shape, `from`/`count` pagination over ANY
// resource count, provenance registration for every served page, and the
// numeric page cap — text is never truncated mid-element.

import { describe, it, expect, beforeEach, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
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
  return {
    ok: true,
    status: 200,
    headers: new Headers({ "content-type": "application/json" }),
    arrayBuffer: async () => new TextEncoder().encode(payload).buffer as ArrayBuffer,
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

describe("get_dataset compact envelope + numeric pagination", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it("answers with the compact header + one line per resource (12 resources)", async () => {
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
    // generic contract fields (no verbatim bound taught anywhere)
    expect(r.result.total).toBe(12);
    expect(r.result.from).toBe(0);
    expect(r.result.count).toBe(12);
    // header + compact lines carry EVERY url complete
    expect(r.result.resources.length).toBe(12);
    for (const line of r.result.resources) expect(line.endsWith(".csv")).toBe(true);
    expect(r.result.resources[0]).toContain(" | CSV | https://");
    // machine slice for the coverage harness stays aligned
    expect(r.result.distributions.map((d: any) => d.url)).toEqual(resources.map((r) => r.url));
    // no verbose narration fields in the envelope
    expect(r.result.notes).toBeUndefined();
    expect(r.result.description).toBeUndefined();
  });

  it("a 30-resource dataset pages numerically: page 1 full lines, follow-up page order", async () => {
    const resources = Array.from({ length: 30 }, (_, i) => res(`r${i}`));
    const executeTool = await getDatasetWith(resources);
    const p1: any = await executeTool(
      "get_dataset",
      { id: "huge" },
      { actor: "agent", writeAllowed: false }
    );
    expect(p1.ok).toBe(true);
    expect(p1.result.total).toBe(30);
    expect(p1.result.count).toBe(25); // default numeric page
    expect(p1.result.resources.length).toBe(25);
    expect(p1.result.resources[24].endsWith("alter-24.csv") || p1.result.resources[24].includes("r24")).toBe(true);
    // follow-up page: offset 25 lists the remaining 5 in dataset order
    const p2: any = await executeTool(
      "get_dataset",
      { id: "huge", from: 25 },
      { actor: "agent", writeAllowed: false }
    );
    expect(p2.result.from).toBe(25);
    expect(p2.result.count).toBe(5);
    expect(p2.result.resources[0]).toContain("r25");
    expect(p2.result.resources[4]).toContain("r29");
    // every served page line is complete (no mid-text cut)
    for (const line of [...p1.result.resources, ...p2.result.resources]) {
      expect(line.startsWith("http") || line.includes("https://")).toBe(true);
    }
    // provenance: later-page urls are registered the same way first-page
    // urls are
    const { isKnownUrl } = await import("@/services/urlProvenance");
    expect(isKnownUrl("https://transparenz.karlsruhe.de/data/altersstruktur-der-bevolkerung-r29.csv")).toBe(true);
    expect(isKnownUrl("https://transparenz.karlsruhe.de/data/altersstruktur-der-bevolkerung-r0.csv")).toBe(true);
  });

  it("the numeric page request cap fails safe and the tool description stays generic", async () => {
    const resources = Array.from({ length: 320 }, (_, i) => res(`r${i}`));
    const executeTool = await getDatasetWith(resources);
    const r: any = await executeTool(
      "get_dataset",
      { id: "mega", from: 0, count: 100000 },
      { actor: "agent", writeAllowed: false }
    );
    expect(r.result.count).toBeLessThanOrEqual(200); // numeric hard cap
    // count type, never a char-length cutter
    expect(typeof r.result.count).toBe("number");
    expect(r.result.resources.every((l: string) => l.includes("https://"))).toBe(true);
    // no verbatim "25" in tool manifest, prompts or harness templates
    const { manifests } = await import("@/services/agentTools");
    const desc = manifests().find((m) => m.name === "get_dataset")!.description;
    expect(desc).not.toContain("25");
    const prompts = (await import("@/services/agentPrompts")).agentPrompts("en");
    for (const t of [prompts.texts.planIncomplete, prompts.texts.coverageReplan, prompts.texts.harnessEnumerated, prompts.texts.coverageContract]) {
      expect(/\b25\b/.test(t)).toBe(false);
    }
  });

  it("nodeTypes still ships de texts for users while the model catalog is english", () => {
    const nodeTypes = JSON.parse(
      readFileSync(resolve(__dirname, "../src/assets/nodes/nodeTypes.json"), "utf-8")
    ) as Record<string, any>;
    const entry = nodeTypes.loadcsv;
    expect(entry.de.label).toBeTruthy(); // user-facing de stays
    expect(entry.en.label).toBeTruthy();
    expect(typeof entry.function).toBe("string"); // model-facing english
  });
});

describe("catalog text fidelity (loadcsv label option)", () => {
  it("the model-facing loadcsv line carries the label option id within its bounds", () => {
    const nodeTypes = JSON.parse(
      readFileSync(resolve(__dirname, "../src/assets/nodes/nodeTypes.json"), "utf-8")
    ) as Record<string, any>;
    const entry = nodeTypes.loadcsv;
    const collapsed = (s: string, bound: number) => {
      const flat = s.split(/\s+/).join(" ");
      return flat.slice(0, bound) + (flat.length > bound ? "…" : "");
    };
    expect(entry.function.startsWith("loadcsv(url, license?, attribution?, label?, labelvalue?)")).toBe(true);
    expect(entry.function.length).toBeLessThanOrEqual(420);
    const info = collapsed(entry.en.info, 300);
    expect(info).toContain("attribution, label (+ labelvalue optional; empty = the file stem)");
    expect(info).toContain("Keep ONE short label on every loader");
    expect(info).toContain("addrows");
    const deInfo = collapsed(entry.de.info, 300);
    expect(deInfo).toContain("attribution, label");
  });

  it("the wire budget leaves room for history (maxChars covers system + context)", async () => {
    setActivePinia(createPinia());
    const prompts = (await import("@/services/agentPrompts")).agentPrompts("en");
    // system alone measured ~19k in the live session (3k prompt + 18k
    // catalog anchor): the client budget must keep meaningful history
    expect(prompts.config.maxChars).toBeGreaterThanOrEqual(60000);
  });
});
