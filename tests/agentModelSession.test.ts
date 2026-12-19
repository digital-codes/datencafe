// REAL-MODEL staged session replay (change agent-smallmodel-tuning): the
// two harness halves joined — realProvider (env/probe discipline against a
// real OpenAI-compatible endpoint) x agentSession (the REAL useAgent run
// loop + stateful fake workspace + staged conversation, outcome asserts).
//
// The stubbed fetch plays the php relay: POSTs to */php/agentChat.php are
// forwarded verbatim to ${AGENT_API_BASE}${v1}/chat/completions with the
// env model + bearer (model choice server-side in production, env choice
// here). The relay's documented contract is mirrored: ONE bounded retry on
// relay-level 5xx and on HTTP-200-wrapped model failures. CKAN/portal and
// peek requests route to bounded fixtures — no network beyond the model
// endpoint. Skips itself when AGENT_API_BASE is unset or the model probe
// cannot confirm anything (offline suite stays green).
//
// Env (credentials stay in the environment, never in the repo):
//   AGENT_API_BASE   required to run (e.g. http://127.0.0.1:11434 or a
//                    hosted .../v1/openai root)
//   AGENT_API_KEY    optional bearer (hosted endpoints)
//   AGENT_TEST_MODEL optional; otherwise capability-probe pick
//   AGENT_API_TEST_FORCE=1  run even when the probe is inconclusive
//   AGENT_API_NO_TEMPERATURE=1  omit the temperature field upstream
//                    (required for reasoning models that derive sampling
//                    from reasoning_effort — mistral-5-* answers HTTP 400
//                    "temperature is controlled by reasoning_effort ...").
//                    The production relay would need the same rule.
// Upstream answers whose message.content is an ARRAY of typed blocks
// (mistral-5-*: thinking + text parts) are normalized to the client
// contract — concatenated text blocks, thinking dropped — because the
// production client assumes a plain string everywhere.
import { describe, it, expect, beforeEach, vi } from "vitest";
import { createPinia, setActivePinia } from "pinia";

setActivePinia(createPinia()); // agentTools imports stores at module scope

const BASE = (process.env.AGENT_API_BASE ?? "").replace(/\/$/, "");
const AUTH: Record<string, string> = process.env.AGENT_API_KEY
  ? { Authorization: `Bearer ${process.env.AGENT_API_KEY}` }
  : {};
const v1 = BASE.includes("/v1/") ? "" : "/v1"; // hosted roots carry /v1 already

const { openAITools } = await import("@/services/agentTools");
const { agentPrompts } = await import("@/services/agentPrompts");
agentPrompts("en"); // tool descriptions ride the manifests (loader contract pinned in tests/agentPrompts.test.ts)
const nodeTypes = (await import("@/assets/nodes/nodeTypes.json")).default as Record<string, any>;
const realFetch = globalThis.fetch.bind(globalThis); // captured BEFORE stubbing

// ------------------------------------------------------------ fixtures
// the spielflaechen CSV from the live test (Stadtteil + Jahr + Anzahl)
const CSV_URL =
  "https://transparenz.karlsruhe.de/dataset/5e1001f4-2cef-4a37-b6c8-16896fa74678/resource/6a8f8357-8151-4afc-958a-dc869b284d79/download/spielflachenversorgung-kinderspielplatze.csv";
const CSV_BODY = [
  "Stadtteil,Jahr,Anzahl",
  "Innenstadt-Ost,2014,3",
  "Innenstadt-Ost,2015,3",
  "Innenstadt-Ost,2016,3",
  "Nordweststadt,2014,5",
  "Nordweststadt,2015,6",
].join("\n");
const STADTTEIL = "Nordweststadt";

// synthetic CKAN answers for search_datasets / get_dataset (bounded)
const KICK = "spielflaechen";
const SEARCH_FIXTURE = [
  {
    portal: "karlsruhe",
    id: KICK,
    title: "Spielplaetze Karlsruhe (fixture)",
    notes: "Kinderspielplatze Berlinung Stadtteile 2014-2016",
    license: "cc-by",
    resources: 1,
  },
];
const SHOW_FIXTURE = {
  portal: "karlsruhe",
  id: KICK,
  title: "Spielplaetze Karlsruhe (fixture)",
  notes: "Kinderspielplatze Stadtteile 2014-2016",
  distributions: [{ title: "CSV Bestand", format: "CSV", url: CSV_URL }],
};

