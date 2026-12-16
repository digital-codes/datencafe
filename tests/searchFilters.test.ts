// tests for the facet chip filter store (add-faceted-dataset-search):
// toggles, portal single-select, reset, and the search-payload reader.

import { describe, it, expect, beforeEach } from "vitest";
import { searchFilters } from "@/services/searchFilters";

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
