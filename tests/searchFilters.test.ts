// tests for the facet chip filter store (add-faceted-dataset-search):
// toggles, portal single-select, reset, and the search-payload reader.

import { describe, it, expect, beforeEach } from "vitest";
import { searchFilters, STRUCTURED_FORMATS } from "@/services/searchFilters";

describe("searchFilters store", () => {
  beforeEach(() => searchFilters().clear());

  it("toggles locations independently", () => {
    const f = searchFilters();
    f.toggleLocation("karlsruhe");
    f.toggleLocation("ettlingen");
    expect([...f.state.locations]).toEqual(["karlsruhe", "ettlingen"]);
    f.toggleLocation("karlsruhe");
    expect([...f.state.locations]).toEqual(["ettlingen"]);
  });

  it("toggles groups independently of locations", () => {
    const f = searchFilters();
    f.toggleGroup("educ");
    f.toggleLocation("karlsruhe");
    expect([...f.state.groups]).toEqual(["educ"]);
    expect([...f.state.locations]).toEqual(["karlsruhe"]);
  });

  it("portal is single-select and nullable", () => {
    const f = searchFilters();
    expect(f.state.portal).toBeNull();
    f.setPortal("bw");
    expect(f.state.portal).toBe("bw");
    f.setPortal("ka-tp");
    expect(f.state.portal).toBe("ka-tp");
    f.setPortal(null);
    expect(f.state.portal).toBeNull();
  });

  it("active() omits unset dimensions and copies set ones", () => {
    const f = searchFilters();
    expect(f.active()).toEqual({});
    f.setPortal("bw");
    f.toggleLocation("karlsruhe");
    f.toggleGroup("edu");
    const a = f.active();
    expect(a).toEqual({
      portal: "bw",
      locations: ["karlsruhe"],
      groups: ["edu"],
    });
    // copies, not references: mutating the readout must not touch state
    a.locations!.push("ettlingen");
    expect([...f.state.locations]).toEqual(["karlsruhe"]);
  });

  it("clear resets every dimension", () => {
    const f = searchFilters();
    f.setPortal("bw");
    f.toggleLocation("karlsruhe");
    f.toggleGroup("edu");
    f.clear();
    expect(f.state.portal).toBeNull();
    expect(f.state.locations).toEqual([]);
    expect(f.state.groups).toEqual([]);
    expect(f.active()).toEqual({});
  });
});

// --- agent-pane-reset-scope-chips: kategorie scopes + structured filter ---

describe("search filter scopes and structured kinds", () => {
  beforeEach(() => searchFilters().clear());

  it("defaults to the database scope with structured off", () => {
    const s = searchFilters().state as any;
    expect(s.scope).toBe("db");
    expect(s.structured).toBe(false);
    expect(s.live).toBe(false);
    expect(searchFilters().active()).toEqual({});
  });

  it("the govdata scope maps onto the live merge dimension", () => {
    const f = searchFilters();
    f.setScope("govdata");
    expect((f.state as any).scope).toBe("govdata");
    expect((f.state as any).live).toBe(true);
    const active = f.active() as any;
    expect(active.scope).toBe("govdata");
    expect(active.live).toBe(true);
  });

  it("the genesis scope routes the dispatch, not the DB portals filter", () => {
    const f = searchFilters();
    f.setScope("genesis");
    const active = f.active() as any;
    expect(active.scope).toBe("genesis");
    // the destatis dispatch rides scope — portal stays a tool-argument
    // dimension (mergeChipFilters routes scope -> portal: "destatis")
    expect(active.portal).toBeUndefined();
  });

  it("setLive keeps its legacy mapping onto the govdata scope", () => {
    const f = searchFilters();
    f.setLive(true);
    expect((f.state as any).scope).toBe("govdata");
    f.setLive(false);
    expect((f.state as any).scope).toBe("db");
    expect((f.state as any).live).toBe(false);
  });

  it("structured toggles independently of the scope", () => {
    const f = searchFilters();
    f.setScope("genesis");
    f.setStructured(true);
    const active = f.active() as any;
    expect(active.structured).toBe(true);
    expect(active.scope).toBe("genesis");
    f.setStructured(false);
    expect((f.active() as any).structured).toBeUndefined();
  });

  it("clear() also returns scope/structured and the merge-mapped fields", () => {
    const f = searchFilters();
    f.setScope("govdata");
    f.setStructured(true);
    f.toggleFormat("pdf");
    f.toggleOrg("ka");
    f.clear();
    const s = f.state as any;
    expect(s.scope).toBe("db");
    expect(s.structured).toBe(false);
    expect(s.live).toBe(false);
    expect(s.formats).toEqual([]);
    expect(s.orgs).toEqual([]);
  });

  it("STRUCTURED_FORMATS mirrors the file-loader kinds (single source)", () => {
    // LoadCsv/LoadJson/LoadGeo/LoadExcel — LoadText (.txt) is NOT structured
    expect([...STRUCTURED_FORMATS]).toEqual(["csv", "json", "geojson", "xlsx"]);
  });
});
