import { CATALOG_ANCHOR_CAP, DATASET_NOTES_CUT, MISC_BACKEND_FAILURE_PEEK, MISC_PLAN_DETAIL_CUT, RUN_LOOP_CONSECUTIVE_TOOL_ERROR_CAP, RUN_LOOP_HISTORY_WINDOW_PAD, RUN_LOOP_STATE_ANCHOR_SLICE } from "@/services/generatedConstants";
// assistant chat/loop service (phase 08): typed message store + the
// client-side tool loop over the stateless proxy.
//
// - messages go out as a full array (system + trimmed history), the proxy
//   holds keys/tiers and echoes; conversation continuity is client-side
// - native tool-calling when the backend supports it; otherwise the
//   strict-JSON action fallback (one validated action per turn, one repair
//   round on malformed JSON)
// - write gates: write tools run only when the user approved a plan card
//   or no plan is pending (single direct ops, spec "single-step direct")
// - caps from the prompts JSON config, graceful stop

import { defineStore } from "pinia";
import {
  datasetResourceLines,
  executeTool,
  extractToolCalls,
  getRecipeById,
  getStateForModel,
  getTools,
  openAITools,
  resetReadBudget,
  setDiscoveryLock,
  type DatasetResource,
  type DiscoveryLockBridge,
  type ExtractedCall,
  type ToolContext,
} from "@/services/agentTools";
import { agentPrompts, type AgentPrompts } from "@/services/agentPrompts";
import { capLog, setCapDebug, setCapSink, capResetRun, capSuppressedRepeats, capSuppressedSites } from "@/services/capDebug";
import { useJournal } from "@/services/journal";
import { useDesignOps, catalogLine, designFingerprint, type DesignState } from "@/services/designOps";
import { searchFilters } from "@/services/searchFilters";
import { clearAll as clearStandaloneSelection } from "@/services/standaloneSearch";
import { noteUrl, extractUrls } from "@/services/urlProvenance";
import { DEVPROXY } from "@/services/GlobalDefs";

// provenance: http(s) URLs a USER pasted in the chat are first-class loader
// sources (the gate exempts them). Assistant and tool messages are never
// sourced — the model must not whitewash its own fabricated urls.
function noteUserUrls(text: string): void {
  for (const u of extractUrls(text)) noteUrl(u, "user");
}

// transient backend failures: the MODEL side timed out or returned empty
// after its own retries (hosted serverless functions, e.g. 90 s caps) — the
// relay is fine, so surface an honest busy-pause instead of burning the
// step budget (tools-flip retry) or blaming the server
function isTransientBackendError(err: string): boolean {
  return /timed?\s*out|after all retries|returned\s+none|overloaded|try again later|rate.?limit|backend timeout/i.test(err);
}

// the provider sometimes answers HTTP 200 with the failure AS the model
// message ("[ERROR: Agent failed (… timed out …), API failed (… None after
// all retries)]") — catch that wrapper before it pollutes the history
function backendFailureInMessage(content: unknown): boolean {
  const s = String(content ?? "").slice(0, MISC_BACKEND_FAILURE_PEEK).trim();
  return /^\[?\s*ERROR\b/i.test(s) && isTransientBackendError(s);
}

// coverage pin (fix-dataset-coverage-gaps + numeric-page envelope): the pin
// keeps the FULL resource list — a same-title get_dataset answer (e.g. a
// later count page) UNIONS into it instead of shrinking the contract
function mergeDatasetCoverage(
  state: { title: string; urls: string[]; dist: DatasetResource[] } | null,
  title: string,
  dist: DatasetResource[]
): { title: string; urls: string[]; dist: DatasetResource[] } | null {
  const urls = dist.map((d) => d.url).filter((u) => u !== "");
  if (urls.length === 0) return state;
  if (state && state.title === title) {
    const seen = new Set(state.urls);
    return {
      title: state.title,
      urls: [...state.urls, ...urls.filter((u) => !seen.has(u))],
      dist: [...state.dist, ...dist.filter((d) => d.url !== "" && !seen.has(d.url))],
    };
  }
  return { title, urls, dist };
}

// refusal markers from agentTools translates into the shared wording
// family (add-dataset-discovery-lock + contract cache): both run paths
// surface the SAME texts for the same refusals
function translateToolError(prompt: AgentPrompts, err: string): string {
  const lockRefusal = /^discoveryLocked(?:Foreign)?:(.*)$/.exec(err);
  if (lockRefusal) {
    return String(prompt.texts.discoveryLocked ?? err).replace(
      "{dataset}",
      lockRefusal[1] || ""
    );
  }
  const contractRefusal = /^contractRefused:(.+)$/.exec(err);
  if (contractRefusal) {
    return String(prompt.texts.contractReady ?? err).replace("{class}", contractRefusal[1]);
  }
  return err;
}

// discovery-lock unlock phrases (add-dataset-discovery-lock): a user
// instruction to search again clears the lock at run start. Deterministic
// de/en wording; the card seed + pane discard are the primary paths.
function reSearchInstruction(text: string): boolean {
  return /\b(suche neu|suche einen anderen|anderen datensatz|anderes daten-set|neue suche|neuer datensatz|search again|different dataset|new search|another dataset)\b/i.test(
    text
  );
}

// write tools change the design structure — the next chat request then
// carries a debugStatus dump (nodes/edges/configs; no data rows) for the
// optional server-side debug log (config.ini [DEBUG])
const WRITE_TOOLS = new Set(["addNode", "configureNode", "connectNode", "removeNode", "removeEdge"]);

// live-search trace suffix (add-genesis-live-search): search results
// carrying a live marker (e.g. search:"genesis-live") badge the chip with
// the bounded hit count, so the trace makes the scope change visible
function traceLiveSuffix(label: string, result: unknown): string {
  const shape = (result as Record<string, unknown>) ?? {};
  const rows = (Array.isArray(shape.results) ? shape.results : result) as unknown;
  const n = Array.isArray(rows)
    ? (rows as Array<Record<string, unknown>>).filter((r) =>
        String((r ?? {})["search"] ?? "").endsWith("live")
      ).length
    : 0;
  return n > 0 ? `${label} (${n} live)` : label;
}

// tool payload bounds (improve-agent-mistral-loop-english-prompts): tool
// results are bounded by COUNTS (page size, row count, catalog line cap) —
// a result is never truncated mid-text; the conversation as a whole stays
// bounded by the configured budget and the server-side message cap

// deterministic reads whose identical repeat adds nothing new (writes in
// between change their results — the guard resets on every write)
const REPEAT_GUARDED_READS = new Set(["getCatalog", "getState", "getPreview"]);

// recipe auto-surfacing (owner live test: the datainfo recipe existed but
// the model never CALLED list_recipes): adding a trigger node pushes the
// matching recipe's steps as a hidden context message
const ADD_NODE_HINTS: Record<string, string> = {
  datainfo: "dataset-stats-table", // datainfo without a table stays invisible
};
function recipeHintMessage(type: string): string | null {
  const rid = ADD_NODE_HINTS[type];
  if (!rid) return null;
  const r = getRecipeById(rid);
  if (!r) return null;
  return `[recipe ${rid} applies to ${type}] ${r.goal} Steps: ${r.steps.join(" | ")} Notes: ${r.notes}`;
}

// pure repeat-guard step for the run loops: updates the guard state and
// decides whether the call may execute (exported for tests)
export function repeatGuard(
  state: { lastSig: string; count: number },
  sig: string,
  isWrite: boolean
): { skip: boolean; error?: string } {
  if (isWrite) {
    state.lastSig = "";
    state.count = 0;
    return { skip: false };
  }
  if (sig !== state.lastSig) {
    state.lastSig = sig;
    state.count = 1;
    return { skip: false };
  }
  state.count++;
  if (state.count > RUN_LOOP_CONSECUTIVE_TOOL_ERROR_CAP) {
    return {
      skip: true,
      error:
        `repeated identical call (#${state.count}) — the previous result stands; act on it or finish your turn`,
    };
  }
  return { skip: false };
}

export type AgentRole = "user" | "assistant" | "system" | "tool";

// pure write-progress guard (change add-agent-loop-guard): a write that
// leaves the design fingerprint unchanged counts as no-op; past the limit
// further writes are refused before executing, and a fingerprint that
// re-appears after intermediate states (A->B->A oscillation) is a cycle —
// the run stops honestly. Exported for tests. State objects mutate in
// place, matching repeatGuard's style.

export interface LoopGuardState {
  noopWrites: number;
  cycles: number;
  memory: string[]; // recent changed fingerprints (bounded, oldest first)
}

export function writeGate(
  g: LoopGuardState,
  limits: { maxNoProgressWrites: number }
): { allow: boolean; error?: string } {
  if (g.noopWrites >= limits.maxNoProgressWrites) {
    return {
      allow: false,
      error:
        "repeated writes do not change the design — read getState, act on its state or finish your turn",
    };
  }
  return { allow: true };
}

export function progressStep(
  g: LoopGuardState,
  before: string,
  after: string,
  limits: { maxStateCycles: number; memoryCap?: number }
): { changed: boolean; noProgress: boolean; cycle: boolean } {
  const cap = limits.memoryCap ?? 8;
  if (before !== after) {
    // real change: reset the no-op counter, remember the fingerprint
    g.noopWrites = 0;
    if (g.memory.length === 0) g.memory.push(before); // pre-run state counts as visited
    const seen = g.memory.includes(after);
    const idx = g.memory.indexOf(after);
    if (idx !== -1) g.memory.splice(idx, 1);
    g.memory.push(after);
    if (g.memory.length > cap) g.memory.shift();
    if (seen) {
      // A->...->A oscillation
      g.cycles++;
      if (g.cycles >= limits.maxStateCycles) {
        return { changed: true, noProgress: false, cycle: true };
      }
    }
    return { changed: true, noProgress: false, cycle: false };
  }
  g.noopWrites++;
  return { changed: false, noProgress: true, cycle: false };
}

export interface DatasetCard {
  title: string;
  notes?: string;
  license?: string;
  format?: string;
  portal?: string;
  id?: string;
  recommended?: boolean;
  reason?: string;
  // facet metadata (add-faceted-dataset-search): the model fills these from
  // the search/related tool results (prompts.cards.datasetCard teaches the
  // shape); all optional, absent on older envelopes
  location?: string;
  datasetId?: string;
  dupCount?: number;
  related?: string;
  relatedScore?: number;
  // client-side grouping output: sibling resources of ONE dataset merged
  // into the primary card's variants (format list; see groupDatasetCards)
  variants?: string[];
  variantCount?: number;
}

// chat cards group per CKAN dataset (one card per package — agent.log
// evidence 2026-12-15: "Points of Interest - Schulen" rendered three times):
// consecutive cards sharing datasetId merge into the FIRST card's position;
// their formats/ids surface in `variants`, recommendation of the batch wins.
// Cards without datasetId pass through untouched (small models that skip the
// field keep working).
export function groupDatasetCards(cards: DatasetCard[]): DatasetCard[] {
  const out: DatasetCard[] = [];
  for (const c of cards) {
    const last = out[out.length - 1];
    if (
      c.datasetId &&
      last?.datasetId &&
      last.datasetId === c.datasetId &&
      last.related === c.related
    ) {
      last.variants = [
        ...(last.variants ?? [last.format ?? last.id ?? ""]),
        c.format ?? c.id ?? "",
      ].filter(Boolean);
      last.variantCount = (last.variantCount ?? 1) + 1;
      // copy-hint and reason survive the merge; recommendation keeps the
      // first card (the batch order is the tool's ranking)
      continue;
    }
    out.push({ ...c });
  }
  return out;
}

export interface PlanStep {
  n: number;
  // legacy prose cards carry `action` + `detail` — the deterministic
  // executor refuses them at validation
  action?: string;
  detail?: string;
  // structured steps (add-deterministic-plan-execution): ONE validated
  // write-tool call with schema-shaped arguments
  tool?: string;
  arguments?: Record<string, unknown>;
  prose?: boolean;
}

export interface TraceEntry {
  tool: string;
  label: string;
  detail: string;
  ok: boolean;
  at: number;
}

export interface ChatMessage {
  id: number;
  role: AgentRole;
  content: string;
  hidden?: boolean; // wire-only feedback (repair complaints) — never displayed
  // typed payloads the pane renders as cards/chips
  cards?: DatasetCard[];
  plan?: PlanStep[];
  // dataset selection card (add-dataset-discovery-lock): discovery-only,
  // never gates writes — the lock chip stores it as the run contract
  selection?: DatasetSelection;
  trace?: TraceEntry[];
  toolCallId?: string;
  toolName?: string;
  // display-only cap alert (capDebug): visible in the pane, NEVER on the
  // model wire (the live 2026-12-21 finding: [cap] notes on the wire fed
  // the model's injection-style confusion)
  capNote?: boolean;
  at: number;
}

// the discovery acceptance payload (add-dataset-discovery-lock): ONE
// dataset + its resources as resource-shaped entries (title/format/url)
export interface DatasetSelection {
  id: string;
  portal: string;
  title: string;
  resources: DatasetResource[];
}

// the dataset entry of a shared selection (decouple-agent-and-search):
// ONE dataset of the lock with its own cached get_dataset-shaped envelope
export interface DatasetLockEntry {
  id: string;
  portal: string;
  title: string;
  urls: string[];
  dist: DatasetResource[];
  envelope: Record<string, unknown>;
}

// the stored run contract after the user locked a selection card
export interface DatasetLock {
  id: string;
  portal: string;
  title: string;
  urls: string[];
  dist: DatasetResource[];
  // rebuilt get_dataset-shaped envelope served back on locked detail
  // reads (cached, byte-stable, survives history eviction)
  envelope: Record<string, unknown>;
  // v2 (decouple-agent-and-search): the whole selection, one entry per
  // dataset — get_dataset serves ANY entry; urls/dist are the flattened
  // union. A single locked dataset = a 1-entry list (legacy shape kept).
  entries: DatasetLockEntry[];
}

export type ProxyState = "unknown" | "up" | "down" | "degraded";

// rough context budget estimate (~4 chars per token, generous rounding)
const estimateTokens = (messages: unknown[]): number =>
  Math.ceil(JSON.stringify(messages).length / 4);

// the agent proxy lives same-origin in deployment; the vite dev-server case
// falls back to the phase-05 DEVPROXY host (client-side decision, see
// docs/agent-assistant.md "Serving the /php endpoints")
function proxyBase(): string {
  return window.location.hostname.includes("localhost") ? DEVPROXY : "";
}

async function callProxy(
  body: Record<string, unknown>,
  signal?: AbortSignal
): Promise<{ status: "ok"; message: any; model: string; provider: string } | { status: "error"; error: string; code?: number }> {
  const { UserStore } = await import("@/services/UserStore");
  const { DEVPROXY } = await import("@/services/GlobalDefs");
  const userStore = UserStore();
  if (!userStore.exists()) {
    return { status: "error", error: "not logged in", code: 401 };
  }
  const token = await userStore.getToken();
  const base = proxyBase();
  try {
    const r = await fetch(`${base}/php/agentChat.php`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(body),
      signal,
    });
    const data = await r.json().catch(() => ({ status: "error", error: `HTTP ${r.status}` }));
    if (data.status !== "ok") {
      // relay-side caps surface as errors — report them with the limit
      // text while cap-debug is on (owner: alert always when clipped)
      const err = String(data.error ?? "");
      if (/exceeds size cap|Invalid (messages|tools) array|Conversation exceeds/i.test(err)) {
        capLog("public/php/agentChat.php limits (HTTP 4xx cap)", { error: err });
      }
      return { status: "error", error: String(data.error ?? `HTTP ${r.status}`), code: r.status };
    }
    return data as { status: "ok"; message: any; model: string; provider: string };
  } catch (e) {
    return { status: "error", error: "proxy unreachable", code: 0 };
  }
}

