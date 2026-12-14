// REAL-API integration tests (phase 08): the tool wire format and the
// tool-call handling must work against actual OpenAI-compatible servers —
// Ollama (/v1 here), llama.cpp server, hosted providers — not only mocks.
//
// Provider models differ in tool support (registry granite4.2:3b refuses
// tools with HTTP 400 — the client must survive that; nemotron/mistral speak
// native tool_calls; llama.cpp small models emit <toolcall> text). The suite
// therefore DETECTS capability instead of assuming it.
//
// Configuration via env (all optional):
//   AGENT_API_BASE   default http://127.0.0.1:11434 (no /v1 suffix);
//                    hosted OpenAI-compatible roots like .../v1/openai are
//                    used verbatim (paths appended without a second /v1)
//   AGENT_API_KEY    optional bearer (hosted endpoints); value stays in the
//                    environment, never in the repo
//   AGENT_TEST_MODEL default: capability-probed pick from /v1/models
//   AGENT_API_TEST_FORCE=1  run even when the probe cannot confirm models
// The suite SKIPS itself when the endpoint is unreachable, so CI without a
// model host stays green.

import { describe, it, expect, beforeAll } from "vitest";
import { createPinia, setActivePinia } from "pinia";

// agentTools instantiates stores at module scope (TestFetch/UserStore) —
// Pinia must be active before the dynamic import
setActivePinia(createPinia());

const BASE = (process.env.AGENT_API_BASE ?? "http://127.0.0.1:11434").replace(/\/$/, "");

const { openAITools, executeTool, extractToolCalls } = await import("@/services/agentTools");
const { agentPrompts } = await import("@/services/agentPrompts");
const { useDesignOps } = await import("@/services/designOps");
const nodeTypes = (await import("@/assets/nodes/nodeTypes.json")).default;

// real catalog sink: getCatalog reads the actual node type definitions
useDesignOps().register({
  addNode: async () => null,
  configureNode: async () => false,
  connectNode: async () => null,
  removeNode: async () => false,
  removeEdge: async () => false,
  getState: () => ({ nodes: [], edges: [], journal: [] }),
  getPreview: () => [],
  getCatalog: () => ({
    classnames: Object.entries(nodeTypes as Record<string, any>)
      .filter(([, def]) => def.implemented !== false)
      .map(([id, def]) => ({
        id,
        group: String(def.group ?? ""),
        display: def.display === true,
        out: def.out === "featureset" ? "featureset" : "dataframe",
        label: String(def.en?.label ?? id),
        info: String(def.en?.info ?? ""),
        inputs: [],
      })),
  }),
  getPorts: () => [],
});

let reachable = false;
let model = "";
let toolSupport = "unknown"; // native | text | unsupported | unknown

const v1 = BASE.includes("/v1/") ? "" : "/v1"; // hosted roots may carry /v1 already
const AUTH: Record<string, string> = process.env.AGENT_API_KEY
  ? { Authorization: `Bearer ${process.env.AGENT_API_KEY}` }
  : {};

async function apiModels(): Promise<string[]> {
  const r = await fetch(`${BASE}${v1}/models`, {
    signal: AbortSignal.timeout(10000),
    headers: AUTH,
  });
  if (!r.ok) return [];
  const d = await r.json();
  return (d?.data ?? []).map((m: any) => m.id);
}

async function chat(body: Record<string, unknown>, timeoutMs = 240000): Promise<any> {
  const r = await fetch(`${BASE}${v1}/chat/completions`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...AUTH },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!r.ok) {
    const detail = (await r.text()).slice(0, 300);
    const err = new Error(`HTTP ${r.status}: ${detail}`);
    (err as any).status = r.status;
    throw err;
  }
  return await r.json();
}