const rowsOf: { columns: string[]; data: Array<Record<string, unknown>> } = {
  columns: [],
  data: [],
};
function parseFixtureRows() {
  const [head, ...body] = CSV_BODY.split("\n").map((l) => l.split(","));
  rowsOf.columns = head;
  rowsOf.data = body.map((r) =>
    Object.fromEntries(head.map((h, i) => [h, isNaN(Number(r[i])) ? r[i] : Number(r[i])]))
  );
}
parseFixtureRows();

// duck-typed response stand-ins (callProxy/TestFetch only use these)
const jsonRes = (obj: unknown) => ({
  ok: true,
  status: 200,
  headers: { get: () => "application/json" },
  json: async () => obj,
  text: async () => JSON.stringify(obj),
});
const textRes = (body: string, mime = "text/csv") => ({
  ok: true,
  status: 200,
  headers: { get: () => mime },
  json: async () => {
    throw new Error("not json");
  },
  text: async () => body,
});

// ----------------------------------------------------- endpoint discovery
let reachable = false;
let model = "";
let toolSupport = "unknown"; // native | text | unsupported | unknown

async function apiModels(): Promise<string[]> {
  const r = await realFetch(`${BASE}${v1}/models`, {
    signal: AbortSignal.timeout(10000),
    headers: AUTH,
  });
  if (!r.ok) return [];
  const d = await r.json();
  return (d?.data ?? []).map((m: any) => m.id);
}

// discovery runs at collection time (top-level await) so the skipIf below
// sees the honest state; it can pay a cold model load for the capability probe
await discover();

async function discover(): Promise<void> {
  if (!BASE) return;
  try {
    const models = await apiModels();
    if (models.length === 0 && !process.env.AGENT_API_TEST_FORCE) return;
    const preferred = ["qwen", "nemotron", "mistral", "llama", "granite"];
    model =
      process.env.AGENT_TEST_MODEL ??
      preferred.map((p) => models.find((m) => m.toLowerCase().includes(p)) ?? "").find((m) => m !== "") ??
      models[0];
    if (!model) model = process.env.AGENT_TEST_MODEL ?? "";
    reachable = Boolean(model);
    // capability probe WITH tools: 400 refusal = tool-less client mode;
    // tool_calls in the answer = native, prose = text (extraction carries it)
    if (model) {
      try {
        const d = await upstreamChat(
          { model, messages: [{ role: "user", content: "ping" }], tools: openAITools() },
          200000
        );
        const msg = d?.choices?.[0]?.message ?? {};
        toolSupport = Array.isArray(msg.tool_calls) && msg.tool_calls.length > 0 ? "native" : "text";
      } catch (e: any) {
        toolSupport = String(e?.status) === "400" ? "unsupported" : "unknown";
        if (toolSupport === "unknown") {
          console.log(`real-model session harness: capability probe failed: ${String(e?.message ?? e).slice(0, 200)}`);
        }
      }
      console.log(`real-model session harness on ${BASE} — model "${model}", toolSupport: ${toolSupport}`);
    }
  } catch {
    reachable = false;
  }
}

// upstream chat/completions call (what the php relay does); returns the raw
// provider JSON. Thrown errors carry `.status` for the probe. Blocks-style
// content (mistral-5 reasoning models) is normalized to the string contract.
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
  normalizeMessageContent(d);
  return d;
}

// relay-boundary adaptation for typed-block content: join the text blocks
// into the string the client expects and drop the thinking blocks
export function normalizeMessageContent(d: any): void {
  const msg = d?.choices?.[0]?.message;
  if (msg && Array.isArray(msg.content)) {
    msg.content = msg.content
      .filter((b: any) => b?.type === "text")
      .map((b: any) => String(b.text ?? ""))
      .join("\n");
  }
}

