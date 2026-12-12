// node type head line in the config popovers ("label (classname) · group")
// — mounted check: the head paragraph must render above the settings
import { describe, it, expect } from "vitest";
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";

setActivePinia(createPinia());

const { default: CfgValuePop } = await import("@/components/popovers/CfgValuePopover.vue");
const { default: CfgMixedPop } = await import("@/components/popovers/CfgMixedPopover.vue");
const { default: CtxPopover } = await import("@/components/popovers/CtxPopover.vue");
const { default: i18n } = await import("@/i18n");

describe("config popover head line", () => {
  it("renders the node type above the settings (value popover)", () => {
    const w = mount(
      CfgValuePop,
      {
        props: {
          signal: "popUp",
          head: "Zufallsdaten-Generator (randomgen) · Quelle",
          options: [{ id: "cols", type: "number", label: "Numeric", value: "1", min: "1", max: "5" }],
        },
        global: { plugins: [i18n] },
      }
    );
    expect(w.find(".node-head").exists()).toBe(true);
    expect(w.find(".node-head").text()).toContain("randomgen");
  });

  it("renders the node type headline (mixed popover)", () => {
    const w = mount(
      CfgMixedPop,
      {
        props: {
          signal: "popUp",
          head: "Zeilen auswählen (selrows) · Verarbeitung",
          options: [{ id: "columns", type: "string", label: "Columns", select: true, value: ["A"], current: "A" }],
        },
        global: { plugins: [i18n] },
      }
    );
    expect(w.find(".node-head").exists()).toBe(true);
    expect(w.text()).toContain("selrows");
  });

  it("renders the node type above 'Aktionen' (ctx popover)", () => {
    const w = mount(
      CtxPopover,
      {
        props: {
          signal: "popUp",
          head: "Zufallsdaten-Generator (randomgen) · Quelle",
          options: ["config", "remove"],
        },
        global: { plugins: [i18n] },
      }
    );
    expect(w.find(".node-head").exists()).toBe(true);
    expect(w.find(".node-head").text()).toContain("randomgen");
    expect(w.text()).toContain("Aktionen");
  });

  it("hides the head line when empty (backwards compat)", () => {
    const w = mount(
      CfgValuePop,
      {
        props: { signal: "popUp", head: "", options: [{ id: "url", type: "url", label: "URL", value: "" }] },
        global: { plugins: [i18n] },
      }
    );
    expect(w.find(".node-head").exists()).toBe(false);
  });
});
