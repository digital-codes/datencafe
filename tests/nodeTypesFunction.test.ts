// nodeTypes.json function field contract: every implemented node class
// carries a non-empty English machine-oriented function description;
// not-implemented classes carry none; the digest bound keeps each text
// small enough for the catalog digest (agents).
import { describe, it, expect } from "vitest";
import nodeTypes from "@/assets/nodes/nodeTypes.json";
import {
  boundCatalogBrief,
  boundCatalogInfo,
  boundCatalogFunction,
  catalogLine,
} from "@/services/designOps";

const defs = nodeTypes as unknown as Record<string, any>;

describe("nodeTypes function field contract", () => {
  it("every implemented class carries a non-trivial function text", () => {
    const implemented = Object.entries(defs).filter(
      ([, d]) => d.implemented !== false
    );
    expect(implemented.length).toBeGreaterThanOrEqual(30);
    for (const [id, d] of implemented) {
      expect(d.function, `function text for ${id}`).toBeTruthy();
      expect((d.function ?? "").trim().length, `function text for ${id}`).toBeGreaterThanOrEqual(40);
    }
  });

  it("not-implemented classes carry no function text", () => {
    for (const [id, d] of Object.entries(defs)) {
      if (d.implemented === false) {
        expect(d.function, `no function text for ${id}`).toBeFalsy();
      }
    }
  });

  it("function texts stay compact enough for the catalog digest", () => {
    for (const [id, d] of Object.entries(defs)) {
      if (d.function) {
        // whitespace-collapsed digest copy must fit the bound used by
        // designOps (see boundCatalogFunction)
        expect(d.function.length, `function text length for ${id}`).toBeLessThanOrEqual(600);
      }
    }
  });

  it("two-tier catalog: the brief digest stays in the anchor budget, details ride per class", () => {
    // brief anchor: id [group] label: short info — bounded at 110 chars
    // per class, HEAD + 30 classes must fit the 6000-char anchor cap
    // (factor 3-5 smaller than the old 18000 full catalog)
    const HEADER = 420; // prompts.texts.catalogAnchor length estimate
    let briefTotal = 0;
    for (const [id, d] of Object.entries(defs)) {
      if (d.implemented === false) continue;
      const line = `${id} [${d.group}] ${d.en.label}: ${boundCatalogBrief(String(d.en.info ?? ""))}`;
      expect(line).not.toContain("| fn: ");
      briefTotal += line.length + 1;
    }
    expect(briefTotal + HEADER).toBeLessThan(6000);
  });

  it("every implemented class keeps its full bounded fn contract (detail tier)", () => {
    for (const [id, d] of Object.entries(defs)) {
      if (d.implemented === false || !d.function) continue;
      const catalogFn = boundCatalogFunction(d.function);
      expect(catalogFn.length).toBeLessThanOrEqual(420);
      expect(catalogFn.length).toBeGreaterThan(40);
      // the detail line (with fn) renders via the existing catalogLine
      const line = catalogLine({
        id,
        group: d.group,
        label: d.en.label,
        info: d.en.info,
        function: boundCatalogFunction(d.function),
        inputs: [{ id: "A", kind: "dataframe" }],
        out: "dataframe",
      });
      expect(line).toContain("| fn: ");
      expect(line.length).toBeLessThan(800);
    }
  });

  it("boundCatalogFunction truncates and normalizes whitespace", () => {
    expect(boundCatalogFunction(undefined)).toBe("");
    expect(boundCatalogFunction("a\n  b   c")).toBe("a b c");
    const long = boundCatalogFunction("f".repeat(500));
    expect(long.length).toBe(420);
    expect(long.endsWith("…")).toBe(true);
  });
});