// prose-tolerant JSON candidate: after fence stripping, weak models may
// still add a text line before/atop the bare object ("Hier ist der Plan:
// {"reply":...}") — take the first "{" to the matching last "}" and let the
// caller's JSON.parse decide (harness record 2026-12-13)
export function extractJsonCandidate(content: string): string {
  const s = content.trim();
  if (s.startsWith("{")) return s;
  const i = s.indexOf("{");
  const j = s.lastIndexOf("}");
  return i !== -1 && j > i ? s.slice(i, j + 1) : s;
}

// ---------------------------------------------------------------
// deterministic plan execution (add-deterministic-plan-execution):
// the plan card's steps are validated write-tool calls; the chip runs
// them in plain TypeScript — the model plans, the harness builds.

export const PLAN_TOOLS = ["addNode", "configureNode", "connectNode", "removeNode", "removeEdge"];

export interface PlanIssue {
  step: number;
  error: string;
}

// parse the presented plan card: each step must be a tool call; prose
// steps (no schema-shaped arguments) are marked and refused at validation
export function parsePlanSteps(raw: unknown): PlanStep[] {
  const list = Array.isArray(raw) ? raw : [];
  return list.map((item: any, idx: number) => {
    const args = item?.arguments;
    const usable = !!args && typeof args === "object" && !Array.isArray(args);
    return {
      n: Number(item?.n ?? idx + 1),
      tool: String(item?.tool ?? item?.action ?? "").trim(),
      arguments: usable ? { ...(args as Record<string, unknown>) } : {},
      detail: item?.detail !== undefined ? String(item.detail) : undefined,
      prose: !usable,
    };
  });
}

// whole-plan validation BEFORE the first write: unknown classes, dangling
// configure/connect targets (neither a plan-created symbol nor an existing
// design id). Port validation rides the connect tool itself (step failure).
export function validatePlanSteps(steps: PlanStep[]): PlanIssue[] {
  let catalog: string[] = [];
  let existing: string[] = [];
  let existingEdges: string[] = [];
  try {
    catalog = (useDesignOps().getCatalog().classnames ?? []).map((c: any) =>
      String(typeof c === "string" ? c : (c?.classname ?? c?.id ?? c))
    );
    const st = useDesignOps().getState();
    existing = (st.nodes ?? []).map((n: { id: unknown }) => String(n.id));
    existingEdges = (st.edges ?? []).map((e: { id: unknown }) => String(e.id));
  } catch {
    /* serverless/no sink: catalog and design unknown — nothing to validate against */
  }
  const created: string[] = [];
  const issues: PlanIssue[] = [];
  for (const st of steps) {
    if (st.prose || !PLAN_TOOLS.includes(String(st.tool ?? ""))) {
      issues.push({
        step: st.n,
        error:
          "no usable tool call — a step must be addNode/configureNode/connectNode/removeNode with schema-shaped arguments",
      });
      continue;
    }
    const a = (st.arguments ?? {}) as Record<string, unknown>;
    if (st.tool === "addNode") {
      const type = String(a.type ?? "").trim();
      if (catalog.length > 0 && !catalog.includes(type)) {
        issues.push({ step: st.n, error: `unknown node class "${type}"` });
      }
      created.push(String(a.name ?? `step-${st.n}`));
    } else if (st.tool === "configureNode") {
      const id = String(a.id ?? "");
      if (!created.includes(id) && !existing.includes(id)) {
        issues.push({
          step: st.n,
          error: `configureNode targets "${id}" — no earlier step creates it and no such design node exists`,
        });
      }
    } else if (st.tool === "removeNode") {
      const id = String(a.id ?? "");
      if (!created.includes(id) && !existing.includes(id)) {
        issues.push({
          step: st.n,
          error: `removeNode targets "${id}" — no earlier step creates it and no such design node exists`,
        });
      }
    } else if (st.tool === "removeEdge") {
      // by id from getState, or by endpoint pair (endpoints must exist)
      const id = String(a.id ?? "");
      const from = String(a.from ?? "");
      const to = String(a.to ?? "");
      if (id !== "") {
        if (!existingEdges.includes(id)) {
          issues.push({
            step: st.n,
            error: `removeEdge targets "${id}" — no such design edge exists`,
          });
        }
      } else {
        for (const e of ["from", "to"]) {
          const v = String(a[e] ?? "");
          if (!created.includes(v) && !existing.includes(v)) {
            issues.push({
              step: st.n,
              error: `removeEdge endpoint "${v}" — no earlier step creates it and no such design node exists`,
            });
          }
        }
        if (
          !issues.some((i) => i.step === st.n) &&
          from === "" && to === ""
        ) {
          issues.push({
            step: st.n,
            error: "removeEdge needs an edge id or a from/to node pair",
          });
        }
      }
    } else {
      for (const e of ["from", "to"]) {
        const v = String(a[e] ?? "");
        if (!created.includes(v) && !existing.includes(v)) {
          issues.push({
            step: st.n,
            error: `connectNode endpoint "${v}" — no earlier step creates it and no such design node exists`,
          });
        }
      }
    }
  }
  return issues;
}

export interface PlanIssue {
  step: number;
  error: string;
}

