// prompts loader (phase 08, English model surface 2026-12-21): every prompt
// the assistant sends — system text, stage scripts, tool one-liners, card
// shapes, UI texts — comes from the committed locale files
// (src/assets/agent/prompts.{de,en}.json). Nothing prompt-related is
// embedded verbatim in code: code only holds this loader and the tool
// implementations keyed by name.
//
// Model-facing surface (system, stages, tools, cards, recipes, model-facing
// anchor texts) is single-language ENGLISH and never varies with the UI
// locale. The de locale file contributes ONLY user-facing texts (greeting,
// notes, trace labels) and config numbers; the model-language suffix
// (texts.answerLanguage) carries the deterministic answer language.
// The tool registry is initialized ONCE with the English descriptions and
// the English recipe set — the old "last locale call wins" coupling is gone.

import en from "@/assets/agent/prompts.en.json";
import de from "@/assets/agent/prompts.de.json";
import recipesEn from "@/assets/agent/recipes.en.json";
import { initTools, setToolDescriptions, setRecipes, setDatasetPageDefaults, AgentRecipe } from "@/services/agentTools";

export type AgentLocale = "de" | "en";

export interface AgentPrompts {
  config: {
    maxSteps: number;
    maxChars: number;
    historyTurns: number;
    maxNoProgressWrites?: number; // unchanged-design writes before refusal (loop guard)
    maxStateCycles?: number; // design-state recurrences (oscillation) before stop
    temperature?: number; // sampler temperature for model calls (0.2 by default)
    seed?: number; // fixed sampler seed so runs become reproducible step chains
    maxReadCallsPerTurn?: number; // read-tool salvo cap per model turn (writes stay 1)
    maxUnchangedReads?: number; // unchanged-design store reads per run before refusal
    datasetPageSize?: number; // get_dataset default numeric page size (count, never chars)
  };
  system: string;
  jsonFallback: string;
  stages: Record<string, string>;
  tools: Record<string, string>;
  cards: Record<string, Record<string, string>>;
  texts: {
    noServer: string;
    backendBusy: string;
    modelSwitched: string;
    stopNote: string;
    planReminder: string;
    loginNeeded: string;
    connected: string;
    budgetStop: string;
    writeRefused: string;
    repairNote: string;
    modelNoise: string;
    stateAnchor: string;
    filterAnchor: string;
    catalogAnchor: string;
    greeting: string;
    toolErrorStop: string;
    loopStop: string;
    answerLanguage: string;
    textOnlyNote: string;
    skipNote: string;
    unknownTool: string;
    coverageReplan: string;
    planIncomplete: string;
    harnessEnumerated: string;
    contractReady: string;
    storeUnchanged: string;
    discoveryLocked: string;
    selectionRequired: string;
    coverageContract: string;
    coverageExhausted: string;
    coverageGapStop: string;
    traceLabels: Record<string, string>;
  };
}

// deep merge with override winning; plain values and arrays replace
function deepMerge<T>(base: T, override: unknown): T {
  if (Array.isArray(base) || typeof base !== "object" || base === null) {
    return (override === undefined ? base : override) as T;
  }
  const out: Record<string, unknown> = { ...(base as Record<string, unknown>) };
  for (const [k, v] of Object.entries(override ?? {})) {
    const b = (base as Record<string, unknown>)[k];
    out[k] = b !== undefined && typeof b === "object" && !Array.isArray(b) && typeof v === "object" && v !== null && !Array.isArray(v)
      ? deepMerge(b, v)
      : v;
  }
  return out as T;
}

// the model surface is the English base, served for every locale
const MODEL_BASE = en as AgentPrompts;

// user-facing texts follow the UI locale (de overrides the en texts subset)
const USER_TEXTS: Record<AgentLocale, unknown> = { en: {}, de: de.texts ?? {} };

let initialised = false;

// one-time registry initialization with the English model surface; tool
// descriptions and recipes travel to the model with the tool manifests
function initModelSurface(): void {
  if (initialised) return;
  initTools();
  setToolDescriptions(MODEL_BASE.tools ?? {});
  setRecipes(((recipesEn as { recipes?: AgentRecipe[] }).recipes ?? []));
  setDatasetPageDefaults({ pageSize: MODEL_BASE.config.datasetPageSize });
  initialised = true;
}

// prompts for a locale: the English model surface with user-facing texts
// layered per locale (a partial de-file can never break the pane), plus the
// deterministic answer-language slot ({language} filled here from the locale
// so the wire never needs to guess it from the question text)
export function agentPrompts(locale: AgentLocale = "en"): AgentPrompts {
  initModelSurface();
  const override = USER_TEXTS[locale] as Partial<AgentPrompts["texts"]> | undefined;
  const texts = override
    ? (deepMerge(MODEL_BASE.texts, override) as AgentPrompts["texts"])
    : MODEL_BASE.texts;
  texts.answerLanguage = String(texts.answerLanguage ?? "").replace(
    "{language}",
    locale === "de" ? "German" : "English"
  );
  return { ...MODEL_BASE, texts } as AgentPrompts;
}
