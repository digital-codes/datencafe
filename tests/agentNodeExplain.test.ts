// REAL-MODEL node-explanation probe (env-gated, log-only asserts beyond the
// contract floor). Same relay-mirror discipline as tests/agentModelSession:
// the fetch stub plays the php relay against ${AGENT_API_BASE}, the real
// useAgent loop runs the production wire (greet with catalog anchor), and
// the model explains the AVAILABLE NODES in one round DE and one round EN.
//
// Evaluated per answer (console record):
//   - language match (German/English marker words)
//   - catalog coverage: how many implemented node classnames/labels from
//     src/assets/nodes/nodeTypes.json are mentioned
//   - vocabulary suspects: backticked names matching no catalog vocabulary
//     (hallucination candidates, human-judged)
// Skips itself without AGENT_API_BASE. Env: AGENT_API_BASE / AGENT_API_KEY /
// AGENT_TEST_MODEL / AGENT_API_TEST_FORCE / AGENT_API_NO_TEMPERATURE (see
// agentModelSession.test.ts — required for mistral-5-* reasoning models).
import { describe, it, expect, beforeEach, vi } from "vitest";
import { createPinia, setActivePinia } from "pinia";
import { mkdirSync, writeFileSync } from "node:fs";

setActivePinia(createPinia()); // agentTools imports stores at module scope

const BASE = (process.env.AGENT_API_BASE ?? "").replace(/\/$/, "");
const AUTH: Record<string, string> = process.env.AGENT_API_KEY
  ? { Authorization: `Bearer ${process.env.AGENT_API_KEY}` }
  : {};
const v1 = BASE.includes("/v1/") ? "" : "/v1";

const { agentPrompts } = await import("@/services/agentPrompts");
agentPrompts("en"); // tool descriptions ride the manifests
const nodeTypes = (await import("@/assets/nodes/nodeTypes.json")).default as Record<string, any>;
const realFetch = globalThis.fetch.bind(globalThis);

// ------------------------------------------------------------ endpoint
let reachable = false;
let model = "";

async function apiModels(): Promise<string[]> {
  const r = await realFetch(`${BASE}${v1}/models`, {
    signal: AbortSignal.timeout(10000),
    headers: AUTH,
  });
  if (!r.ok) return [];
  const d = await r.json();
  return (d?.data ?? []).map((m: any) => m.id);
}

await (async () => {
  if (!BASE) return;
  try {
    const models = await apiModels();
    if (models.length === 0 && !process.env.AGENT_API_TEST_FORCE) return;
    model = process.env.AGENT_TEST_MODEL ?? models[0] ?? "";
    reachable = Boolean(model);
  } catch {
    reachable = false;
  }
})();

async function upstreamChat(
  body: Record<string, unknown>,
  timeoutMs = 240000
): Promise<any> {
  const r = await realFetch(`${BASE}${v1}/chat/completions`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...AUTH },
    body: JSON.stringify(
      process.env.AGENT_API_NO_TEMPERATURE ? body : { temperature: 0.4, ...body }
    ),
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!r.ok) {
    const detail = (await r.text()).slice(0, 300);
    const err = new Error(`HTTP ${r.status}: ${detail}`);
    (err as any).status = r.status;
    throw err;
  }
  const d = await r.json();
  // client contract: content is a plain string (typed-block answers
  // normalized: text blocks joined, thinking dropped)
  const msg = d?.choices?.[0]?.message;
  if (msg && Array.isArray(msg.content)) {
    msg.content = msg.content
      .filter((b: any) => b?.type === "text")
      .map((b: any) => String(b.text ?? ""))
      .join("\n");
  }
  return d;
}

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
const TRANSIENT = /timed?\s*out|after all retries|returned\s+none|overloaded|try again later|rate.?limit|backend timeout/i;

// relay-side mirror of the mistral message-order sanitizer (see
// tests/agentModelSession.test.ts / agentChat.php); opt-in for mistral.
function sanitizeMessages(messages: Array<Record<string, unknown>>): Array<Record<string, unknown>> {
  const out: Array<Record<string, unknown>> = [];
  let pending: string[] = [];
  for (const m of messages) {
    const role = String(m.role ?? "");
    if (role === "assistant") {
      for (const c of (Array.isArray(m.tool_calls) ? m.tool_calls : []) as Array<Record<string, unknown>>) {
        const id = String(c?.id ?? "");
        if (id) pending.push(id);
      }
      out.push(m);
      continue;
    }
    if (role === "tool") {
      const prev = out.length ? out[out.length - 1] : null;
      const orphan =
        !prev ||
        (String(prev.role ?? "") !== "tool" &&
          !(String(prev.role ?? "") === "assistant" && Array.isArray(prev.tool_calls) && prev.tool_calls.length > 0));
      if (orphan) continue;
      const id = String(m.tool_call_id ?? "");
      pending = pending.filter((p) => p !== id);
      out.push(m);
      continue;
    }
    for (const id of pending) {
      out.push({
        role: "tool",
        tool_call_id: id,
        content: "[skipped] this tool call was not executed (one tool call per turn is processed); ask again in the next turn",
      });
    }
    pending = [];
    out.push(m);
  }
  // wire ends while calls are unanswered: flush their synthetic results
  for (const id of pending) {
    out.push({
      role: "tool",
      tool_call_id: id,
      content: "[skipped] this tool call was not executed (one tool call per turn is processed); ask again in the next turn",
    });
  }
  // trailing plain assistant message (no pending calls): continuation
  // prefill so a follow-up model turn stays valid (mistral provider flag)
  const last = out.length ? out[out.length - 1] : null;
  if (last && String(last.role ?? "") === "assistant" && !Array.isArray(last.tool_calls) && String(last.content ?? "") !== "") {
    (last as Record<string, unknown>).prefix = true;
  }
  return out;
}

