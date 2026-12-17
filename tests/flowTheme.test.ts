// flowTheme tests (change fix-pdf-pagination-and-dark-mode): light/dark
// palette mapping and the guarded writes to the dataPipes canvas instance —
// dark mode must never throw or corrupt when the pinned library internals
// change shape (applier degrades to the current light look instead).
import { describe, it, expect } from "vitest";
import { flowPalette, applyFlowTheme, reflowFlow, setFlowTheme } from "@/services/flowTheme";

describe("flowPalette", () => {
  it("returns library defaults for light", () => {
    expect(flowPalette(false)).toEqual({ textColor: "black", selectColor: "yellow" });
  });

  it("returns light text + visible selection for dark", () => {
    const p = flowPalette(true, "#f4f5f8");
    expect(p.textColor).toBe("#f4f5f8");
    expect(p.selectColor).toBe("#ffd534");
  });

  it("uses light-on-dark text, never black-on-dark", () => {
    const p = flowPalette(true, "#f4f5f8");
    expect(p.textColor.toLowerCase()).not.toBe("black");
  });
});

describe("applyFlowTheme guard", () => {
  const makeInstance = () => {
    // mimic dataPipes@0.2.2 instance: writable string colour fields
    return { textColor: "black", selectColor: "yellow", getNodes: () => [], modifyNodeStyle: () => {} };
  };

  it("writes the palette on a shape-valid instance and reports true", () => {
    const inst = makeInstance();
    expect(applyFlowTheme(inst, true, "#eee")).toBe(true);
    expect(inst.textColor).toBe("#eee");
  });

  it("returns false and throws nothing when fields are missing", () => {
    expect(applyFlowTheme({}, true, "#eee")).toBe(false);
    expect(applyFlowTheme(undefined, true)).toBe(false);
    expect(applyFlowTheme(null, true)).toBe(false);
  });

  it("returns false on mis-shaped fields (not strings)", () => {
    const inst = { textColor: 12, selectColor: null };
    expect(applyFlowTheme(inst, true, "#eee")).toBe(false);
    expect(inst.textColor).toBe(12); // untouched — degrade, do not corrupt
  });

  it("keeps the given darkText override", () => {
    const inst = makeInstance();
    applyFlowTheme(inst, true, "#abcdef");
    expect(inst.textColor).toBe("#abcdef");
  });
});

describe("reflow trigger", () => {
  it("sends a no-match sentinel through modifyNodeStyle (one render)", () => {
    const calls: Array<{ id: string; styles: Record<string, unknown> }> = [];
    reflowFlow({
      modifyNodeStyle: (id: string, styles: Record<string, unknown>) =>
        calls.push({ id, styles }),
    });
    expect(calls.length).toBe(1);
    expect(calls[0].styles).toEqual({});
    expect(calls[0].id).not.toBe("N1"); // sentinel must match no node id
  });

  it("throws nothing without modifyNodeStyle", () => {
    expect(() => reflowFlow(undefined)).not.toThrow();
    expect(() => reflowFlow({})).not.toThrow();
  });
});

describe("setFlowTheme", () => {
  it("applies + re-renders in one call", () => {
    const inst = {
      textColor: "black",
      selectColor: "yellow",
      renders: 0,
      modifyNodeStyle() {
        this.renders += 1;
      },
    };
    expect(setFlowTheme(inst, true, "#eee")).toBe(true);
    expect(inst.textColor).toBe("#eee");
    expect(inst.renders).toBe(1);
  });

  it("still re-renders (no-op) when the guard rejects", () => {
    let renders = 0;
    const inst = {
      modifyNodeStyle() {
        renders += 1;
      },
    };
    expect(setFlowTheme(inst, true)).toBe(false);
    expect(renders).toBe(1);
  });
});
