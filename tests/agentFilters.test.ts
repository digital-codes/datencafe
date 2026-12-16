// tests for the pane-side search-filter integration (add-faceted-dataset-
// search): dataset-card GROUPING (one card per dataset, variant list) and
// the bounded active-filter anchor line fed into the wire.

import { describe, it, expect, beforeEach } from "vitest";
import { createPinia, setActivePinia } from "pinia";

setActivePinia(createPinia());
const { groupDatasetCards, useAgent } = await import("@/services/agent");
const { searchFilters } = await import("@/services/searchFilters");
const { agentPrompts } = await import("@/services/agentPrompts");

describe("dataset card grouping", () => {
  it("merges cards sharing datasetId into one card with variants", () => {
    const cards = [
      { title: "Points of Interest - Schulen", datasetId: "poi-schulen", format: "geojson", portal: "ka-tp" },
      { title: "Points of Interest - Schulen", datasetId: "poi-schulen", format: "csv", portal: "ka-tp" },
      { title: "Points of Interest - Schulen", datasetId: "poi-schulen", format: "xlsx", portal: "ka-tp" },
      { title: "Spielplätze", datasetId: "spielplatze", format: "geojson", portal: "ka-tp", recommended: true },
    ];
    const g = groupDatasetCards(cards as any);
    expect(g.length).toBe(2);
    expect(g[0].variants).toEqual(["geojson", "csv", "xlsx"]);
    expect(g[0].variantCount).toBe(3);
    expect(g[1].recommended).toBe(true); // batch order/ranking survives
  });

  it("keeps unrelated datasets apart even with equal titles upstream", () => {
    const cards = [
      { title: "Einbahnstrassen", datasetId: "einbahn-b", datasetId2: undefined, format: "csv" } as any,
      { title: "Einbahnstrassen", datasetId: "einbahn-a", format: "csv" } as any,
    ];
    const g = groupDatasetCards(cards);
    expect(g.length).toBe(2);
  });

  it("passes cards without datasetId through untouched (small models)", () => {
    const cards = [
      { title: "A", format: "csv" },
      { title: "A", format: "csv" },
    ];
    const g = groupDatasetCards(cards as any);
    expect(g.length).toBe(2);
  });

  it("does not merge related batches with different modes", () => {
    const cards = [
      { title: "X", datasetId: "dx", related: "equivalents" },
      { title: "X", datasetId: "dx", related: "similar" },
    ];
    const g = groupDatasetCards(cards as any);
    expect(g.length).toBe(2);
  });
});

describe("active filter anchor line", () => {
  beforeEach(() => searchFilters().clear());

  it("is empty without chips", () => {
    const agent = useAgent();
    expect(agent.filterAnchor(agentPrompts("en"))).toBe("");
  });

  it("states chip scope in one bounded line", () => {
    const f = searchFilters();
    f.setPortal("ka-tp");
    f.toggleLocation("karlsruhe");
    const agent = useAgent();
    const line = agent.filterAnchor(agentPrompts("de"));
    expect(line).toContain("portal=ka-tp");
    expect(line).toContain("locations=karlsruhe");
    expect(line.length).toBeLessThan(300);
  });
});