// ------------------------------------------------------------ relay stub
async function relayStub(url: string | URL | Request, init?: RequestInit): Promise<any> {
  const u = typeof url === "string" ? url : url instanceof URL ? url.href : url.url;
  const method = String(init?.method ?? "GET").toUpperCase();
  if (u.includes("/php/agentChat.php")) {
    if (method === "OPTIONS") return { ok: true, status: 200 };
    const body = JSON.parse(String(init?.body ?? "{}"));
    const payload: Record<string, unknown> = { model, messages: body.messages };
    if (!process.env.AGENT_API_NO_TEMPERATURE) payload.temperature = body.temperature ?? 0.4;
    if (Array.isArray(body.tools)) payload.tools = body.tools;
    if (process.env.AGENT_API_SANITIZE && Array.isArray(payload.messages)) {
      payload.messages = sanitizeMessages(payload.messages as Array<Record<string, unknown>>);
    }
    for (let attempt = 0; ; attempt++) {
      try {
        const d = await upstreamChat(payload);
        const msg = d?.choices?.[0]?.message ?? {};
        const s = String(msg.content ?? "").slice(0, 400).trim();
        if (attempt === 0 && /^\[?\s*ERROR\b/i.test(s) && TRANSIENT.test(s)) {
          await pause(3000);
          continue;
        }
        return { ok: true, status: 200, headers: { get: () => "application/json" }, json: async () => ({ status: "ok", model, provider: "harness", message: msg }) };
      } catch (e: any) {
        const status = Number(e?.status ?? 0);
        if (attempt === 0 && status >= 500) {
          await pause(3000);
          continue;
        }
        return { ok: true, status: 200, headers: { get: () => "application/json" }, json: async () => ({ status: "error", error: String(e?.message ?? e ?? "upstream failed"), code: status || 502 }) };
      }
    }
  }
  return realFetch(url as any, init);
}

const noopSink = {
  addNode: async () => "",
  configureNode: async () => false,
  connectNode: async () => null,
  removeNode: async () => false,
  removeEdge: async () => false,
  getState: () => ({ nodes: [], edges: [], journal: [] }),
  getPreview: () => [],
  getCatalog: () => ({
    classnames: Object.entries(nodeTypes)
      .filter(([, t]) => t.implemented !== false)
      .map(([id, t]) => ({
        id,
        group: String(t.group ?? ""),
        display: t.display === true,
        label: String(t.de?.label ?? t.en?.label ?? id),
        info: String(t.de?.info ?? t.en?.info ?? ""),
        inputs: [],
      })),
  }),
  getPorts: () => [],
};

async function freshSession() {
  const { useDesignOps } = await import("@/services/designOps");
  useDesignOps().register(noopSink as any);
  const { UserStore } = await import("@/services/UserStore");
  const us = UserStore();
  vi.spyOn(us as any, "jwtVerify").mockResolvedValue(true);
  us.$patch({ token: "t", key: "k" } as any);
  const { useAgent } = await import("@/services/agent");
  return useAgent();
}

// ------------------------------------------------------- evaluation dims
// implemented-class vocabulary from the REAL nodeTypes.json
const CATALOG: Array<{ id: string; de: string; en: string; group: string }> = Object.entries(nodeTypes)
  .filter(([, t]) => t.implemented !== false)
  .map(([id, t]) => ({
    id,
    de: String(t.de?.label ?? t.en?.label ?? id),
    en: String(t.en?.label ?? t.de?.label ?? id),
    group: String(t.group ?? ""),
  }));

const DE_MARKERS = /\b(der|die|das|und|werden|kann|können|mit|für|über|nicht|ist|eine|einen|einem|knoten|daten|spalten|erzeugen|zeigt|anhängen)\b/gi;
const EN_MARKERS = /\b(the|and|each|is|are|with|for|can|will|node|nodes|data|column|columns|creates|shows|connect)\b/gi;

function languageOf(text: string): { de: number; en: number; verdict: "de" | "en" | "mixed" } {
  const de = (text.match(DE_MARKERS) ?? []).length;
  const en = (text.match(EN_MARKERS) ?? []).length;
  const verdict = de > en * 1.5 ? "de" : en > de * 1.5 ? "en" : "mixed";
  return { de, en, verdict };
}

// backticked names + known identifier shapes -> suspected node names;
// flagged when they match NO catalog classname/label (case-insensitive)
function nameSuspects(text: string): string[] {
  const cands = new Set<string>();
  for (const m of text.matchAll(/`([^`\n]{2,40})`/g)) cands.add(m[1].trim());
  const cap = /\b([A-Z][a-zA-Z]+[a-z]+)\b/g;
  for (const m of text.matchAll(cap)) {
    const w = m[0];
    // filter ordinary English/German words by keeping multi-part and
    // catalog-shaped tokens only
    if (/^[A-Z][a-z]+[A-Z][a-zA-Z]+$/.test(w) || /^load|^sel|^add|^rename|^datainfo|^geo|^df|^grp|^agg|^bag|^word|^random|^real/.test(w)) cands.add(w);
  }
  return [...cands].filter((c) => {
    const cl = c.toLowerCase();
    return !CATALOG.some((x) => x.id.toLowerCase() === cl || x.de.toLowerCase() === cl || x.en.toLowerCase() === cl) && !nodeTypes[cl];
  });
}

beforeEach(() => {
  vi.stubGlobal("fetch", relayStub);
});

describe("real-model node explanation (catalog fidelity, de+en)", () => {
  const hasModel = () => Boolean(model);
  const OUT = "/tmp/opencode/modeltest";

  function evalAnswer(text: string, lang: "de" | "en", tag: string) {
    const trimmed = String(text ?? "").trim();
    const langStat = languageOf(trimmed);
    const known = new Set<string>();
    for (const c of CATALOG) {
      if (new RegExp(`\\b${c.id.replace(/[^a-z]/gi, ".")}\\b`, "i").test(trimmed)) known.add(c.id);
      if (trimmed.toLowerCase().includes(c.de.toLowerCase()) && c.de.length > 3) known.add(`${c.id}(${c.de})`);
      if (trimmed.toLowerCase().includes(c.en.toLowerCase()) && c.en.length > 3) known.add(`${c.id}(${c.en})`);
    }
    const suspects = nameSuspects(trimmed);
    const record = {
      tag,
      langRequested: lang,
      langVerdict: langStat.verdict,
      markers: { de: langStat.de, en: langStat.en },
      distinctKnownMentions: [...known].sort(),
      knownCount: known.size,
      catalogSize: CATALOG.length,
      suspects,
      len: trimmed.length,
    };
    console.log(`\n===== ${tag} =====\n${JSON.stringify(record, null, 1)}\n--- answer (first 3500 chars) ---\n${trimmed.slice(0, 3500)}\n`);
    writeFileSync(`${OUT}/${tag}.txt`, trimmed);
    return record;
  }

  it.skipIf(!hasModel())(
    "explains the available nodes in German and English (production greet + anchor)",
    { timeout: 600000 },
    async () => {
      mkdirSync(OUT, { recursive: true });

      const agent = await freshSession();
      agent.greet("de");
      expect(agent.messages[0]?.role).toBe("assistant");

      await agent.send(
        "Welche Knoten stehen mir hier zur Verfügung und was macht jeder von ihnen? Erkläre das kurz und verständlich pro Knotengruppe.",
        "de"
      );
      const deText = String(agent.lastAssistant()?.content ?? "");
      const deRec = evalAnswer(deText, "de", `explain-${model.replace(/[^a-z0-9]/gi, "_")}-de`);

      await agent.send(
        "Now answer in English: which nodes are available and what does each of them do? Explain briefly and clearly per node group.",
        "en"
      );
      const enText = String(agent.lastAssistant()?.content ?? "");
      const enRec = evalAnswer(enText, "en", `explain-${model.replace(/[^a-z0-9]/gi, "_")}-en`);

      // contract floor asserts: both rounds must answer and stay in language
      expect(deRec.langVerdict).toBe("de");
      expect(enRec.langVerdict).toBe("en");
      expect(deText.toLowerCase()).not.toMatch(/^\[?\s*error/);
      expect(enText.toLowerCase()).not.toMatch(/^\[?\s*error/);
      // catalog fidelity floor: at least a third of the known catalog
      // vocabulary should surface in each round
      expect(deRec.knownCount).toBeGreaterThanOrEqual(Math.ceil(CATALOG.length / 3));
      expect(enRec.knownCount).toBeGreaterThanOrEqual(Math.ceil(CATALOG.length / 3));
    }
  );
});