export const useAgent = defineStore("agent", {
  state: () => ({
    messages: [] as ChatMessage[],
    nextId: 1,
    running: false,
    proxyState: "unknown" as ProxyState,
    model: "",
    provider: "",
    // ms timestamp while a run waits on the model — the pane renders an
    // honest "waiting on model … Ns" hint from it (owner request after the
    // silent 180 s deepinfra stall, 2026-12-15)
    runStartedAt: 0,
    // write gate: flips true when the user approves a presented plan card;
    // pendingPlan blocks direct writes mid-presentation
    planApproved: false,
    pendingPlan: false,
    // try flavor of the approval (add-try-plan-and-loader-label): the
    // user pressed "Ausprobieren" — the same gate flips, the assistant
    // treats the canvas as the reviewer afterwards
    tryApproved: false,
    // coverage harness (fix-dataset-coverage-gaps): the latest get_dataset
    // answer of the run — "all of X" plans must cover every resource; the
    // nudge counter bounds the re-plan rounds; the harness enumeration
    // search uses the user's own text
    coverage: null as { title: string; urls: string[]; dist: DatasetResource[] } | null,
    coverageNudges: 0,
    // dataset discovery lock (add-dataset-discovery-lock): the accepted
    // selection card's resource set — search is refused while locked, the
    // detail answers from the cached envelope, coverage binds to the urls
    datasetLock: null as DatasetLock | null,
    // staging enforcement (apply-discovery addition): a get_dataset answer
    // in THIS run arms the selection requirement — a plan presented in the
    // same run hides and the model re-asks with the selection envelope
    discoveryStaged: false,
    stagingNudges: 0,
    lastUserText: "",
    // "all of X" intent (fix-dataset-coverage-gaps): the user message asks
    // for ALL files/groups of a dataset — the harness then enforces the
    // enumeration + full-coverage plan deterministically
    coverageIntent: false,
    stepBudgetUsed: 0 as number | null,
    lastError: "",
    statusDirty: false,
    lastJournalLen: 0,
    stopRequested: false,
    runController: null as AbortController | null,
    greeted: false,
    budgetTruncated: false,
  }),
  getters: {
    empty: (s) => s.messages.length === 0,
  },
  actions: {
    reset() {
      // full pane-session reset (agent-pane-reset-scope-chips): an
      // in-flight run aborts first (stop semantics), then the conversation
      // and every run/discipline state return to fresh-pane defaults
      if (this.runController) {
        try {
          this.runController.abort();
        } catch {
          /* controller already gone — nothing to stop */
        }
        this.runController = null;
      }
      this.messages = [];
      this.running = false;
      this.stopRequested = false;
      this.planApproved = false;
      this.pendingPlan = false;
      this.tryApproved = false;
      this.stepBudgetUsed = null;
      this.lastError = "";
      this.proxyState = "unknown";
      this.greeted = false;
      this.budgetTruncated = false;
      this.statusDirty = false;
      this.lastJournalLen = 0;
      this.datasetLock = null;
      // the shared selection tray rides the pane lifecycle (decouple-
      // agent-and-search): a pane reset clears BOTH surfaces
      clearStandaloneSelection();
      this.mirrorLock();
    },

    // discovery lock (add-dataset-discovery-lock): the user pressed the
    // lock chip on a selection card — store the resource set as the run
    // contract. Discovery-only: no write gate flips, nothing on the canvas.
    lockDataset(selection: unknown): boolean {
      const s = (selection ?? {}) as Partial<DatasetSelection>;
      const dist = Array.isArray(s.resources)
        ? (s.resources as DatasetResource[]).filter((r) => typeof r?.url === "string" && r.url !== "")
        : [];
      if (dist.length === 0 || !s.id) return false;
      return this.lockDatasetSelections([s]);
    },

    // shared selection contract (decouple-agent-and-search): ONE lock over
    // the standalone selection (agent's discovery lock = every selected
    // dataset's resource urls); per-dataset cached envelopes serve locked
    // detail reads; urls/dist are the flattened union so the refusal /
    // coverage guards run over the whole selection unchanged
    lockDatasetSelections(selections: unknown[]): boolean {
      const entries: DatasetLockEntry[] = [];
      for (const sel of selections as Array<Partial<DatasetSelection> & { package?: string }>) {
        const id = String(sel?.id ?? sel?.package ?? "");
        const dist = Array.isArray(sel?.resources)
          ? (sel.resources as DatasetResource[]).filter((r) => typeof r?.url === "string" && r.url !== "")
          : [];
        if (dist.length === 0 || !id) continue;
        const portal = String(sel?.portal ?? "");
        const title = String(sel?.title ?? id) || id;
        entries.push({
          id,
          portal,
          title,
          urls: dist.map((d) => d.url),
          dist,
          envelope: {
            portal,
            id,
            title,
            total: dist.length,
            from: 0,
            count: dist.length,
            resources: datasetResourceLines(dist),
            distributions: dist,
          },
        });
      }
      if (entries.length === 0) return false;
      const dist = entries.flatMap((e) => e.dist);
      const urls = [...new Set(entries.flatMap((e) => e.urls))];
      const title =
        entries.length === 1
          ? entries[0].title
          : `${entries.length} datasets: ${entries
              .slice(0, 3)
              .map((e) => e.title)
              .join(" | ")}${entries.length > 3 ? " ..." : ""}`;
      const lock: DatasetLock = {
        id: entries[0].id,
        portal: entries[0].portal,
        title,
        urls,
        dist,
        envelope: entries[0].envelope,
        entries,
      };
      this.datasetLock = lock;
      this.mirrorLock();
      return true;
    },

    unlockDataset() {
      this.datasetLock = null;
      clearStandaloneSelection();
      this.mirrorLock();
    },

    // the tool executes read the lock WITHOUT importing this store
    // (circular import) — every mutation walks through here
    mirrorLock() {
      const l = this.datasetLock;
      const bridge: DiscoveryLockBridge | null = l
        ? {
            id: l.id,
            portal: l.portal,
            title: l.title,
            urls: l.urls,
            envelope: l.envelope,
            // v2: per-dataset cached envelopes (decouple-agent-and-search)
            entries: l.entries,
          }
        : null;
      setDiscoveryLock(bridge);
    },

    // proactivity probe (drawer open): a bare OPTIONS to the relay; flips
    // the pane out of its untested state before the first message so the
    // user sees reachability (spec: degradation states are honest)
    async probe(): Promise<void> {
      if (this.proxyState === "up") return;
      try {
        const r = await fetch(`${proxyBase()}/php/agentChat.php`, {
          method: "OPTIONS",
        });
        this.proxyState = r.ok ? "up" : "down";
      } catch {
        this.proxyState = "down";
      }
    },

    push(m: Partial<ChatMessage> & { role: AgentRole; content: string }): ChatMessage {
      const msg: ChatMessage = {
        id: this.nextId++,
        at: Date.now(),
        ...m,
      } as ChatMessage;
      this.messages.push(msg);
      return msg;
    },

    lastAssistant(): ChatMessage | null {
      for (let i = this.messages.length - 1; i >= 0; i--) {
        if (this.messages[i].role === "assistant") return this.messages[i];
      }
      return null;
    },

    approvePlan() {
      this.planApproved = true;
      this.pendingPlan = false;
    },

    tryApprove() {
      // "Ausprobieren" chip (add-try-plan-and-loader-label): the SAME
      // write gate flips; the canvas is the reviewer afterwards — the
      // flag only marks the flavor for trace/plan rendering + prompts
      this.approvePlan();
      this.tryApproved = true;
    },

    // deterministic plan execution (add-deterministic-plan-execution):
    // the chip runs the validated tool-call steps in plain TypeScript —
    // NO model call and NO discovery call during execution; one trace
    // chip per step, stop at the first failure, one summary message
    async executePlanCard(rawPlan: unknown, tryFlavor = false): Promise<void> {
      if (this.running) return;
      if (tryFlavor) this.tryApprove();
      else this.approvePlan();
      const steps = parsePlanSteps(rawPlan);
      const issues = validatePlanSteps(steps);
      if (issues.length > 0) {
        this.push({
          role: "assistant",
          content:
            "Plan refused before any write:\n" +
            issues.map((i) => `- step ${i.step}: ${i.error}`).join("\n"),
        });
        return;
      }
      const trace: TraceEntry[] = [];
      let applied = 0;
      let failed: { n: number; tool: string; error: string } | null = null;
      const idMap: Record<string, string> = {};
      for (const st of steps) {
        const args = { ...(st.arguments ?? {}) } as Record<string, unknown>;
        if (st.tool === "configureNode") {
          args.id = idMap[String(args.id ?? "")] ?? String(args.id);
        }
        if (st.tool === "connectNode") {
          args.from = idMap[String(args.from ?? "")] ?? String(args.from);
          args.to = idMap[String(args.to ?? "")] ?? String(args.to);
        }
        if (st.tool === "removeNode") {
          // a removal may target a node an earlier plan step created
          // (symbol name) or an existing design node (real id)
          args.id = idMap[String(args.id ?? "")] ?? String(args.id);
        }
        if (st.tool === "removeEdge" && (args.from || args.to)) {
          if (args.from !== undefined && args.from !== null) {
            args.from = idMap[String(args.from ?? "")] ?? String(args.from);
          }
          if (args.to !== undefined && args.to !== null) {
            args.to = idMap[String(args.to ?? "")] ?? String(args.to);
          }
        }
        const tool = String(st.tool ?? "");
        const outcome = await executeTool(tool, args, {
          actor: "agent",
          writeAllowed: true,
        });
        trace.push({
          tool,
          label: `${tool} — step ${st.n}`,
          detail: JSON.stringify(args).slice(0, DATASET_NOTES_CUT),
          ok: outcome.ok,
          at: Date.now(),
        });
        if (!outcome.ok) {
          failed = {
            n: st.n,
            tool,
            error: String((outcome as { error?: unknown }).error ?? "unknown"),
          };
          break;
        }
        applied++;
        if (st.tool === "addNode") {
          const symbolic = String(
            (st.arguments ?? {}).name ?? `step-${st.n}`
          );
          const realId = String(
            (outcome.result as { id?: unknown })?.id ?? ""
          );
          if (realId) idMap[symbolic] = realId;
        }
      }
      const summary = failed
        ? `Plan stopped at step ${failed.n} (${failed.tool}): ${failed.error} — ${applied} step(s) applied; send corrections as a message.`
        : `Plan executed: ${applied} step(s) applied — review on the canvas; corrections as messages.`;
      this.push({ role: "assistant", content: summary, trace });
    },

    // history trim for the next request: system + last N turns with tool
    // payloads dropped once they leave the window
    trimmedHistory(prompt: AgentPrompts): ChatMessage[] {
      const keep = prompt.config.historyTurns * 2 + RUN_LOOP_HISTORY_WINDOW_PAD;
      const tail = this.messages.slice(-keep);
      let replaced = 0;
      const out = tail.map((m) =>
        m.role === "tool" && m.id < this.nextId - keep
          ? (replaced++, { ...m, content: "(older tool result trimmed)" })
          : m
      );
      if (replaced > 0) {
        capLog("src/services/agent.ts trimmedHistory (out-of-window tool result)", {
          historyTurns: String(prompt.config.historyTurns),
          replaced: replaced,
        });
      }
      return out;
    },

    // execute tagged tool calls from small models; failures land as trace
    // entries and become repair context in the next round. Repeats of
    // deterministic reads are refused via the same guard state the native
    // loop uses (passed in from the run). Returns the number of consecutive
    // failures at the END of the batch (for the caller's tool-error cap).
    async runExtractedCalls(
      extracted: ExtractedCall[],
      trace: TraceEntry[],
      prompt: AgentPrompts,
      writeState: { writeAllowed: boolean; planApproved: () => boolean; writes: { direct: number } },
      repeatState?: { lastSig: string; count: number },
      loop?: {
        state: LoopGuardState;
        limits: { maxNoProgressWrites: number; maxStateCycles: number };
        cycleStop: boolean;
      }
    ): Promise<number> {
      let consec = 0;
      // per-turn caps as in the native path (reads up to the configured
      // cap, writes one per turn); refusals inside this batch never
      // consume a cap slot
      const readCap = Math.max(1, Number(prompt.config.maxReadCallsPerTurn ?? 3));
      const readLimit = Math.max(
        1,
        Number(prompt.config.maxUnchangedReads ?? 4)
      );
      let unchangedReads = 0;
      let executedReads = 0;
      let executedWrites = 0;
      for (const c of extracted) {
        const isWrite = ["addNode", "configureNode", "connectNode", "removeNode", "removeEdge"].includes(c.tool);
        const canWrite = writeState.writeAllowed && (isWrite ? writeState.writes.direct === 0 : true);
        if (isWrite ? executedWrites >= 1 : executedReads >= readCap) {
          trace.push({
            tool: c.tool,
            label: `${c.tool} — turn cap`,
            detail: JSON.stringify(c.arguments).slice(0, DATASET_NOTES_CUT),
            ok: false,
            at: Date.now(),
          });
          continue;
        }
        if (repeatState) {
          const verdict = repeatGuard(repeatState, JSON.stringify([c.tool, c.arguments]), isWrite);
          if (verdict.skip) {
            trace.push({
              tool: c.tool,
              label: `${c.tool} — repeat refused`,
              detail: JSON.stringify(c.arguments).slice(0, DATASET_NOTES_CUT),
              ok: false,
              at: Date.now(),
            });
            consec++;
            continue;
          }
        }
        if (isWrite && loop) {
          const stale = writeGate(loop.state, loop.limits);
          if (!stale.allow) {
            trace.push({
              tool: c.tool,
              label: `${c.tool} — loop refused`,
              detail: JSON.stringify(c.arguments).slice(0, DATASET_NOTES_CUT),
              ok: false,
              at: Date.now(),
            });
            consec++;
            continue;
          }
        }
        const loopBefore = isWrite && loop
          ? designFingerprint(useDesignOps().getState())
          : "";
        const toolCtx: ToolContext = { actor: "agent", writeAllowed: canWrite };
        // cap bookkeeping counts executed attempts (refusals continue
        // before this point without consuming a slot)
        if (isWrite) executedWrites++; else executedReads++;
        if (!isWrite && (c.tool === "getState" || c.tool === "getPreview")) {
          if (unchangedReads >= readLimit) {
            trace.push({
              tool: c.tool,
              label: `${c.tool} — unchanged read refused`,
              detail: JSON.stringify(c.arguments).slice(0, MISC_PLAN_DETAIL_CUT),
              ok: false,
              at: Date.now(),
            });
            continue;
          }
          unchangedReads++;
        }
        const outcome = await executeTool(c.tool, c.arguments, toolCtx);
        if (outcome.ok && WRITE_TOOLS.has(c.tool)) unchangedReads = 0;
        const cErr = outcome.ok ? "" : String(outcome.error ?? "");
        if (/^contractRefused:/.test(cErr)) {
          trace.push({
            tool: c.tool,
            label: `getCatalog — contract cached`,
            detail: JSON.stringify(c.arguments).slice(0, MISC_PLAN_DETAIL_CUT),
            ok: false,
            at: Date.now(),
          });
        }
        // discovery lock refusal (add-dataset-discovery-lock): the trace
        // names the lock instead of quoting the raw marker
        if (/^discoveryLocked/.test(cErr)) {
          trace.push({
            tool: c.tool,
            label: `${c.tool} — discovery locked`,
            detail: JSON.stringify(c.arguments).slice(0, DATASET_NOTES_CUT),
            ok: false,
            at: Date.now(),
          });
        }
        // coverage capture (fix-dataset-coverage-gaps): the latest
        // get_dataset answer pins the dataset's full resource list —
        // same-title answers (later count pages) union into the pin
        if (c.tool === "get_dataset" && outcome.ok) {
          const res = (outcome as { result?: { title?: unknown; distributions?: unknown } }).result;
          const dist = Array.isArray(res?.distributions) ? (res.distributions as DatasetResource[]) : [];
          this.$state.coverage = mergeDatasetCoverage(
            this.$state.coverage,
            String(res?.title ?? "dataset"),
            dist
          );
          this.discoveryStaged = true;
        }
        let loopNote = "";
        if (isWrite && loop && outcome.ok) {
          const step = progressStep(
            loop.state,
            loopBefore,
            designFingerprint(useDesignOps().getState()),
            loop.limits
          );
          if (step.noProgress) {
            loopNote =
              " (NOTE: this write did not change the design — read getState before configuring again)";
          }
          if (step.cycle) {
            loop.cycleStop = true;
            trace.push({
              tool: c.tool,
              label: `${c.tool} — oscillation stop`,
              detail: JSON.stringify(c.arguments).slice(0, DATASET_NOTES_CUT),
              ok: false,
              at: Date.now(),
            });
            continue;
          }
        }
        consec = outcome.ok ? 0 : consec + 1;
        if (outcome.ok && isWrite) {
          this.statusDirty = true;
          if (!writeState.planApproved()) writeState.writes.direct++;
        }
        if (outcome.ok && c.tool === "addNode") {
          const hint = recipeHintMessage(String((c.arguments as any)?.type ?? ""));
          if (hint) {
            this.push({
              role: "user",
              content: hint,
              hidden: true,
            } as Partial<ChatMessage> as any);
          }
        }
        if (outcome.ok && WRITE_TOOLS.has(c.tool)) this.statusDirty = true;
        const label =
          prompt.texts.traceLabels[c.tool] ??
          c.tool;
        // live marker (add-govdata-remote-search): a portal-live search
        // result badges its total hit count on the trace chip, so the user
        // sees "N (live)" without relying on the model restating it
        let liveBadge = "";
        if (outcome.ok && c.tool === "search_datasets") {
          const r: any = outcome.result;
          const rows = Array.isArray(r) ? r : (r?.results ?? []);
          const first: any = rows[0];
          if (first?.search === "portal-live") {
            const n = !Array.isArray(r) && r?.total != null ? r.total : rows.length;
            liveBadge = ` · ${n} (live)`;
          }
        }
        trace.push({
          tool: c.tool,
          label: outcome.ok
            ? (liveBadge !== ""
                ? `${label}${liveBadge}`
                : traceLiveSuffix(label, outcome.result))
            : `${label} — ${translateToolError(prompt, outcome.error ?? "")}`.slice(0, DATASET_NOTES_CUT),
          detail: JSON.stringify(c.arguments).slice(0, DATASET_NOTES_CUT),
          ok: outcome.ok,
          at: Date.now(),
        });
        const errText = outcome.ok ? "" : String(outcome.error ?? "");
        if (outcome.ok) {
          this.push({
            role: "tool",
            content: JSON.stringify(outcome.result) + loopNote,
            toolName: c.tool,
          } as Partial<ChatMessage> as any);
          const toolMsg: any = this.messages[this.messages.length - 1];
          toolMsg.__wire = true;
        } else if (/unknown tool/i.test(errText)) {
          // recoverable notice on the tagged path as well: the flattened
          // wire message names the registered tools (native anchored path
          // refuses with the same template)
          this.push({
            role: "tool",
            content:
              "ERROR: " +
              String(prompt.texts.unknownTool ?? "")
                .replace("{name}", c.tool)
                .replace("{tools}", getTools().map((t) => t.name).join(", ")),
            toolName: c.tool,
          } as Partial<ChatMessage> as any);
          const toolMsg: any = this.messages[this.messages.length - 1];
          toolMsg.__wire = true;
        }
      }
      return consec;
    },

    // wire assembly shared by both run modes: system (+optional extra
    // instruction), tool payloads complete (count-bounded, never
    // mid-text truncated), oldest entries dropped until the context
    // estimate fits the budget — trimming instead of stopping.
    // Every wire re-states the CURRENT design ids (state anchor): trimmed
    // history must never leave the model assuming ids that no longer hold.
    buildWire(prompt: AgentPrompts, extraSystem?: string): Array<Record<string, unknown>> {
      // answer language rides the system prompt (fixed by the app setting,
      // filled by the loader — no per-question interpretation)
      const answerLang = String(prompt.texts.answerLanguage ?? "");
      const base = answerLang ? `${prompt.system}\n${answerLang}` : prompt.system;
      const systemContent = extraSystem ? `${base}\n${extraSystem}` : base;
      const anchor = this.stateAnchor(prompt);
      const catalog = this.catalogAnchor(prompt);
      const filterLine = this.filterAnchor(prompt);
      const system = [{
        role: "system",
        content:
          `${systemContent}\n${[anchor, filterLine, catalog].filter(Boolean).join("\n")}`.trimEnd(),
      }];
      // drop the deterministic greeting only — after a pane reset the
      // conversation may start with the user's own turn, which must stay
      let hist = this.wireContents(this.trimmedHistory(prompt));
      if (
        hist.length > 0 &&
        hist[0].role === "assistant" &&
        hist[0].content === prompt.texts.greeting
      ) {
        hist = hist.slice(1);
      }
      const size = (arr: Array<Record<string, unknown>>) => JSON.stringify(arr).length;
      const limit = prompt.config.maxChars;
      const histBefore = hist.length;
      while (size([...system, ...hist]) > limit && hist.length > 1) {
        hist = hist.slice(1);
      }
      if (histBefore !== hist.length) {
        capLog("src/services/agent.ts buildWire (oldest-history drop)", {
          maxChars: limit,
          wireChars: size([...system, ...hist]),
          msgsBefore: histBefore,
          msgsAfter: hist.length,
        });
      }
      return [...system, ...hist];
    },

    // compact live node/edge digest for the wire (from the designOps sink,
    // so stale addNode results trimmed out of history cannot mislead the
    // model into building phantom ids like N10..N12 — live test 2026-12-12)
    stateAnchor(prompt: AgentPrompts): string {
      try {
        const st = useDesignOps().getState();
        if (st.nodes.length === 0 && st.edges.length === 0) return "";
        if (st.nodes.length > RUN_LOOP_STATE_ANCHOR_SLICE || st.edges.length > RUN_LOOP_STATE_ANCHOR_SLICE) {
          capLog("src/services/agent.ts stateAnchor (digest slice)", {
            cap: String(RUN_LOOP_STATE_ANCHOR_SLICE),
            nodes: st.nodes.length,
            edges: st.edges.length,
          });
        }
        const nodes = st.nodes
          .map((n) => `${n.id} ${n.classname}`)
          .slice(0, RUN_LOOP_STATE_ANCHOR_SLICE)
          .join(", ");
        const edges = st.edges
          .map((e) => `${e.from}->${e.to}${e.toPort ? ":" + e.toPort : ""}`)
          .slice(0, RUN_LOOP_STATE_ANCHOR_SLICE)
          .join(", ");
        return `${prompt.texts.stateAnchor} ${nodes || "-"} | ${edges || "-"}`;
      } catch {
        return ""; // no sink (serverless): nothing to anchor
      }
    },

    // ONE bounded line when facet chips are active (add-faceted-dataset-search):
    // the model must acknowledge the scope in its answers — injected
    // filters make the search deterministic regardless of model behavior,
    // this line makes it VISIBLE to the model without an extra round-trip;
    // wording rides prompts.texts.filterAnchor (locale files only)
    filterAnchor(prompt: AgentPrompts): string {
      try {
        const f = searchFilters();
        const parts: string[] = [];
        if (f.state.scope === "genesis") parts.push("scope=genesis");
        else if (f.state.scope === "govdata") parts.push("scope=govdata (live)");
        if (f.state.portal) parts.push(`portal=${f.state.portal}`);
        if (f.state.locations.length) parts.push(`locations=${f.state.locations.join("|")}`);
        if (f.state.groups.length) parts.push(`groups=${f.state.groups.join("|")}`);
        if (parts.length === 0) return "";
        return `${prompt.texts.filterAnchor} ${parts.join(", ")}`;
      } catch {
        return "";
      }
    },

    // catalog pre-warm (owner request 2026-12-12): the node type digest
    // rides the SYSTEM content of every request, so the FIRST query can be
    // planned without inventory narration or a getCatalog round-trip.
    // Live finding 2026-12-19 (story-tpKa1 verification run): the buried
    // fixed 24-entry slice hid the last catalog classes (selrows, selvalues,
    // dfmath, bagofwords, randomgen, realtime) — the model planed them as
    // "non-existent". Now the anchor carries EVERY class under a character
    // budget (overflow drops from the END, never a fixed count; the fn: bound
    // keeps 30 implemented classes around ~17k chars, far under the 30000-char
    // tool cap and the anchor rides the SYSTEM content, not a tool result)
    catalogAnchor(prompt: AgentPrompts): string {
      try {
        const cat = useDesignOps().getCatalog();
        if (!cat.classnames.length) return "";
        const anchorCap = CATALOG_ANCHOR_CAP;
        const lines: string[] = [];
        let total = prompt.texts.catalogAnchor.length;
        for (const c of cat.classnames) {
          const line = catalogLine(c);
          if (total + line.length + 1 > anchorCap) break;
          lines.push(line);
          total += line.length + 1;
        }
        if (lines.length < cat.classnames.length) {
          capLog("src/services/agent.ts catalogAnchor (line cap)", {
            anchorCap: anchorCap,
            classesTotal: cat.classnames.length,
            classesKept: lines.length,
          });
        }
        return `${prompt.texts.catalogAnchor}\n${lines.join("\n")}`;
      } catch {
        return "";
      }
    },

    wireContents(history: ChatMessage[]): Array<Record<string, unknown>> {
      return history
        .filter(
          (m) =>
            !(m as any).capNote && // display-only cap alerts never ride the wire
            !(m as any).__superseded && // replaced state snapshots
            (m.role !== "tool" || (m as any).__wire)
        )
        .map((m) => {
          const wire: Record<string, unknown> = { role: m.role, content: m.content };
          if (m.role === "assistant") {
            const toolCalls = (m as any).wireToolCalls;
            if (toolCalls) wire.tool_calls = toolCalls;
          }
          if (m.role === "tool") {
            if (m.toolCallId) {
              // native path: anchored to the assistant's tool_calls
              wire.tool_call_id = m.toolCallId;
              wire.name = m.toolName;
            } else {
              // tagged-path result (extracted from model text): no native
              // anchor exists — relay as user context so providers with
              // strict tool-message validation accept the history (the
              // budget trimming keeps the whole conversation bounded; the
              // payload itself stays complete)
              return {
                role: "user",
                content: `[tool result ${m.toolName ?? ""}] ${String(m.content)}`,
              };
            }
          }
          return wire;
        });
    },

    // user stop (pane Stop button): flag + abort the pending relay call —
    // a hung backend (90 s hosted timeouts) must be interruptible
    stop() {
      if (!this.running) return;
      this.stopRequested = true;
      this.runController?.abort();
    },

    // instant greeting after app load / login (valid token, pane mounted):
    // deterministic locale text, NO model round-trip (catalog pre-warmed)
    greet(locale: "de" | "en" = "de"): boolean {
      if (this.greeted || !this.empty) return false;
      this.push({ role: "assistant", content: agentPrompts(locale).texts.greeting });
      this.greeted = true;
      return true;
    },

    // ---------------- the loop ----------------
    // story capture of the assistant's TEXTUAL output (owner request
    // 2026-12-16: the story editor records what the model SAID, not its
    // chips/cards/plan cards — call only at model-text push sites, never
    // for canned UI texts); failures must never break the loop
    async recordReply(text: unknown): Promise<void> {
      const s = String(text ?? "").trim();
      if (s === "") return;
      try {
        const { UserStore } = await import("@/services/UserStore");
        UserStore().addAgentReply(s);
      } catch {
        /* persistence out of scope */
      }
    },

    async send(userText: string, locale: "de" | "en" = "en"): Promise<void> {
      if (this.running) return;
      const prompt = agentPrompts(locale);
      // cap-debug alerts (owner 2026-12-21: alert always when capped,
      // with the exact code line + clip settings, riding the config.ini
      // [DEBUG] debug flag echoed by the relay). Pane-ONCE per site: the
      // notes are display-only (capNote, never on the model wire) and
      // repeats land in the run-end summary instead of flooding the pane
      // (live finding: one getCatalog build clipped ~30 classes and the
      // on-wire notes fed the model's injection-style confusion)
      capResetRun();
      setCapSink((site, detail) => {
        this.push({
          role: "assistant",
          content: `[cap] ${site} — ${detail}`,
          capNote: true,
        } as Partial<ChatMessage> as any);
      });
      this.push({ role: "user", content: userText });
      this.lastUserText = userText;
      noteUserUrls(userText);
      try {
        // story (agentTasks): every user query lands in the session story
        const { UserStore } = await import("@/services/UserStore");
        UserStore().addAgentTask(userText);
      } catch {
        /* store unavailable (persistence out of scope) */
      }
      this.running = true;
      this.runStartedAt = Date.now();
      this.lastError = "";
      // coverage harness (fix-dataset-coverage-gaps): the picked/enumerated
      // dataset STAYS pinned across runs (the card pick enumerates it, a
      // later "alle Dateien" instruction arms the contract on it); only
      // reset() clears the coverage. Each run re-arms the intent from its
      // own user text; the nudge budget is per run.
      this.lastUserText = userText;
      this.coverageIntent = /(^|\W)(alle|all)\W/i.test(userText);
      // discovery lock (add-dataset-discovery-lock): a USER-instructed
      // re-search unlocks BEFORE the first model turn so the search
      // executes without a refusal round-trip; discovery only clears.
      if (this.datasetLock && reSearchInstruction(userText)) {
        this.unlockDataset();
      }
      // staging enforcement (apply-discovery addition) re-arms per run
      this.discoveryStaged = false;
      this.stagingNudges = 0;

      // login gate: reachable servers still need a user token — surface the
      // login affordance message instead of a silent 401
      const { UserStore } = await import("@/services/UserStore");
      if (!UserStore().exists()) {
        // reachable-but-logged-out: guidance, reachability untouched (the
        // probe() answer is the honest source for the pane state)
        this.push({ role: "assistant", content: prompt.texts.loginNeeded });
        this.running = false;
        return;
      }

      // context: system + trimmed history (wire-level below)
      const trace: TraceEntry[] = [];
      this.budgetTruncated = false;
      let steps = 0;
      let useTools = true; // flips off when the backend rejects tool payloads
      this.stopRequested = false;
      const runController = new AbortController();
      this.runController = runController;
      const repairCap = RUN_LOOP_CONSECUTIVE_TOOL_ERROR_CAP; // unusable tool calls tolerated before stopping
      let repairs = 0;
      // state-refresh fingerprint (per run; updated after every turn)
      let lastDesignFingerprint = "";
      let stNow: DesignState | null = null;
      // unchanged-design read budget (per RUN; a write resets, reduce-agent-
      // read-redundancy) + per-class contract refusal from the prompts
      const readLimit = Math.max(1, Number(prompt.config.maxUnchangedReads ?? 4));
      let unchangedReads = 0;
      const toolErrorCap = RUN_LOOP_CONSECUTIVE_TOOL_ERROR_CAP; // consecutive failed tool calls before an
                              // honest stop (the live test replay loop)
      let consecErrors = 0;
      const repeatState = { lastSig: "", count: 0 }; // read-repeat guard
      // write-loop guard (change add-agent-loop-guard): fingerprints around
      // writes; unchanged designs count, oscillations stop the run
      const loopLimits = {
        maxNoProgressWrites: Number(prompt.config.maxNoProgressWrites ?? 3),
        maxStateCycles: Number(prompt.config.maxStateCycles ?? 1),
      };
      const loopState: LoopGuardState = { noopWrites: 0, cycles: 0, memory: [] };
      const runLoop: {
        state: LoopGuardState;
        limits: { maxNoProgressWrites: number; maxStateCycles: number };
        cycleStop: boolean;
      } = { state: loopState, limits: loopLimits, cycleStop: false };
      // per-run contract cache reset (a NEW run may re-fetch after history
      // eviction dropped the entry)
      resetReadBudget();
      const journal = useJournal();
      if (journal.entries.length !== this.lastJournalLen) {
        // manual or agent design changes since the last request
        this.statusDirty = true;
        this.lastJournalLen = journal.entries.length;
      }
      // write policy (spec): multi-step builds need an APPROVED plan card;
      // a single direct op is allowed — the SECOND write in an unapproved
      // run is refused (live test: uninvited auto-connect after addNode)
      const ctxWriteAllowed = (): boolean => this.planApproved || !this.pendingPlan;
      const writes = { direct: 0 };
      const writeAllowedNow = (): boolean =>
        this.planApproved || (!this.pendingPlan && writes.direct === 0);
      let planReminded = false;
      let stopNoted = false;
      // trace attribution: each message must only carry the trace entries
      // produced SINCE the previous push — passing the shared array by
      // reference made every earlier chip row re-render with the full
      // accumulated set (owner live report 2026-12-14: 4 identical chip
      // groups stacked)
      let traceShown = 0;
      const traceSlice = (): TraceEntry[] => {
        const part = trace.slice(traceShown);
        traceShown = trace.length;
        return part;
      };
      const pushStopNote = () => {
        if (stopNoted) return;
        stopNoted = true;
        this.push({ role: "assistant", content: prompt.texts.stopNote, trace: traceSlice() });
      };

      try {
        while (steps < prompt.config.maxSteps && !this.stopRequested) {
          steps++;
          this.stepBudgetUsed = steps;
          // stage injection (dead-config fix, harness record 2026-12-13):
          // per-stage instructions rode the wire only when the loop knew
          // the stage. The build stage retired with the deterministic
          // executor (add-deterministic-plan-execution): the chip runs the
          // plan in plain TypeScript, so every model run is a planning or
          // correction run — no build stage text exists any more.
          // harness-aware state refresh (reduce-agent-read-redundancy):
          // user canvas edits are async — a design delta (journal length or
          // fingerprint drift vs the previous turn) injects ONE hidden slim
          // state snapshot into the next wire and resets the unchanged-read
          // counter, so the model never re-reads a design it was just shown
          stNow = null;
          try {
            stNow = useDesignOps().getState();
          } catch {
            /* no sink (serverless/test): nothing to refresh */
          }
          if (stNow && (stNow.nodes.length > 0 || stNow.edges.length > 0)) {
            // the empty design is the session baseline: NO snapshot for it
            // (2026-12-22 live finding: every fresh session pushed a useless
            // empty-state [design changed] message)
            const fpNow = designFingerprint(stNow);
            if (fpNow !== lastDesignFingerprint) {
              lastDesignFingerprint = fpNow;
              unchangedReads = 0;
              // only ONE snapshot rides the conversation: the new one
              // REPLACES the previous (owner: "provide the new state once")
              for (let i = this.messages.length - 1; i >= 0; i--) {
                const pi = this.messages[i];
                if ((pi as any).__designSnapshot) (pi as any).__wire = false;
                if ((pi as any).role === "user" && String(pi.content).startsWith("[design changed]")) {
                  (pi as any).__superseded = true;
                }
              }
              this.push({
                role: "user",
                content:
                  "[design changed] Current pipeline state: " +
                  JSON.stringify(
                    getStateForModel(stNow as unknown as { nodes: Array<Record<string, unknown>>; edges: unknown[] })
                  ),
                hidden: true,
                __designSnapshot: true,
              } as Partial<ChatMessage> as any);
            }
          }
          const wire = this.buildWire(
            prompt,
            useTools ? undefined : prompt.texts.textOnlyNote
          );
          const body: Record<string, unknown> = {
            messages: wire,
            temperature: prompt.config.temperature ?? 0.2,
            ...(prompt.config.seed !== undefined ? { seed: prompt.config.seed } : {}),
          };
          if (useTools) body.tools = openAITools();
          if (this.statusDirty) {
            try {
              const st = useDesignOps().getState();
              body.debugStatus = { nodes: st.nodes, edges: st.edges }; // no data rows
            } catch {
              /* no sink (serverless) — skip the attachment */
            }
            this.statusDirty = false;
          }

          const res = await callProxy(body, runController.signal);
          if (this.stopRequested) {
            // aborted while waiting for the (possibly slow) backend
            pushStopNote();
            break;
          }
          if (res.status === "ok") {
            // fallback visibility (owner request 2026-12-15): the proxy may
            // answer with model_altN after the primary died — say so instead
            // of silently swapping the badge
            if (this.model !== "" && res.model !== this.model) {
              this.push({
                role: "assistant",
                content: String(prompt.texts.modelSwitched ?? "").replace("{model}", String(res.model ?? "")),
                trace: traceSlice(),
              });
            }
            this.proxyState = "up";
            this.model = res.model;
            this.provider = res.provider;
            // latch the cap-debug gate from the relay's [DEBUG] echo
            setCapDebug(Boolean((res as { debug?: unknown }).debug));
          } else if (isTransientBackendError(String(res.error ?? "")) && (res.code ?? 0) !== 0) {
            // relay reachable, MODEL busy/timeout (its own retries exhausted):
            // honest busy-pause — no pointless second 90 s tools-flip retry
            this.proxyState = "up";
            this.lastError = res.error;
            this.push({ role: "assistant", content: prompt.texts.backendBusy, trace: traceSlice() });
            break;
          } else if (useTools) {
            // upstream servers without tool support (or with picky tool
            // templates — llama.cpp, older Ollama model templates) refuse
            // the whole request: retry the run once WITHOUT native tools
            // (strict-JSON/tagged handling below) instead of blaming the
            // proxy or stopping the run
            console.log("agent: tools refused upstream, retrying without:", res.error);
            this.lastError = res.error;
            useTools = false;
            continue;
          } else {
            // degradation / no provider (spec)
            this.proxyState = "down";
            this.lastError = res.error;
            this.push({ role: "assistant", content: prompt.texts.noServer, trace: traceSlice() });
            break;
          }

          const msg = res.message ?? {};
          if (backendFailureInMessage(msg.content)) {
            // HTTP-200-with-failure wrapper (hosted model busy): keep the
            // junk out of history, pause honestly (relay is up)
            this.proxyState = "up";
            this.lastError = String(msg.content ?? "");
            this.push({ role: "assistant", content: prompt.texts.backendBusy, trace: traceSlice() });
            break;
          }
          // ---- native tool-calling path
          if (useTools && Array.isArray(msg.tool_calls) && msg.tool_calls.length > 0) {
            // per-round ownership: the assistant message gets its OWN trace
            // array up front, this round's tool results append into it —
            // chips appear live on the right turn, never on earlier turns
            // (shared-reference bug: every earlier chip row re-rendered with
            // the full accumulated set — 4 identical chip groups stacked)
            const roundTrace: TraceEntry[] = [];
            this.push({
              role: "assistant",
              content: msg.content ?? "",
              trace: roundTrace,
            });
            await this.recordReply(msg.content);
            // record the tool call shape for the next wire round-trip
            const lastAssistant: any = this.messages[this.messages.length - 1];
            lastAssistant.__wire = true;
            lastAssistant.wireToolCalls = msg.tool_calls;

            // per-turn call caps (improve-agent-mistral-loop-english-
            // prompts): read tools execute up to the configured read cap in
            // one turn (mistral salvo behavior stops wasting model turns);
            // writes stay one-per-turn and plan-gated; every cap-refused
            // call gets the actionable skip note + a wire answer so the
            // next turn can re-issue it (relay [skipped] repair as backstop)
            const readCap = Math.max(1, Number(prompt.config.maxReadCallsPerTurn ?? 3));
            let executedReads = 0;
            let executedWrites = 0;
            for (const call of msg.tool_calls) {
              const name = call?.function?.name ?? "";
              let args: Record<string, unknown> = {};
              try {
                args = typeof call?.function?.arguments === "string"
                  ? JSON.parse(call.function.arguments)
                  : (call?.function?.arguments ?? {});
              } catch {
                args = {};
              }
              const pushTool = (content: string) => {
                this.push({
                  role: "tool",
                  content,
                  toolCallId: call?.id,
                  toolName: name,
                } as Partial<ChatMessage> as any);
                (this.messages[this.messages.length - 1] as any).__wire = true;
              };
              const isWrite = WRITE_TOOLS.has(name);
              if (isWrite ? executedWrites >= 1 : executedReads >= readCap) {
                pushTool(
                  String(prompt.texts.skipNote ?? "").replace("{name}", name || "<unnamed>")
                );
                roundTrace.push({
                  tool: name,
                  label: `${name} — turn cap`,
                  detail: JSON.stringify(args).slice(0, DATASET_NOTES_CUT),
                  ok: false,
                  at: Date.now(),
                });
                continue;
              }
              const sig = JSON.stringify([name, args]);
              const verdict = repeatGuard(
                repeatState,
                sig,
                isWrite
              );
              if (verdict.skip) {
                // same deterministic read repeated identically — refuse
                // without executing (counts into the honest-stop budget)
                pushTool(`ERROR: ${name} ${verdict.error}`);
                consecErrors++;
                journal.lastError = verdict.error ?? "";
                roundTrace.push({
                  tool: name,
                  label: `${name} — repeat refused`,
                  detail: JSON.stringify(args).slice(0, DATASET_NOTES_CUT),
                  ok: false,
                  at: Date.now(),
                });
                continue;
              }
              if (isWrite) {
                const stale = writeGate(runLoop.state, runLoop.limits);
                if (!stale.allow) {
                  pushTool(`ERROR: ${stale.error}`);
                  consecErrors++;
                  journal.lastError = stale.error ?? "";
                  roundTrace.push({
                    tool: name,
                    label: `${name} — loop refused`,
                    detail: JSON.stringify(args).slice(0, DATASET_NOTES_CUT),
                    ok: false,
                    at: Date.now(),
                  });
                  continue;
                }
              }
              const loopBefore = isWrite
                ? designFingerprint(useDesignOps().getState())
                : "";
              let loopNote = "";
              const toolCtx: ToolContext = {
                actor: "agent",
                writeAllowed: isWrite ? (ctxWriteAllowed() && writeAllowedNow()) : true,
              };
              // cap bookkeeping counts executed attempts (repeat/write-gate
              // refusals above continue without consuming a slot)
              if (isWrite) executedWrites++; else executedReads++;
              // unchanged-design read budget (reduce-agent-read-redundancy):
              // getState/getPreview with NO write in between get refused
              // beyond the configured budget; ANY successful write resets
              if (!isWrite && (name === "getState" || name === "getPreview")) {
                if (unchangedReads >= readLimit) {
                  pushTool(
                    String(prompt.texts.storeUnchanged ?? "")
                  );
                  roundTrace.push({
                    tool: name,
                    label: `${name} — unchanged read refused`,
                    detail: JSON.stringify(args).slice(0, MISC_PLAN_DETAIL_CUT),
                    ok: false,
                    at: Date.now(),
                  });
                  continue;
                }
                unchangedReads++;
              }
              const outcome = await executeTool(name, args, toolCtx);
              if (outcome.ok && WRITE_TOOLS.has(name)) unchangedReads = 0;
              if (name === "get_dataset" && outcome.ok) {
                const res = (outcome as { result?: { title?: unknown; distributions?: unknown } }).result;
                const dist = Array.isArray(res?.distributions)
                  ? (res.distributions as DatasetResource[])
                  : [];
                this.$state.coverage = mergeDatasetCoverage(
                  this.$state.coverage,
                  String(res?.title ?? "dataset"),
                  dist
                );
                this.discoveryStaged = true;
              }
              if (isWrite && outcome.ok) {
                const step = progressStep(
                  runLoop.state,
                  loopBefore,
                  designFingerprint(useDesignOps().getState()),
                  runLoop.limits
                );
                if (step.noProgress) {
                  loopNote =
                    " (NOTE: this write did not change the design — read getState before configuring again)";
                }
                if (step.cycle) {
                  runLoop.cycleStop = true;
                  pushTool(
                    "ERROR: design state oscillation detected (an earlier design state returned) — the run stops here."
                  );
                  roundTrace.push({
                    tool: name,
                    label: `${name} — oscillation stop`,
                    detail: JSON.stringify(args).slice(0, DATASET_NOTES_CUT),
                    ok: false,
                    at: Date.now(),
                  });
                  journal.lastError = "oscillating writes without design progress";
                  continue;
                }
              }
              if (outcome.ok && isWrite && !this.planApproved) writes.direct++;
              if (outcome.ok && name === "addNode") {
                const hint = recipeHintMessage(String((args as any).type ?? ""));
                if (hint) {
                  this.push({
                    role: "user",
                    content: hint,
                    hidden: true,
                  } as Partial<ChatMessage> as any);
                }
              }
              if (
                !outcome.ok &&
                String(outcome.error ?? "").includes("needs an approved plan") &&
                !this.planApproved &&
                !this.pendingPlan
              ) {
                // teach the fix once: a TEXTUAL plan never unlocks the gate —
                // the model must present the plan card (JSON envelope)
                if (!planReminded) {
                  planReminded = true;
                  this.push({
                    role: "user",
                    content: prompt.texts.planReminder,
                    hidden: true,
                  } as Partial<ChatMessage> as any);
                }
              }
              if (outcome.ok && WRITE_TOOLS.has(name)) this.statusDirty = true;
              consecErrors = outcome.ok ? 0 : consecErrors + 1;
              // unknown tool names get the registered-name template so a
              // small model (mistral: `get_state` for `getState`) can
              // self-correct in the same run (spec: recoverable notices)
              const execError = outcome.ok ? "" : String(outcome.error ?? "");
              const toolError = /unknown tool/i.test(execError)
                ? String(prompt.texts.unknownTool ?? "")
                    .replace("{name}", name)
                    .replace("{tools}", getTools().map((t) => t.name).join(", "))
                : translateToolError(prompt, execError);
              const label =
                prompt.texts.traceLabels[name] ??
                prompt.texts.traceLabels[name.replace(/^(add|configure|connect|remove)/, (m0: string) => m0.toLowerCase())] ??
                name;
              roundTrace.push({
                tool: name,
                label: outcome.ok ? traceLiveSuffix(label, outcome.result) : `${label} — ${toolError}`.slice(0, DATASET_NOTES_CUT),
                detail: JSON.stringify(args).slice(0, DATASET_NOTES_CUT),
                ok: outcome.ok,
                at: Date.now(),
              });
              journal.lastError = outcome.ok ? "" : execError;
              pushTool(
                outcome.ok
                  ? JSON.stringify(outcome.result) + loopNote
                  : `ERROR: ${toolError}`
              );
            }
            if (runLoop.cycleStop) {
              // honest early stop on oscillating writes (the loop guard)
              this.push({ role: "assistant", content: prompt.texts.loopStop });
              break;
            }
            if (consecErrors >= toolErrorCap) {
              // honest early stop: this failure loop (live test: repeated
              // addNode + failing configureNode while ids drifted) would
              // otherwise burn the whole step budget rebuilding — the note
              // needs no chips of its own (they sit on the round's message)
              this.push({ role: "assistant", content: prompt.texts.toolErrorStop });
              break;
            }
            lastDesignFingerprint = designFingerprint(useDesignOps().getState());
            continue; // next round with the tool results
          }

          // ---- text answer: tagged tool calls from small models first
          const extracted = extractToolCalls(msg.content ?? "");
          if (extracted.calls.length > 0) {
            // per-round ownership as in the native path: the tagged message
            // carries exactly the chips of ITS extracted calls
            const roundTrace: TraceEntry[] = [];
            this.push({ role: "assistant", content: extracted.stripped, trace: roundTrace });
            await this.recordReply(extracted.stripped);
            const trailingErrors = await this.runExtractedCalls(
              extracted.calls,
              roundTrace,
              prompt,
              {
                writeAllowed: ctxWriteAllowed(),
                planApproved: () => this.planApproved,
                writes,
              },
              repeatState,
              runLoop
            );
            consecErrors = trailingErrors;
            if (runLoop.cycleStop) {
              this.push({ role: "assistant", content: prompt.texts.loopStop });
              break;
            }
            if (consecErrors >= toolErrorCap) {
              this.push({ role: "assistant", content: prompt.texts.toolErrorStop });
              break;
            }
            continue; // next round with the tool results
          }
          if (extracted.repairable) {
            // tag envelope present but unusable (e.g. missing tool name):
            // bounded repair rounds — the complaint goes to the model as
            // hidden wire context, the pane only shows the short note
            repairs++;
            if (repairs > repairCap) {
              this.push({ role: "assistant", content: prompt.texts.modelNoise });
              break;
            }
            this.push({ role: "assistant", content: prompt.texts.repairNote });
            this.push({
              role: "user",
              content: "Invalid tool call: the tool name is missing. " + prompt.jsonFallback,
              hidden: true,
            } as Partial<ChatMessage> as any);
            continue;
          }

          // ---- plain message: strict-JSON envelope (cards/plan) or text
          const parsed = this.tryParseEnvelope(msg.content ?? "");
          if (parsed?.plan && this.planApproved && parsed.cards === undefined) {
            // re-presented plan during an APPROVED build = recap, not a
            // gate (harness record 2026-12-13): lay it out for the model
            // and keep executing the remaining steps — the chip approval
            // stands for THIS run (consumed at run end, so a plan
            // presented in a LATER run gets its own chip). Hidden: the
            // model needs the steps, the pane does not (owner live report:
            // repeated visible recap messages read as duplicates)
            const traceCopy = traceSlice();
            this.push({
              role: "assistant",
              content: parsed.reply ?? msg.content ?? "",
              plan: parsed.plan,
              hidden: true,
              trace: traceCopy,
            });
            trace.length = 0;
            traceShown = 0;
            continue;
          }
          if (parsed && parsed.plan && !this.planApproved) {
            this.pendingPlan = true; // presentation turn: writes gated off
          }
          const traceCopy = traceSlice();
          const shown = parsed?.reply ?? msg.content ?? "";
          this.push({
            role: "assistant",
            content: shown,
            cards: parsed?.cards,
            plan: parsed?.plan,
            // discovery selection card (add-dataset-discovery-lock): rides
            // the message for the pane's lock chip; discovery-only, the
            // write gate stays untouched
            selection: parsed?.selection,
            trace: traceCopy,
          });
          // textual part only: cards/plan ride the typed payloads (no chip
          // dumps into the story) — hidden envelopes never capture
          await this.recordReply(parsed?.reply ?? msg.content);
          trace.length = 0;
          traceShown = 0;
          // ---- discovery staging enforcement (add-dataset-discovery-lock,
          // apply-discovery addition) ----
          // THIS run served a dataset detail; the model STILL presented a
          // plan instead of the selection card (live evidence: nano plans
          // after discovery in one iteration). Hide the plan like a recap
          // and re-ask ONCE with the selection envelope teaching — building
          // waits for the lock chip. After the re-ask the plan passes (the
          // user can still stop the run) so the run cannot stall forever.
          if (
            parsed?.plan &&
            !this.datasetLock &&
            this.discoveryStaged &&
            (this.stagingNudges ?? 0) < 1
          ) {
            this.$state.stagingNudges = (this.$state.stagingNudges ?? 0) + 1;
            const card = this.lastAssistant();
            if (card && card.plan?.length) card.hidden = true;
            this.pendingPlan = false; // nothing gates on the hidden card
            this.push({
              role: "user",
              hidden: true,
              content: String(prompt.texts.selectionRequired ?? ""),
            } as Partial<ChatMessage> as any);
            continue; // re-present round: the selection envelope
          }
          // ---- plan-coverage harness (fix-dataset-coverage-gaps) ----
          // "all of X" runs must cover EVERY resource of the latest
          // get_dataset answer; a gapped plan gets the hidden teaching +
          // one bounded re-plan round, and the gapped card hides like a
          // recap. After the nudge budget the gaps are reported honestly
          // in the summary instead of silently building a partial set.
          const planUrls: string[] = [];
          for (const st of parsed?.plan ?? []) {
            const a = (st as { arguments?: Record<string, unknown> }).arguments ?? {};
            if (typeof a.url === "string" && a.url !== "") planUrls.push(a.url);
            const cu = (a.currents ?? {}) as Record<string, unknown>;
            if (typeof cu.url === "string" && cu.url !== "") planUrls.push(cu.url);
          }
          // source of the contract urls (add-dataset-discovery-lock): a
          // LOCKED selection card IS the contract — the gate binds to the
          // locked urls and the enumeration fallback is skipped entirely
          const coverage = this.datasetLock
            ? {
                title: this.datasetLock.title,
                urls: this.datasetLock.urls,
                dist: this.datasetLock.dist,
              }
            : (this.$state.coverage as
              | { title: string; urls: string[]; dist: DatasetResource[] }
              | null);
          if (this.$state.coverageIntent && !coverage && (this.$state.coverageNudges ?? 0) < 2) {
            // deterministic enumeration (fix-dataset-coverage-gaps): the
            // HARNESS runs the discovery itself — search_datasets with the
            // user text (the active scope chips merge as for the model),
            // then get_dataset on the top candidate as ONE full page (the
            // numeric hard cap) — and feeds the compact envelope back as
            // the planning contract (the harness keeps track, not the
            // model's memory; no verbatim counts in the teaching)
            this.$state.coverageNudges = (this.$state.coverageNudges ?? 0) + 1;
            const card = this.lastAssistant();
            if (card && card.plan?.length) card.hidden = true;
            let enumerated: { title: string; urls: string[]; dist: DatasetResource[] } | null = null;
            try {
              const search = await executeTool(
                "search_datasets",
                { query: this.lastUserText?.slice(0, DATASET_NOTES_CUT) ?? "" },
                { actor: "agent", writeAllowed: false }
              );
              const rows = ((search as { result?: unknown }).result ?? []) as Array<{
                datasetId?: unknown; title?: unknown;
              }>;
              const top = rows.find((row) => String(row?.datasetId ?? "") !== "");
              if (top) {
                const detail = await executeTool(
                  "get_dataset",
                  { id: String(top.datasetId), from: 0, count: RUN_LOOP_CONSECUTIVE_TOOL_ERROR_CAP },
                  { actor: "agent", writeAllowed: false }
                );
                const res = (detail as { result?: unknown }).result as
                  | { title?: unknown; distributions?: DatasetResource[] }
                  | undefined;
                const dist = Array.isArray(res?.distributions) ? (res.distributions as DatasetResource[]) : [];
                if (dist.some((d) => d.url !== "")) {
                  enumerated = {
                    title: String(top.title ?? top.datasetId),
                    urls: dist.map((d) => d.url).filter((u) => u !== ""),
                    dist,
                  };
                }
              }
            } catch {
              /* enumeration is best-effort — the model keeps its own path */
            }
            if (enumerated) {
              this.$state.coverage = enumerated;
              this.push({
                role: "assistant",
                hidden: true,
                content: String(prompt.texts.harnessEnumerated ?? "").replace(
                  "{resources}",
                  datasetResourceLines(enumerated.dist).join("\n")
                ),
              });
              continue; // re-plan round with the enumerated resources
            }
            this.push({
              role: "assistant",
              hidden: true,
              content: String(prompt.texts.coverageContract ?? ""),
            });
            continue; // enumeration round
          }
          if (this.$state.coverageIntent && !coverage) {
            // enforcement exhausted: end honestly instead of building a
            // partial/wrong set
            this.push({
              role: "assistant",
              content: String(prompt.texts.coverageExhausted ?? ""),
            });
            break;
          }
          if (coverage && this.coverageIntent) {
            // the enforcement is INTENT-GATED (2026-12-21 live finding):
            // the pin persists across runs so a LATER "alle Dateien"
            // instruction can use it — but a plan in an UNRELATED run
            // (e.g. "gesamtstadt: stadtteile summieren" over existing
            // loaders) must never be gapped/stopped by the leftover pin
            const missing = coverage.urls.filter((u) => !planUrls.includes(u));
            if (missing.length > 0 && this.$state.coverageNudges < 2) {
              this.$state.coverageNudges += 1;
              // the gapped card hides like a recap — the re-plan round
              // presents the complete card; the teaching rides the SAME
              // compact envelope lines the tool result used (no verbatim
              // counts, complete urls)
              const card = this.lastAssistant();
              if (card && card.plan?.length) card.hidden = true;
              const missingDist = coverage.dist.filter((d) => !planUrls.includes(d.url));
              const missingLines = missingDist.length > 0
                ? datasetResourceLines(missingDist).join("\n")
                : missing.join("\n");
              this.push({
                role: "assistant",
                hidden: true,
                content: String(prompt.texts.planIncomplete ?? "").replace(
                  "{resources}",
                  missingLines
                ),
              });
              continue; // re-plan round
            }
            if (missing.length > 0) {
              this.push({
                role: "assistant",
                content: String(prompt.texts.coverageGapStop ?? ""),
              });
            }
          }
          break; // presentation turn ends the run
        }
        if (this.stopRequested) {
          pushStopNote();
        }
        if (steps >= prompt.config.maxSteps) {
          // NO chat message: the pane footer carries a short marker only
          // when a run was truly truncated (owner: drop the annoying note)
          this.budgetTruncated = true;
          capLog("src/services/agent.ts budgetStop (step budget)", {
            maxSteps: prompt.config.maxSteps,
            stepsUsed: steps,
          });
        }
      } finally {
        this.runController = null;
        this.running = false;
        this.runStartedAt = 0;
        this.stopRequested = false;
        // the chip approval is consumed by THIS run (owner live report
        // 2026-12-13: a second plan presented later showed no chip and
        // textual approval built directly on the leftover approval): the
        // NEXT plan needs its own chip, and mid-run re-presented cards stay
        // recaps of THIS run only
        this.planApproved = false;
        // cap-debug run summary: one line for the suppressed repeat alerts
        const repeats = capSuppressedRepeats();
        if (repeats > 0) {
          this.push({
            role: "assistant",
            content:
              `[cap] run summary: ${repeats} repeat alert(s) at ` +
              `${capSuppressedSites()} site(s) suppressed in the pane — ` +
              "console.warn carries every occurrence.",
            capNote: true,
          } as Partial<ChatMessage> as any);
        }
      }
    },

    // markdown fences around JSON ("```json {…} ```") are common model
    // output — unwrap before envelope parsing (live test: the plan card
    // arrived fenced and never rendered). Small models also add PROSE
    // around the fenced card ("Hier ist der Plan: ```json {...} ```") —
    // extract a fenced JSON block from anywhere in the content, preferrably
    // the whole-string fence (harness record 2026-12-13).
    stripJsonFence(content: string): string {
      const s = content.trim();
      const whole = s.match(/^```[a-zA-Z]*\s*([\s\S]*?)\s*```$/);
      if (whole) return whole[1].trim();
      const blocks = s.match(/```[a-zA-Z]*\s*([\s\S]*?)\s*```/g) ?? [];
      for (const b of blocks) {
        const inner = b.replace(/^```[a-zA-Z]*\s*/, "").replace(/\s*```$/, "").trim();
        if (inner.startsWith("{")) return inner;
      }
      return s;
    },

    tryParseEnvelope(content: string): { reply?: string; cards?: DatasetCard[]; plan?: PlanStep[]; selection?: DatasetSelection } | null {
      const s = extractJsonCandidate(this.stripJsonFence(content));
      if (!s.startsWith("{")) return null;
      try {
        const d = JSON.parse(s);
        if (typeof d.reply === "string") {
          return { reply: d.reply, cards: d.cards, plan: d.plan, selection: d.selection };
        }
        return null;
      } catch {
        return null;
      }
    },

    // strict-JSON action fallback for text-only backends: request one
    // action, validate, one repair round on malformed JSON
    async sendJsonFallback(userText: string, locale: "de" | "en" = "en"): Promise<void> {
      if (this.running) return;
      const prompt = agentPrompts(locale);
      capResetRun();
      setCapSink((site, detail) => {
        this.push({
          role: "assistant",
          content: `[cap] ${site} — ${detail}`,
          capNote: true,
        } as Partial<ChatMessage> as any);
      });
      this.push({ role: "user", content: userText });
      this.lastUserText = userText;
      noteUserUrls(userText);
      const { UserStore } = await import("@/services/UserStore");
      if (!UserStore().exists()) {
        this.push({ role: "assistant", content: prompt.texts.loginNeeded });
        return;
      }
      this.running = true;
      const trace: TraceEntry[] = [];
      // same slicing rule as the main loop: a message carries only the
      // trace entries produced since the previous push
      let traceShown = 0;
      const traceSlice = (): TraceEntry[] => {
        const part = trace.slice(traceShown);
        traceShown = trace.length;
        return part;
      };
      const repeatState = { lastSig: "", count: 0 };
      const writesForFallback = { direct: 0 };
      this.stopRequested = false;
      const runController = new AbortController();
      this.runController = runController;
      let stopNoted = false;
      try {
        for (let step = 0; step < prompt.config.maxSteps && !this.stopRequested; step++) {
          const wire = this.buildWire(prompt, prompt.jsonFallback);
          const res = await callProxy(
            {
              messages: wire,
              temperature: prompt.config.temperature ?? 0.2,
              ...(prompt.config.seed !== undefined ? { seed: prompt.config.seed } : {}),
            },
            runController.signal
          );
          if (this.stopRequested) {
            if (!stopNoted) {
              stopNoted = true;
              this.push({ role: "assistant", content: prompt.texts.stopNote, trace: traceSlice() });
            }
            break;
          }
          if (res.status !== "ok") {
            if (isTransientBackendError(String(res.error ?? "")) && (res.code ?? 0) !== 0) {
              this.proxyState = "up";
              this.lastError = res.error;
              this.push({ role: "assistant", content: prompt.texts.backendBusy, trace: traceSlice() });
              break;
            }
            this.proxyState = "down";
            this.push({ role: "assistant", content: prompt.texts.noServer, trace: traceSlice() });
            break;
          }
          this.proxyState = "up";
          this.model = res.model;
          this.provider = res.provider;
          const content = String(res.message?.content ?? "");
          if (backendFailureInMessage(content)) {
            this.lastError = content;
            this.push({ role: "assistant", content: prompt.texts.backendBusy, trace: traceSlice() });
            break;
          }
          const parsed = this.tryParseEnvelope(content);
          const extractedTxt = extractToolCalls(content);
          const action = (() => {
            if (extractedTxt.calls.length > 0) {
              return {
                tool: extractedTxt.calls[0].tool,
                arguments: extractedTxt.calls[0].arguments,
              };
            }
            if (parsed) return null;
            try {
              const d = JSON.parse(extractJsonCandidate(this.stripJsonFence(content)));
              return d?.action && typeof d.action.tool === "string" ? d.action : null;
            } catch {
              return null;
            }
          })();
          if (!action) {
            // reply envelope (or malformed with a reply-less payload): one
            // repair round asking again in JSON, else show raw text
            const show = parsed?.reply ?? content;
            this.push({
              role: "assistant",
              content: show,
              cards: parsed?.cards,
              plan: parsed?.plan,
              selection: parsed?.selection,
              trace: traceSlice(),
            });
            await this.recordReply(show);
            break;
          }
          const verdict = repeatGuard(
            repeatState,
            JSON.stringify([String(action.tool), action.arguments ?? {}]),
            WRITE_TOOLS.has(String(action.tool))
          );
          if (verdict.skip) {
            trace.push({
              tool: String(action.tool),
              label: `${String(action.tool)} — repeat refused`,
              detail: JSON.stringify(action.arguments ?? {}).slice(0, DATASET_NOTES_CUT),
              ok: false,
              at: Date.now(),
            });
            this.push({
              role: "user",
              content: `ERROR: ${verdict.error}`,
              hidden: true,
            } as Partial<ChatMessage> as any);
            continue;
          }
          const envIsWrite = WRITE_TOOLS.has(String(action.tool));
          const envCanWrite = envIsWrite
            ? (this.planApproved || (!this.pendingPlan && writesForFallback.direct === 0))
            : true;
          const toolCtx: ToolContext = { actor: "agent", writeAllowed: envCanWrite };
          const outcome = await executeTool(String(action.tool), action.arguments ?? {}, toolCtx);
          if (action.tool === "get_dataset" && outcome.ok) {
            const res = (outcome as { result?: { title?: unknown; distributions?: unknown } }).result;
            const dist = Array.isArray(res?.distributions) ? (res.distributions as DatasetResource[]) : [];
            this.$state.coverage = mergeDatasetCoverage(
              this.$state.coverage,
              String(res?.title ?? "dataset"),
              dist
            );
            this.discoveryStaged = true;
          }
          if (outcome.ok && envIsWrite && !this.planApproved) writesForFallback.direct++;
          if (outcome.ok && String(action.tool) === "addNode") {
            const hint = recipeHintMessage(String((action.arguments as any)?.type ?? ""));
            if (hint) {
              this.push({
                role: "user",
                content: hint,
                hidden: true,
              } as Partial<ChatMessage> as any);
            }
          }
          trace.push({
            tool: String(action.tool),
            label: outcome.ok ? String(action.tool) : String(action.tool) + "!",
            detail: JSON.stringify(action.arguments ?? {}).slice(0, DATASET_NOTES_CUT),
            ok: outcome.ok,
            at: Date.now(),
          });
          this.push({
            role: "tool",
            content: outcome.ok ? JSON.stringify(outcome.result) : `ERROR: ${outcome.error}`,
            toolName: String(action.tool),
            // no trace on tool messages: the accumulated chips surface once
            // on the final assistant message, not stacked on every result
          } as Partial<ChatMessage> as any);
        }
      } finally {
        this.runController = null;
        this.running = false;
        this.runStartedAt = 0;
        this.stopRequested = false;
        // the chip approval is consumed by THIS run (owner live report
        // 2026-12-13: a second plan presented later showed no chip and
        // textual approval built directly on the leftover approval): the
        // NEXT plan needs its own chip, and mid-run re-presented cards stay
        // recaps of THIS run only
        this.planApproved = false;
        // cap-debug run summary: one line for the suppressed repeat alerts
        const repeats = capSuppressedRepeats();
        if (repeats > 0) {
          this.push({
            role: "assistant",
            content:
              `[cap] run summary: ${repeats} repeat alert(s) at ` +
              `${capSuppressedSites()} site(s) suppressed in the pane — ` +
              "console.warn carries every occurrence.",
            capNote: true,
          } as Partial<ChatMessage> as any);
        }
      }
    },
  },
});