async function discover(): Promise<void> {
  agentPrompts("en"); // tool descriptions
  try {
    const models = await apiModels();
    if (models.length === 0) return;
    const preferred = ["qwen", "nemotron", "mistral", "llama", "granite"];
    model =
      process.env.AGENT_TEST_MODEL ??
      preferred
        .map((p) => models.find((m) => m.toLowerCase().includes(p)) ?? "")
        .find((m) => m !== "") ??
      models[0];
    reachable = true;
    // capability probe WITH tools: refused (400) = model cannot carry the
    // payload (client degrades to text mode); accepted = decide native
    // (tool_calls) vs text (answers in prose — extraction still handles it)
    try {
      const d = await chat({
        model,
        messages: [{ role: "user", content: "ping" }],
        tools: openAITools(),
      }, 200000);
      const msg = d.choices?.[0]?.message ?? {};
      toolSupport = Array.isArray(msg.tool_calls) && msg.tool_calls.length > 0
        ? "native"
        : "text";
    } catch (e: any) {
      toolSupport = String(e?.status) === "400" ? "unsupported" : "unknown";
    }
    console.log(
      `real-API tests on ${BASE} — model "${model}", toolSupport: ${toolSupport}`
    );
  } catch {
    reachable = false;
  }
}

// discovery runs at collection time (top-level await) so skipIf sees the
// result; it can pay a cold model load for the capability probe
// discovery at collection time: skipIf below sees the honest state
await discover();

const hasModel = () => Boolean(model);

describe("real API: provider independence for tool handling", () => {

  it.skipIf(!hasModel() && !process.env.AGENT_API_TEST_FORCE)(
    "reports what it found (visibility run)",
    () => {
      console.log(`endpoint ${BASE} reachable=${reachable} model="${model}" toolSupport=${toolSupport}`);
      expect(true).toBe(true);
    }
  );

  it.skipIf(!reachable || !hasModel())(
    "tool payload either works natively or is refused HTTP 400 (llama.cpp/ollama contract)",
    { timeout: 300000 },
    async () => {
      if (toolSupport === "unsupported") {
        // the refusal must be a documented 400, not a hang or 500 garbage
        await expect(
          chat({
            model,
            messages: [{ role: "user", content: "List the available node types." }],
            tools: openAITools(),
          }, 300000)
        ).rejects.toThrow(/does not support tools|HTTP 400/);
      } else {
        // native and text-capable models must accept the payload; text answers
        // are handled client-side via extraction
        const d = await chat({
          model,
          messages: [{ role: "user", content: "List the available node types." }],
          tools: openAITools(),
        }, 300000);
        expect(d.choices?.[0]?.message).toBeTruthy();
      }
    }
  );

  it.skipIf(!reachable || !hasModel())(
    "read tool executes on the model's chosen call shape (native, tagged, or JSON envelope)",
    { timeout: 300000 },
    async () => {
      const useNative = toolSupport === "native" || toolSupport === "text";
      const body: Record<string, unknown> = {
        model,
        messages: [
          {
            role: "user",
            content:
              useNative
                ? "Call the getCatalog tool with empty arguments now."
                : 'You have a tool named "getCatalog" that lists node types. ' +
                  'Answer ONLY with {"name": "getCatalog", "arguments": {}}.',
          },
        ],
        ...(useNative ? { tools: openAITools() } : {}),
      };
      let extracted: Array<{ tool: string; arguments: Record<string, unknown> }> = [];
      let msg: any = {};
      for (let attempt = 0; attempt < 3 && extracted.length === 0; attempt++) {
        const d = await chat(body);
        msg = d.choices?.[0]?.message ?? {};
        extracted =
          Array.isArray(msg.tool_calls) && msg.tool_calls[0]?.function
            ? [
                {
                  tool: msg.tool_calls[0].function.name,
                  arguments:
                    typeof msg.tool_calls[0].function.arguments === "string"
                      ? JSON.parse(msg.tool_calls[0].function.arguments || "{}")
                      : msg.tool_calls[0].function.arguments ?? {},
                },
              ]
            : extractToolCalls(String(msg.content ?? "")).calls;
      }
      // BOTH decide at runtime: native, tagged or bare-JSON answers must land
      // on a usable read tool call
      expect(extracted.length).toBeGreaterThan(0);
      expect(extracted[0].tool).toBe("getCatalog");
      const outcome = await executeTool(extracted[0].tool, extracted[0].arguments, {
        actor: "agent",
        writeAllowed: false,
      });
      expect(outcome.ok).toBe(true);
      const catalog = outcome.result as { classnames: Array<{ id: string }> };
      expect(catalog.classnames.length).toBeGreaterThan(5);
      expect(catalog.classnames.some((c) => c.id === "loadcsv")).toBe(true);
    }
  );
});
