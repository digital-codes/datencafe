// story/print scalar tests (change fix-pdf-pagination-and-dark-mode):
// VaSelect option objects used to leak into story.category/tags (exported
// design JSON held {text, value} objects) and the print then concatenated
// raw objects — "Category: [object Object]" in the owner PDF 2026-12-17.
import { describe, it, expect } from "vitest";
import { storyScalar, storyScalarList } from "@/services/StringUtils";
import { escBr, printMeta, agentProtocolHtml } from "@/services/designOps";

describe("storyScalar", () => {
  it("passes scalars through (trimmed)", () => {
    expect(storyScalar("Daten.Cafe")).toBe("Daten.Cafe");
    expect(storyScalar("  tag1  ")).toBe("tag1");
  });

  it("flattens VaSelect option objects (value first, text fallback)", () => {
    expect(storyScalar({ text: "Daten.Cafe", value: "Daten.Cafe" })).toBe("Daten.Cafe");
    expect(storyScalar({ text: "label only" })).toBe("label only");
    expect(storyScalar({ value: "v", text: "t" })).toBe("v");
  });

  it("never prints objects or undefined", () => {
    expect(storyScalar({})).toBe("");
    expect(storyScalar(undefined)).toBe("");
    expect(storyScalar(null)).toBe("");
    const raw = storyScalar({ value: "x" });
    expect(raw).not.toContain("[object");
    expect(raw).not.toBe("undefined");
  });
});

describe("storyScalarList", () => {
  it("normalises lists and drops empties", () => {
    expect(storyScalarList([{ text: "A", value: "A" }, "B", "  ", null])).toEqual(["A", "B"]);
  });

  it("handles non-array input", () => {
    expect(storyScalarList(undefined)).toEqual([]);
    expect(storyScalarList("solo")).toEqual([]);
  });
});

describe("print metadata hardening", () => {
  it("printMeta flattens legacy shapes and dashes empties", () => {
    expect(printMeta({ text: "Daten.Cafe", value: "Daten.Cafe" })).toBe("Daten.Cafe");
    expect(printMeta("")).toBe("-");
    expect(printMeta(undefined)).toBe("-");
  });

  it("escBr escapes markup and keeps line breaks", () => {
    expect(escBr("a<b>&c\nnext")).toBe("a&lt;b&gt;&amp;c<br>next");
  });

  it("metadata legacy objects never reach the document as garbage", () => {
    const labels = { you: "Du", assistant: "Assistenz" };
    const htm =
      "Title: " + escBr(printMeta({ value: "Daten.Cafe", text: "Daten.Cafe" })) +
      agentProtocolHtml(["frage"], ["antwort **fett**"], labels, {});
    expect(htm).toContain("Daten.Cafe");
    expect(htm).not.toContain("[object");
    expect(htm).not.toContain("undefined");
  });
});

describe("agent protocol markdown", () => {
  const labels = { heading: "Assistenz-Protokoll", you: "Du", assistant: "Assistenz" };

  it("renders replies as markdown (bold + list markup), not raw syntax", () => {
    const htm = agentProtocolHtml(
      ["gibt es pois für rastatt?"],
      ["**Sehenswürdigkeiten**\n- die Points of Interest"],
      labels,
      {}
    );
    expect(htm).toContain("<strong>Sehenswürdigkeiten</strong>");
    expect(htm).toContain("<li>die Points of Interest</li>");
    expect(htm).not.toContain("**Sehenswürdigkeiten**");
  });

  it("keeps task lines as escaped plain text", () => {
    const htm = agentProtocolHtml(["a < b"], ["ok"], labels, {});
    expect(htm).toContain("a &lt; b");
    expect(htm).not.toContain("a < b");
  });

  it("preserves one pair per index", () => {
    const htm = agentProtocolHtml(["q1", "q2"], ["r1"], labels, {});
    expect(htm).toContain("q1");
    expect(htm).toContain("q2");
    expect(htm).toContain("r1");
    // exactly the two "Du" labels of the two pairs
    expect(htm.split(labels.you).length - 1).toBe(2);
  });
});
