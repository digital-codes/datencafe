// dev HMR workspace reset (change improve-pdf-table-and-datainfo-stats,
// owner report 2026-12-19): after hmr the work pane cleared but the display
// pane kept orphaned visuals, and module-scope netlist singletons survived.
// The fix is a full-reload boundary in BOTH workspace roots — any workspace
// subtree update bubbles to the first accepting boundary, and WorkFlow.vue /
// WorkPage.vue together cover the whole subtree.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const hotBoundary = /import\.meta\.hot[\s\S]{0,60}?import\.meta\.hot\.accept\([\s\S]{0,80}?window\.location\.reload\(\)/;

function workspaceSfc(name: string, subdir: string): string {
  return readFileSync(
    join(__dirname, "..", "src", subdir, name),
    "utf8"
  );
}

describe("dev hmr resets the workspace (full-reload boundary)", () => {
  it("WorkFlow.vue declares the hot full-reload boundary", () => {
    const sfc = workspaceSfc("WorkFlow.vue", "components");
    expect(sfc).toMatch(hotBoundary);
  });

  it("WorkPage.vue declares the hot full-reload boundary", () => {
    const sfc = workspaceSfc("WorkPage.vue", "views");
    expect(sfc).toMatch(hotBoundary);
  });

  it("the boundary comment names the reset contract (netlist + both panes)", () => {
    const wf = workspaceSfc("WorkFlow.vue", "components");
    const comment = wf.slice(wf.indexOf("dev-only HMR boundary"), wf.indexOf("</script>"));
    expect(comment).toContain("netlist");
    expect(comment).toContain("both panes");
  });
});
