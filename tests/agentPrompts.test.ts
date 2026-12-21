// tests for the prompts contract (phase 08, refined 2026-12-21): committed
// locale files are the only prompt source; the MODEL-facing surface (system,
// stages, tools, cards, model-facing anchor texts) is single-language English
// and does NOT vary with the UI locale; user-facing texts stay localized;
// the answer language is fixed by the app setting via texts.answerLanguage.

import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { createPinia, setActivePinia } from "pinia";

// agentTools instantiates stores at module scope (TestFetch/UserStore) —
// Pinia must be active before the import
setActivePinia(createPinia());

const { agentPrompts } = await import("@/services/agentPrompts");
const { getTools, manifests } = await import("@/services/agentTools");

const srcDir = resolve(__dirname, "../src");
const deRaw = JSON.parse(
  readFileSync(resolve(srcDir, "assets/agent/prompts.de.json"), "utf-8")
) as Record<string, any>;

describe("agent prompts contract", () => {
  it("provides both locales with all required sections", () => {
    for (const locale of ["en", "de"] as const) {
      const p = agentPrompts(locale);
      expect(p.system.length).toBeGreaterThan(50);
      for (const stage of ["search", "scope", "plan", "review"]) {
        expect(p.stages[stage].length).toBeGreaterThan(30);
      }
      expect(p.texts.noServer.length).toBeGreaterThan(10);
      expect(p.texts.budgetStop.length).toBeGreaterThan(10);
      expect(p.config.maxSteps).toBeGreaterThan(0);
      expect(p.config.historyTurns).toBeGreaterThan(0);
      expect(p.config.maxReadCallsPerTurn).toBeGreaterThan(0);
      expect(p.config.datasetPageSize).toBeGreaterThan(0);
    }
  });

  it("search stage teaches facets, grouping, combinations and honest approximation", () => {
    for (const locale of ["en", "de"] as const) {
      const stage = agentPrompts(locale).stages.search;
      // the model surface is English for BOTH locales
      expect(stage).toContain("facets");
      expect(stage).toContain("datasetId");
      expect(stage).toContain("find_related_datasets");
      expect(stage).toContain("equivalents");
      expect(stage).toContain("6/9");
      expect(stage).toContain("STOP");
    }
  });

  it("model-facing surface is English regardless of the UI locale", () => {
    const en = agentPrompts("en");
    const de = agentPrompts("de");
    expect(de.system).toBe(en.system);
    expect(de.stages.plan).toBe(en.stages.plan);
    expect(de.stages.search).toBe(en.stages.search);
    expect(de.tools).toEqual(en.tools);
    expect(de.texts.filterAnchor).toBe(en.texts.filterAnchor);
    expect(de.texts.stateAnchor).toBe(en.texts.stateAnchor);
    expect(de.texts.planReminder).toBe(en.texts.planReminder);
    // model-facing texts do not drift into the de locale file
    for (const k of ["system", "stages", "tools", "cards", "jsonFallback"]) {
      expect(deRaw[k]).toBeUndefined();
    }
    for (const k of ["stateAnchor", "catalogAnchor", "filterAnchor", "planReminder"]) {
      expect(deRaw.texts?.[k]).toBeUndefined();
    }
  });

  it("user-facing texts stay localized and follow the locale", () => {
    const en = agentPrompts("en");
    const de = agentPrompts("de");
    expect(en.texts.filterAnchor).toContain("ACTIVE FILTERS");
    expect(de.texts.noServer).not.toBe(en.texts.noServer);
    expect(de.texts.greeting).not.toBe(en.texts.greeting);
    expect(de.texts.traceLabels.search).toContain("Portal");
    expect(de.texts.traceLabels.add).toContain("Knoten");
  });

  it("answer language is fixed by the app setting (deterministic suffix)", () => {
    const en = agentPrompts("en");
    const de = agentPrompts("de");
    expect(en.texts.answerLanguage).toContain("English");
    expect(en.texts.answerLanguage).not.toContain("{language}");
    expect(de.texts.answerLanguage).toContain("German");
    // the per-request interpretation rule is gone from the system prompt
    expect(en.system).not.toContain("user's language");
    expect(en.system).not.toContain("Antworte in der Sprache der Anfrage");
  });

  it("recoverable notices ship as English templates", () => {
    const en = agentPrompts("en");
    expect(en.texts.skipNote).toContain("{name}");
    expect(en.texts.unknownTool).toContain("{tools}");
    expect(en.texts.textOnlyNote.toLowerCase()).toContain("tool calling is unavailable");
    expect(en.texts.planIncomplete).toContain("addNode loader step");
    expect(en.texts.planIncomplete).toContain("{resources}");
    // no configured bound quoted as a verbatim count in any harness template
    for (const t of [en.texts.planIncomplete, en.texts.coverageReplan, en.texts.harnessEnumerated, en.texts.coverageContract]) {
      expect(/\b(25|18|12)\b/.test(t.replace(/6\/9/, ""))).toBe(false);
    }
  });

  it("gives every registered tool its English description (registry initialized once)", () => {
    // a de call AFTER the init must not flip the registry back
    expect(manifests().length).toBeGreaterThanOrEqual(13); // incl. revertDesign + recipe tools
    for (const m of manifests()) expect(m.description.length).toBeGreaterThan(10);
    for (const t of getTools()) expect(t.description.length).toBeGreaterThan(10);
    const en = agentPrompts("en");
    const de = agentPrompts("de"); // last caller wins must hold: registry stays English
    for (const m of manifests()) expect(m.description).not.toContain("Durchsucht standardmäßig");
    for (const m of manifests()) expect(m.description.length).toBeGreaterThan(10);
    expect(typeof en.config.maxReadCallsPerTurn).toBe("number");
    expect(typeof de.config.datasetPageSize).toBe("number");
  });

  it("keeps prompt text out of service code (nothing verbatim in code)", () => {
    const de = agentPrompts("de");
    const marker = de.system.slice(0, 40);
    const files = readdirSync(resolve(srcDir, "services"))
      .filter((f) => f.endsWith(".ts"))
      .map((f) => readFileSync(resolve(srcDir, "services", f), "utf-8"));
    for (const content of files) {
      expect(content.includes(marker)).toBe(false);
    }
  });
});
