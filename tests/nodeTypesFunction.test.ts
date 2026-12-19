// nodeTypes.json function field contract: every implemented node class
// carries a non-empty English machine-oriented function description;
// not-implemented classes carry none; the digest bound keeps each text
// small enough for the catalog digest (agents).
import { describe, it, expect } from "vitest";
import nodeTypes from "@/assets/nodes/nodeTypes.json";
import {
  boundCatalogInfo,
  boundCatalogFunction,
  catalogLine,
} from "@/services/designOps";

const defs = nodeTypes as unknown as Record<
  string,
  {
    implemented?: boolean;
    function?: string;
  }
>;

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

  it("digest lines carry the function text and the full catalog fits one tool result", () => {
    let total = 0;
    for (const [id, d] of Object.entries(defs)) {
      if (d.implemented === false) continue;
      const line = catalogLine({
        id,
        group: "display",
        label: id,
        info: boundCatalogInfo("x"),
        function: boundCatalogFunction(d.function),
        inputs: [{ id: "A", kind: "dataframe" }],
        out: "dataframe",
      });
      expect(line).toContain(`| fn: `);
      const catalogFn = d.function ? boundCatalogFunction(d.function) : "";
      if (d.function) expect(catalogFn.length).toBeLessThanOrEqual(280);
      total += line.length;
    }
    // the chat loop caps ONE tool result at 30000 chars — the catalog plus
    // its function texts must stay well below, or models re-read getCatalog
    expect(total).toBeLessThan(22000);
  });

  it("boundCatalogFunction truncates and normalizes whitespace", () => {
    expect(boundCatalogFunction(undefined)).toBe("");
    expect(boundCatalogFunction("a\n  b   c")).toBe("a b c");
    const long = boundCatalogFunction("f".repeat(400));
    expect(long.length).toBe(280);
    expect(long.endsWith("…")).toBe(true);
  });
});