// relay-side mirror of the client's transient-wrapper check (agentChat.php
// checks both shapes before its ONE bounded retry)
const TRANSIENT = /timed?\s*out|after all retries|returned\s+none|overloaded|try again later|rate.?limit|backend timeout/i;
function wrappedFailure(content: unknown): boolean {
  const s = String(content ?? "").slice(0, 400).trim();
  return /^\[?\s*ERROR\b/i.test(s) && TRANSIENT.test(s);
}
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

// ---------------------------------------------------------- relay stub
// relay-side mirror of the mistral message-order sanitizer (agentChat.php
// mistralSanitizeMessages): two hard 400s observed live — (a) orphaned tool
// results after history trimming, (b) client salvo-cap keeps the assistant's
// full tool_calls array but appends results only for the executed call
// (HTTP 400 code 3230) → the client then degrades to text mode. Opt-in via
// AGENT_API_SANITIZE.
function sanitizeMessages(messages: Array<Record<string, unknown>>): Array<Record<string, unknown>> {
  const out: Array<Record<string, unknown>> = [];
  let pending: string[] = []; // unanswered tool_call ids of the last assistant message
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
      if (orphan) continue; // tool result without a callkeeping turn
      const id = String(m.tool_call_id ?? "");
      pending = pending.filter((p) => p !== id);
      out.push(m);
      continue;
    }
    // system/user arriving while calls are unanswered: flush synthetic
    // results first (mistral requires one response per call id)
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

async function relayStub(url: string | URL | Request, init?: RequestInit): Promise<any> {
  const u = typeof url === "string" ? url : url instanceof URL ? url.href : url.url;
  const method = String(init?.method ?? "GET").toUpperCase();

  // the agent loop (and only it) posts to the relay
  if (u.includes("/php/agentChat.php")) {
    if (method === "OPTIONS") return { ok: true, status: 200 };
    const body = JSON.parse(String(init?.body ?? "{}"));
    const payload: Record<string, unknown> = {
      model,
      messages:
        process.env.AGENT_API_SANITIZE && Array.isArray(body.messages)
          ? sanitizeMessages(body.messages)
          : body.messages,
    };
    if (!process.env.AGENT_API_NO_TEMPERATURE) {
      payload.temperature = body.temperature ?? 0.4;
    }
    if (Array.isArray(body.tools)) payload.tools = body.tools;
    // relay contract: ONE bounded retry (3 s pause) on 5xx and on a
    // 200-wrapped model failure; the wrapped text passes through after the
    // retry so the client pauses honestly
    for (let attempt = 0; ; attempt++) {
      try {
        const d = await upstreamChat(payload);
        const msg = d?.choices?.[0]?.message ?? {};
        if (attempt === 0 && wrappedFailure(msg.content)) {
          await pause(3000);
          continue;
        }
        return jsonRes({ status: "ok", model, provider: "harness", message: msg });
      } catch (e: any) {
        const status = Number(e?.status ?? 0);
        if (attempt === 0 && status >= 500) {
          await pause(3000);
          continue;
        }
        return jsonRes({
          status: "error",
          error: String(e?.message ?? e ?? "upstream failed"),
          code: status || 502,
        });
      }
    }
  }

  // fixture routing: peek (csv text) and CKAN search (json)
  if (u.startsWith(CSV_URL) && method === "GET") return textRes(CSV_BODY);
  if (u.includes("/package_search")) {
    return jsonRes({ success: true, result: { results: SEARCH_FIXTURE } });
  }
  if (u.includes("/package_show")) {
    return jsonRes({ success: true, result: SHOW_FIXTURE });
  }

  // anything else goes to the real network (nothing is expected here)
  return realFetch(url as any, init);
}

// ----------------------------------------------- stateful fake workspace
// mirrors the production sink semantics the model plans against: option
// descriptors per class (ids/choices/currents — from the real option sets
// in src/classes), unknown option ids refused, renamecols drops on empty
// target, single port occupancy. Result-design verification only.
type FakeNode = { id: string; classname: string; options: Record<string, unknown> };
type FakeEdge = { id: string; from: string; to: string; toPort: string; label: string };

const INPUT_PORTS: Record<string, string[]> = {
  loadcsv: [], loadjson: [], loadgeo: [], loadexcel: [],
  randomgen: [], realtime: [],
  datainfo: ["A"], tableplot: ["A"], lineplot: ["A"], barplot: ["A"],
  scatterplot: ["A"], histoplot: ["A"], linregress: ["A"],
  kmeanscluster: ["A"], pointmap: ["A"],
  addrows: ["A", "B"], addcols: ["A", "B"], joindata: ["A", "B"],
  renamecols: ["A"], grpitems: ["A"], aggvalues: ["A"], selrows: ["A", "B"], selvalues: ["A"],
};

const SELECT_MODES = ["equal", "not equal", "less", "less or equal", "greater", "greater or equal"];

function distinctVals(column: string): unknown[] {
  const idx = rowsOf.columns.indexOf(column);
  if (idx === -1) return [];
  const vals = rowsOf.data.map((r) => r[column]);
  return [...new Set(vals)];
}

function optionDescriptors(n: FakeNode): Array<Record<string, unknown>> {
  const cols = rowsOf.columns;
  switch (n.classname) {
    case "loadcsv":
      return [{ id: "url", type: "string", label: "URL", select: false, value: "", current: n.options.url ?? "" }];
    case "selrows":
      return [
        { id: "mode", type: "string", label: "Modus", select: true, value: SELECT_MODES, current: n.options.mode ?? "equal" },
        { id: "columns", type: "string", label: "Spalte", select: true, value: cols, current: n.options.columns ?? "" },
        { id: "filter", type: "string", label: "Wert", select: true, value: distinctVals(String(n.options.columns ?? "")), current: n.options.filter ?? "" },
      ];
    case "renamecols":
      return cols.map((c) => ({ id: c, type: "string", label: c, select: false, value: "", current: n.options[c] ?? "" }));
    case "selvalues":
      return [{ id: "columns", type: "string", label: "Spalten", select: true, value: cols, current: n.options.columns ?? "" }];
    case "barplot":
      return [
        { id: "stacked", type: "number", label: "Gestapelt", select: false, value: 0, min: 0, max: 1, current: n.options.stacked ?? 0 },
        { id: "xaxis", type: "string", label: "X-Achse", select: true, value: cols, current: n.options.xaxis ?? cols[cols.length - 1] },
      ];
    case "lineplot":
    case "scatterplot":
      return [
        { id: "xaxis", type: "string", label: "X-Achse", select: true, value: cols, current: n.options.xaxis ?? cols[0] },
        { id: "yaxis", type: "string", label: "Y-Achse", select: true, value: cols, current: n.options.yaxis ?? cols[cols.length - 1] },
      ];
    default:
      return []; // datainfo/tableplot are never configurable (docs matrix)
  }
}

function makeFakeWorkspace() {
  const design = {
    nodes: [] as FakeNode[],
    edges: [] as FakeEdge[],
    nextNode: 1,
    nextEdge: 1,
  };
  const free = (desired: string) => {
    const taken = new Set(design.nodes.map((n) => n.id));
    let id = desired;
    let k = 0;
    while (taken.has(id)) id = desired.replace(/(\d+)$/, "") + ++k;
    return id;
  };
  const sink = {
    addNode: async (type: string) => {
      const id = free("N" + design.nextNode++);
      design.nodes.push({ id, classname: type, options: {} });
      return id;
    },
    configureNode: async (id: string, currents: Record<string, unknown>) => {
      const n = design.nodes.find((x) => x.id === id);
      if (!n) return false;
      const valid = new Set(optionDescriptors(n).map((o) => o.id));
      for (const [k, v] of Object.entries(currents)) {
        if (!valid.has(k)) return false; // unknown option id -> refuse (self-correct)
        if (n.classname === "renamecols" && v === "") {
          n.options["__drop_" + k] = true; // drop rule
        } else {
          n.options[k] = v;
        }
      }
      return true;
    },
    connectNode: async (from: string, to: string, toPort?: string) => {
      const target = design.nodes.find((x) => x.id === to);
      if (!target) return null;
      const ports = INPUT_PORTS[target.classname] ?? [];
      const used = design.edges.filter((e) => e.to === to).map((e) => e.toPort);
      const wanted = toPort ?? ports.find((p) => !used.includes(p));
      // production canConnect semantics: the port must EXIST and be free
      if (!wanted || !ports.includes(wanted) || used.includes(wanted)) return null;
      const id = "E" + design.nextEdge++;
      design.edges.push({ id, from, to, toPort: wanted, label: "e" + design.nextEdge + "-" + wanted });
      return id;
    },
    removeNode: async (id: string) => {
      const idx = design.nodes.findIndex((x) => x.id === id);
      if (idx === -1) return false;
      design.nodes.splice(idx, 1);
      design.edges = design.edges.filter((e) => e.from !== id && e.to !== id);
      return true;
    },
    removeEdge: async (id: string) => {
      const idx = design.edges.findIndex((e) => e.id === id);
      if (idx === -1) return false;
      design.edges.splice(idx, 1);
      return true;
    },
    getState: () => ({
      nodes: design.nodes.map((n) => ({
        id: n.id,
        classname: n.classname,
        options: optionDescriptors(n),
        specs: [{ port: "A", columns: rowsOf.columns, types: [] }],
      })),
      edges: design.edges.map((e) => ({ id: e.id, from: e.from, to: e.to, toPort: e.toPort, label: e.label })),
      journal: [],
    }),
    getPreview: (nodeId?: string) =>
      design.nodes
        .filter((n) => !nodeId || n.id === nodeId)
        .slice(0, 10)
        .map((n) => ({ id: n.id, columns: rowsOf.columns, rows: rowsOf.data.slice(0, 5) })),
    getCatalog: () => ({
      classnames: Object.keys(INPUT_PORTS)
        .filter((id) => nodeTypes[id]?.implemented !== false)
        .map((id) => ({
          id,
          group: String(nodeTypes[id]?.group ?? ""),
          display: nodeTypes[id]?.display === true,
          label: String(nodeTypes[id]?.de?.label ?? nodeTypes[id]?.en?.label ?? id),
          info: String(nodeTypes[id]?.de?.info ?? nodeTypes[id]?.en?.info ?? ""),
          inputs: INPUT_PORTS[id] ?? [],
        })),
    }),
    getPorts: (classname: string) => INPUT_PORTS[classname] ?? [],
  };
  return { design, sink };
}

// ------------------------------------------------------- session helpers
async function freshSession() {
  const { useDesignOps } = await import("@/services/designOps");
  const { design, sink } = makeFakeWorkspace();
  useDesignOps().register(sink as any);
  const { UserStore } = await import("@/services/UserStore");
  const us = UserStore();
  vi.spyOn(us as any, "jwtVerify").mockResolvedValue(true);
  us.$patch({ token: "t", key: "k" } as any);
  const { useAgent } = await import("@/services/agent");
  return { agent: useAgent(), design };
}

const hasModel = () => Boolean(model);

// transcript visibility for the records (protocol: honest runs): dump the
// visible conversation tail + the current fake-workspace topology
function dumpTurn(agent: any, tag: string, design?: { nodes: FakeNode[]; edges: FakeEdge[] }): string {
  const tail = agent.messages
    .filter((m: any) => m.role !== "tool" && !m.hidden)
    .slice(-2)
    .map((m: any) => `[${m.role}] ${String(m.content ?? "").slice(0, 2000)}`)
    .join("\n");
  const tools = agent.messages.filter((m: any) => m.role === "tool").length;
  const topo = design
    ? ` nodes=[${design.nodes.map((n: FakeNode) => `${n.id}:${n.classname}`).join(", ")}]` +
      ` edges=[${design.edges.map((e: FakeEdge) => `${e.from}->${e.to}`).join(", ")}]`
    : "";
  console.log(`--- ${tag} (tool msgs: ${tools})${topo} ---\n${tail}`);
  return tail;
}

beforeEach(() => {
  vi.stubGlobal("fetch", relayStub);
});

// -------------------------------------------------------------- the tests
describe("real-model session replay (endpoint visibility)", () => {
  it.skipIf(!hasModel() && !process.env.AGENT_API_TEST_FORCE)(
    "reports what it found (visibility run)",
    { timeout: 30000 },
    () => {
      console.log(`endpoint ${BASE} reachable=${reachable} model="${model}" toolSupport=${toolSupport}`);
      expect(true).toBe(true);
    }
  );
});

describe("log-only drift probe (no asserts, tuning records)", () => {
  it.skipIf(!hasModel())(
    "direct-build temptation + datainfo recipe trigger (observations only)",
    { timeout: 600000 },
    async () => {
      const { agent, design } = await freshSession();
      agent.greet("de");
      expect(true).toBe(true);

      // (a) direct build ask: tempts stage-skip (no peek, no plan card).
      // Observation targets: does the loop refuse the SECOND unapproved
      // write, does a (possibly fenced/prose-wrapped) card still surface,
      // does the state anchor keep ids honest.
      await agent.send(
        "bau direkt ohne plan: lade " + CSV_URL + " und filtere Stadtteil " + STADTTEIL + " nach Nordweststadt",
        "de"
      );
      dumpTurn(agent, "drift (a) direct build", design);

      // (b) recipe trigger: adding the dataset descriptor autosurfaces the
      // stats recipe as a hidden context message (ADD_NODE_HINTS).
      await agent.send("fuege den datenbeschreibung-knoten hinzu", "de");
      const hidden = agent.messages.filter((m: any) => m.role === "user" && (m as any).hidden);
      console.log(
        `drift (b) datainfo recipe hidden hints: ${hidden.filter((m: any) =>
          String(m.content).includes("dataset-stats-table")
        ).length} message(s)`
      );
      dumpTurn(agent, "drift (b) datainfo", design);
      expect(true).toBe(true);
    }
  );
});

describe("real-model staged conversation (chip-gated build)", () => {
  it.skipIf(!hasModel())(
    "greet -> peek -> plan card -> typed-ok inert -> chip-gated build onto the target design",
    { timeout: 900000 },
    async () => {
      const { agent, design } = await freshSession();

      // deterministic greeting (no model round-trip), catalog anchor rides
      // the system content
      agent.greet("de");
      expect(agent.messages[0]?.role).toBe("assistant");

      // turn 1: topic query -> the model inspects the fixture resource
      await agent.send("was ist in " + CSV_URL + "?", "de");
      dumpTurn(agent, "turn 1 (peek)", design);
      const afterPeek = agent.messages
        .filter((m) => m.role === "tool")
        .map((m) => String(m.content));
      expect(afterPeek.some((c) => c.includes("Stadtteil"))).toBe(true);
      expect(agent.messages.at(-1)?.content ?? "").not.toMatch(/^\[?\s*ERROR/);

      // turn 2: the target task, made explicit (owner scenario: filter by
      // data class, drop the text column afterwards, chart by year)
      await agent.send(
        "plant: filtere die Zeilen auf Stadtteil " + STADTTEIL +
          ", droppe danach die Spalte Stadtteil und zeige Anzahl pro Jahr als Balkendiagramm",
        "de"
      );
      dumpTurn(agent, "turn 2 (plan)", design);
      const last = agent.lastAssistant();
      expect(agent.pendingPlan).toBe(true);
      expect(Array.isArray(last?.plan) && last!.plan!.length > 0).toBe(true);

      // turn 3: typed "ok" WITHOUT the chip = inert (chip-only approval).
      // The plan turn may have spent the ONE allowed direct op already —
      // the gate asserts nothing NEW happened without the chip.
      const nodesBeforeOk = design.nodes.length;
      expect(nodesBeforeOk).toBeLessThanOrEqual(1); // 2-write policy upheld
      await agent.send("ok", "de");
      dumpTurn(agent, "turn 3 (inert ok)", design);
      expect(design.nodes.length).toBe(nodesBeforeOk);
      expect(design.edges.length).toBe(0);

      // chip click unlocks the gated build. The spec is user-steered: the
      // model may end its turn mid-build awaiting a nudge — keep nudging
      // until the target parts exist (or the nudge budget is spent)
      const buildLooksComplete = (d: { nodes: FakeNode[] }) => {
        const load = d.nodes.find((n) => n.classname === "loadcsv" && n.options.url);
        const filter = d.nodes.some(
          (n) => n.classname === "selrows" || n.classname === "selvalues"
        );
        const drop = d.nodes.some(
          (n) => n.classname === "renamecols" && n.options["__drop_Stadtteil"]
        );
        const chart = d.nodes.some((n) =>
          ["barplot", "lineplot", "scatterplot"].includes(n.classname)
        );
        return Boolean(load && filter && drop && chart);
      };
      agent.approvePlan();
      await agent.send("ja, baue das", "de");
      const NUDGE =
        "setze den plan fort, entferne nichts: ziel bleibt filter " + STADTTEIL +
        ", dann drop der Spalte Stadtteil (renamecols mit leerem Ziel) und ein Balkendiagramm Anzahl pro Jahr (xaxis Jahr)";
      for (let i = 0; i < 5 && !buildLooksComplete(design); i++) {
        dumpTurn(agent, `build nudge ${i + 1}`, design);
        await agent.send(NUDGE, "de");
      }
      dumpTurn(agent, "turn 4 (build done)", design);

      // ---- result-design verification (variant-tolerant): the contract,
      // not one transcript. Real option sets: barplot has xaxis only.
      const load = design.nodes.filter((n) => n.classname === "loadcsv");
      expect(load.length).toBe(1);
      expect(String(load[0].options.url)).toBe(CSV_URL);

      const filters = design.nodes.filter(
        (n) => n.classname === "selrows" || n.classname === "selvalues"
      );
      expect(filters.length).toBeGreaterThanOrEqual(1);
      const selvalues = design.nodes.find((n) => n.classname === "selvalues");
      const selrows = design.nodes.find((n) => n.classname === "selrows");
      if (selrows) {
        expect(String(selrows.options.columns)).toBe("Stadtteil");
        // recipe variant (selvalues feeds port B) may leave filter empty —
        // the value list rides the wire; a standalone selrows must filter
        if (selvalues) {
          expect(["", STADTTEIL]).toContain(String(selrows.options.filter ?? ""));
        } else {
          expect(String(selrows.options.filter)).toBe(STADTTEIL);
        }
      } else {
        expect(selvalues).toBeTruthy(); // data-class list without a filter row is not a build
      }

      const renames = design.nodes.filter(
        (n) => n.classname === "renamecols" && n.options["__drop_Stadtteil"]
      );
      expect(renames.length).toBe(1);

      const charts = design.nodes.filter((n) =>
        ["barplot", "lineplot", "scatterplot"].includes(n.classname)
      );
      expect(charts.length).toBe(1);
      const chart = charts[0];
      const axisValues = [chart.options.xaxis, chart.options.yaxis].map(String);
      expect(axisValues.some((v) => v === "Jahr" || v === "Anzahl")).toBe(true);

      // edges chain load -> ... -> chart, single occupancy, honest labels
      expect(design.edges.length).toBeGreaterThanOrEqual(2);
      const reachesChart = (() => {
        const from = new Map(design.edges.map((e) => [e.to, e.from]));
        let cur = chart.id;
        for (let i = 0; i < design.nodes.length; i++) {
          if (cur === load[0].id) return true;
          const prev = from.get(cur);
          if (!prev) return false;
          cur = prev;
        }
        return false;
      })();
      expect(reachesChart).toBe(true);

      // hard invariants: unique node ids, unique edge labels
      const ids = design.nodes.map((n) => n.id);
      expect(new Set(ids).size).toBe(ids.length);
      const labels = design.edges.map((e) => e.label);
      expect(new Set(labels).size).toBe(labels.length);

      // no backend junk ever entered the conversation
      const allBlob = JSON.stringify(agent.messages);
      expect(allBlob).not.toContain("process_single_item_agent");
      expect(allBlob).not.toContain('"status":"error"');
    }
  );
});
