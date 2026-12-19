// prompts loader (phase 08): every prompt the assistant sends — system
// text, stage scripts, tool one-liners, card shapes, UI texts — comes from
// the committed locale files (src/assets/agent/prompts.{de,en}.json).
// Nothing prompt-related is embedded verbatim in code: code only holds
// this loader (deep merge with English fallback) and the tool
// implementations keyed by name.

import en from "@/assets/agent/prompts.en.json";
import de from "@/assets/agent/prompts.de.json";
import recipesEn from "@/assets/agent/recipes.en.json";
import recipesDe from "@/assets/agent/recipes.de.json";
import { initTools, setToolDescriptions, setRecipes, AgentRecipe } from "@/services/agentTools";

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

const LOCALES: Record<AgentLocale, unknown> = { en, de };

// curated procedures ("recipes"/skills) — english base, german override,
// same merge policy as the prompts themselves
const RECIPE_LOCALES: Record<AgentLocale, unknown> = {
  en: recipesEn,
  de: deepMerge(recipesEn, recipesDe),
};

let initialised = false;

// prompts for a locale; german is layered over english so a partial de-file
// can never break the pane. Tool descriptions are pushed into the registry:
// they travel to the model with the tool manifests.
export function agentPrompts(locale: AgentLocale = "en"): AgentPrompts {
  const merged = deepMerge(en as AgentPrompts, LOCALES[locale]);
  if (!initialised) {
    initTools();
    initialised = true;
  }
  setToolDescriptions(merged.tools ?? {});
  setRecipes(
    ((RECIPE_LOCALES[locale] as { recipes?: AgentRecipe[] }).recipes ?? [])
  );
  return merged;
}
