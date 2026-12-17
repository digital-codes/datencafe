// regression for the owner report 2026-12-16 (tmp/flow-x.png + .json):
// selrows (N4) fed by loadcsv (A) + selvalues (B) NEVER revealed its
// options after an agent build — "N4 cannot be configured". Root cause:
// SelRows.updated read this.config.options in the wiped-options guard of
// a fresh proc node whose config has no options array -> silent async
// TypeError ("reading 'some'") killed the reveal on EVERY update; plus
// wiring a published processing source did not kick its signal, so the
// chain only moved after a manual input reload.

import { describe, it, expect, beforeEach, vi } from "vitest";
import { createPinia, setActivePinia } from "pinia";

// N2 (BarPlot) draws once N4 publishes — the cascade reaches the chart via
// mitt, which does not await async handlers, so a failed draw surfaces as
// an UNHANDLED rejection and poisons the run. jsdom has neither the plot
// div nor canvas: provide the div (chartOption.test.ts pattern) and mock
// echarts/core.
const DIV = "DFPLOT-N2";

const setOption = vi.fn();
vi.mock("echarts/core", () => ({
  use: vi.fn(),
  init: vi.fn(() => ({ setOption, resize: vi.fn(), getDataURL: vi.fn(() => "x"), dispose: vi.fn() })),
  getInstanceByDom: vi.fn(() => null),
}));

class ResizeObserverStub {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}
if (!("ResizeObserver" in globalThis)) {
  (globalThis as unknown as { ResizeObserver: typeof ResizeObserverStub }).ResizeObserver =
    ResizeObserverStub;
}

const DELAY = 80;

async function nodeProviders() {
  const { DcNode } = await import("@/classes/DcNode");
  return DcNode.providers;
}

describe("flow-x regression: selrows behind selvalues reveals after build", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    setOption.mockClear();
    let div = document.getElementById(DIV);
    if (div === null) {
      div = document.createElement("div");
      div.id = DIV;
      document.body.appendChild(div);
    }
    div.innerHTML = "";
  });

  it("fresh-node config normalizes; N4 reveals on the cascade and computes on configure", async () => {
    const { SelValues } = await import("@/classes/SelValues");
    const { SelRows } = await import("@/classes/SelRows");
    const { BarPlot } = await import("@/classes/BarPlot");
    const providers = await nodeProviders();
    const { default: bus } = await import("@/services/eventBus");

    // the app timeline (agent.log 16:54-16:57): root data BEFORE the wires
    await providers.add("N1", true);
    const csv = { Stadtteil: ["A", "B", "A", "C"], Jahr: [2014, 2014, 2015, 2015], ["Gymnasium %"]: [10, 20, 30, 40] };
    await providers.update("N1", csv, { storagetype: "dataframe" });

    const n3: any = new SelValues("N3", {});
    const n4: any = new SelRows("N4", {});
    const n2: any = new BarPlot("N2", {});
    n3.msgOn("UPD-N1", "A");
    n4.msgOn("UPD-N1", "A");
    n4.msgOn("UPD-N3", "B");
    n2.msgOn("UPD-N4", "A");

    // the N1 re-configure cascade (the agent reload the user described)
    await bus.emit("UPD-N1");
    await new Promise((r) => setTimeout(r, DELAY));
    await bus.emit("UPD-N1");
    await new Promise((r) => setTimeout(r, DELAY));

    expect((providers as any).hasData("N3")).toBe(true); // selvalues published
    expect((n4.config?.options ?? []).map((o: any) => o.id)).toEqual(["mode", "columns", "filter"]);

    // configure on the revealed node (agent configureNode path) computes
    const filterOpt = (n4.config.options as Array<any>).find((o) => o.id === "filter");
    expect(Array.isArray(filterOpt.value) && (filterOpt.value as unknown[]).length).toBeGreaterThan(0);
    await n4.configure(JSON.stringify(["equal", "Stadtteil", "A"]));
    await new Promise((r) => setTimeout(r, DELAY));
    expect((providers as any).hasData("N4")).toBe(true);
    const rows: any[] = await (providers as any).getDataById("N4");
    expect(rows.every((r) => r.Stadtteil === "A")).toBe(true);
  });

  it("configure() survives an options-less storage config (import contract)", async () => {
    const { SelRows } = await import("@/classes/SelRows");
    await (await nodeProviders()).add("FXROOT", true);
    const node: any = new SelRows("fxsel", {});
    // the exported flow-x shape exactly: config {} (no options key)
    node.config = {};
    node.msgOn("UPD-FXROOT", "A");
    node.configured = true;
    // must not throw even before any update ran
    await node.configure(JSON.stringify(["equal", "Stadtteil", "A"]));
    expect(Array.isArray(node.config.options)).toBe(true);
  });
});
