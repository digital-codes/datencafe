<script setup lang="ts">
// agent pane (phase 08): collapsible bottom-docked drawer in the workpane —
// scrollable message list, typed cards, per-call trace entries, input,
// undo button, model/tier badge and mode chip. On narrow screens the drawer
// covers the workpane (own screen without leaving the app).
// All labels/prompts come from the prompts JSON loader (spec contract).

import { computed, ref, nextTick, watch, onMounted, onUnmounted } from "vue";
import { useI18n } from "vue-i18n";
import { useAgent, type ChatMessage, type DatasetSelection, groupDatasetCards } from "@/services/agent";
import { agentPrompts } from "@/services/agentPrompts";
import { searchFilters, type ChipOption } from "@/services/searchFilters";
import { datasetResourceLines, fetchFacets } from "@/services/agentTools";
import { UserStore } from "@/services/UserStore";
import { useRouter } from "vue-router";

const userStore = UserStore();
const agent = useAgent();
const i18n = useI18n();
const router = useRouter();

const open = ref(false);
const input = ref("");
const listEl = ref<HTMLElement | null>(null);
const nowTick = ref(Date.now());
let tickTimer: number | null = null;

const locale = computed<"de" | "en">(() =>
  i18n.locale.value.startsWith("de") ? "de" : "en"
);
const texts = computed(() => agentPrompts(locale.value).texts);

// identification: model + tier; "not connected" only after a failed probe
const badge = computed(() => {
  if (disabled.value) {
    return locale.value === "de" ? "nicht verbunden" : "not connected";
  }
  if (!agent.model) return texts.value.connected;
  const tier = userStore.exists() ? userStore.getRole() : "any";
  return `${agent.model} · ${tier}`;
});

// honest gating: the pane only disables on an unreachable proxy; a missing
// login shows the login affordance instead of silently swallowing input
const disabled = computed(() => agent.proxyState === "down");
// wire-only feedback (repair complaints) stays out of the chat view
const visibleMessages = computed(() => agent.messages.filter((m) => !m.hidden));
const needsLogin = computed(() => !disabled.value && !userStore.exists());

// compact trace view: consecutive turns that ran the IDENTICAL tool
// sequence collapse into one chip row with a ×N counter (owner report
// 2026-12-14: repeated addNode/configureNode rows stacked 4×) — the rows
// stay honest (chips, fail-marking, tooltips), only the repetition shrinks
type TraceRow = { chips: NonNullable<ChatMessage["trace"]>; repeats: number };
const traceRows = computed(() => {
  const rows = new Map<string, TraceRow>(); /* key: m.id */
  let lastSig = "";
  let lastRow: TraceRow | null = null;
  let separated = true; // a visible message without chips appeared since the last row
  for (const m of visibleMessages.value) {
    if (m.role === "tool") continue; // tool results carry no chip row
    const tr = m.trace ?? [];
    const sig = tr.map((t) => `${t.label}|${t.ok ? 1 : 0}`).join(";");
    if (tr.length && lastRow && !separated && sig === lastSig) {
      lastRow.repeats += 1;
    } else {
      lastRow = tr.length ? { chips: tr, repeats: 1 } : null;
      lastSig = tr.length ? sig : "";
      if (lastRow) rows.set(String(m.id), lastRow);
    }
    separated = m.role !== "assistant" || tr.length === 0;
  }
  return rows;
});
const traceRowFor = (id: string | number): TraceRow | undefined =>
  traceRows.value.get(String(id));

// proactive reachability probe (stateless relay, no auto chatter) + the
// chip-value bootstrap ride the open event
watch(open, (isOpen) => {
  if (isOpen) {
    agent.probe();
    loadFacets(); // chip values bootstrap: one facets request per session
    scrollBottom();
  }
});

const scrollBottom = () => {
  nextTick(() => {
    listEl.value?.scrollTo({ top: listEl.value.scrollHeight, behavior: "smooth" });
  });
};

// greeting (owner rule): start immediately after app load / login when a
// valid token exists — deterministic locale text, no model round-trip
const tryGreet = () => {
  if (!userStore.exists()) return;
  agent.greet(locale.value === "de" ? "de" : "en");
};
watch(() => agent.messages.length, (len) => {
  scrollBottom();
  if (len === 0) tryGreet();
});
watch(() => agent.messages.filter((m) => m.hidden).length, scrollBottom);
watch(() => userStore.exists(), tryGreet, { immediate: false });
onMounted(() => {
  tryGreet();
  // 1 s tick so the "waiting on model" hint counts while a run hangs on the
  // upstream (owner: one chip then three minutes of silence, 2026-12-15)
  tickTimer = window.setInterval(() => { nowTick.value = Date.now(); }, 1000);
});
onUnmounted(() => { if (tickTimer !== null) window.clearInterval(tickTimer); });

const send = () => {
  const text = input.value.trim();
  if (!text || agent.running) return;
  input.value = "";
  agent.send(text, locale.value);
};

// ------------------------------------------------ facet filter chips ----
// dataset-search change: portal (single-select) + location + group chips
// above the assistant input. Values + counts come from ONE facets request
// per session (agentSearch facets mode; no ANN query, no embedding call).
// Toggling a chip scopes the next search deterministically (agentTools
// injects active filters; explicit tool arguments override chips).
const filters = searchFilters();
interface FacetBag {
  portals: ChipOption[];
  locations: ChipOption[];
  groups: ChipOption[];
}
const facets = ref<FacetBag>({ portals: [], locations: [], groups: [] });
const facetsState = ref<"idle" | "loading" | "ready" | "unavailable">("idle");
let facetsRequested = false;

const loadFacets = async () => {
  if (!userStore.exists() || facetsRequested) return;
  facetsRequested = true;
  facetsState.value = "loading";
  try {
    const f = await fetchFacets();
    const opt = (arr: any): ChipOption[] =>
      (Array.isArray(arr) ? arr : [])
        .filter((e) => e && typeof e.value === "string" && e.value !== "")
        .slice(0, 12)
        .map((e) => ({ value: String(e.value), count: Number(e.count) || 0 }));
    facets.value = {
      portals: opt(f.portals),
      locations: opt(f.locations),
      groups: opt(f.groups),
    };
    facetsState.value = "ready";
  } catch {
    // never fail the pane because of the chip row (spec: disabled/hint state)
    facetsState.value = "unavailable";
  }
};

// structured-data hint: genesis results are tables — the chip has no
// narrowing effect there (spec: genesis stays table-shaped)
const structuredHint = computed(() =>
  filters.state.scope === "genesis"
    ? i18n.t("searchFilters.structuredHintGenesis")
    : i18n.t("searchFilters.structuredHint")
);

const groupName = (slug: string): string =>
  i18n.te(`searchFilters.groups.${slug}`)
    ? i18n.t(`searchFilters.groups.${slug}`)
    : slug;

// grouped dataset cards: sibling resources of ONE dataset render as ONE
// card (variants listed inside) — the model's datasetId field keys the merge
const groupedCards = (m: ChatMessage) => groupDatasetCards(m.cards ?? []);
const cardMeta = (c: ReturnType<typeof groupDatasetCards>[number]): string =>
  [
    c.license,
    c.format,
    c.portal,
    c.location,
  ]
    .filter(Boolean)
    .join(" · ");

const chooseCard = (index: number) => {
  agent.send(locale.value === "de" ? `Ich nehme Nr. ${index}` : `I take #${index}`, locale.value);
};
const approvePlan = (m: { plan?: unknown }) => {
  // deterministic executor (add-deterministic-plan-execution): the chip
  // runs the validated tool-call steps in plain TypeScript — no model
  // call, no discovery call; the summary message lands after the steps
  agent.executePlanCard(m?.plan, false);
};
const tryApprovePlan = (m: { plan?: unknown }) => {
  // "Ausprobieren" flavor: same executor, the canvas is the reviewer
  agent.executePlanCard(m?.plan, true);
};
// dataset selection card (add-dataset-discovery-lock): the lock chip
// stores the resource set as the run contract; a later lock replaces it
const lockSelection = (m: { selection?: unknown }) => {
  agent.lockDataset((m as { selection?: DatasetSelection } | null)?.selection);
};
// one envelope line per resource — the SAME shape as the tool result /
// coverage teaching (agentTools.datasetResourceLines)
const selectionLines = (sel: DatasetSelection): string[] => datasetResourceLines(sel.resources);
const goLogin = () => {
  router.push("/login");
};
</script>

<template>
  <section class="agentPane" :class="{ collapsed: !open, fullscreen: open }">
    <header class="agentHead">
      <button
        class="robotToggle"
        aria-label="Assistenz ein-/ausklappen"
        :title="locale === 'de' ? 'Assistenz ein-/ausklappen' : 'toggle assistant'"
        @click="open = !open"
      >
        <font-awesome-icon aria-hidden="true" :icon="['fas', 'robot']" />
        {{ i18n.t("titles.agent.title") }}
      </button>
      <span class="spacer" />
      <span class="badge">{{ badge }}</span>
    </header>

    <div v-if="disabled" class="agentOffline">{{ texts.noServer }}</div>
    <div v-if="needsLogin" class="agentOffline">
      {{ texts.loginNeeded }}
      <button class="ghost" @click="goLogin">
        {{ locale === "de" ? "Anmelden" : "Sign in" }}
      </button>
    </div>

    <div v-if="open" ref="listEl" class="agentList">
      <!-- locked dataset row (add-dataset-discovery-lock): the accepted
           run contract stays visible with a discard control — discovery
           searches stay refused while it stands; clearing never writes
           the design -->
      <div v-if="agent.datasetLock" class="lockedDataset">
        <span class="lt">{{ agent.datasetLock.title }}</span>
        <span class="meta">
          {{ agent.datasetLock.urls.length }}
          {{ locale === "de" ? "Ressourcen gesperrt" : "resources locked" }}
        </span>
        <button
          class="discard"
          :disabled="agent.running"
          :title="locale === 'de'
            ? 'Sperrung aufheben — der Assistent darf wieder suchen (bei Bedarf neuer Datensatz).'
            : 'Release the lock — the assistant may search again (pick a new dataset if needed).'"
          @click="agent.unlockDataset()"
        >
          {{ locale === "de" ? "Freigeben" : "Release" }}
        </button>
      </div>
      <p v-if="agent.empty" class="placeholder">{{ i18n.t("titles.agent.placeholder") }}</p>
      <template v-for="m in visibleMessages" :key="m.id">
        <!-- trace chips: every tool call / write (educational transparency);
             consecutive identical tool runs collapse into one row + ×N -->
        <div v-if="traceRowFor(m.id)" class="trace">
          <span
            v-for="(t, ti) in traceRowFor(m.id)!.chips"
            :key="ti"
            class="trace-chip"
            :class="{ fail: !t.ok }"
            :title="`${t.tool}: ${t.detail}`"
          >
            {{ t.label }}
          </span>
          <span v-if="traceRowFor(m.id)!.repeats > 1" class="trace-count">
            ×{{ traceRowFor(m.id)!.repeats }}
          </span>
        </div>
        <div v-if="m.role !== 'tool'" class="msg" :class="m.role">
          <div class="body">{{ m.content }}</div>
          <!-- dataset choice cards; sibling resources of ONE dataset are
               merged into a single card (variants inside, spec grouping) -->
          <div v-if="m.cards?.length" class="cards">
            <button
              v-for="(c, ci) in groupedCards(m)"
              :key="ci"
              class="card"
              :class="{ recommended: c.recommended }"
              @click="chooseCard(ci + 1)"
            >
              <b>{{ c.recommended ? "★ " : "" }}{{ c.title }}</b>
              <span v-if="c.notes">{{ c.notes }}</span>
              <span v-if="c.related" class="meta">↔ {{ c.related }} · {{ c.relatedScore?.toFixed?.(2) ?? c.relatedScore }}</span>
              <span class="meta">{{ cardMeta(c) }}</span>
              <span v-if="(c.variantCount ?? 0) > 1" class="meta">
                {{ c.variantCount }} {{ i18n.t("searchFilters.variants") }}: {{ (c.variants ?? []).join(", ") }}
              </span>
              <span v-if="c.dupCount" class="meta">
                {{ c.dupCount }} {{ i18n.t("searchFilters.copied") }}
              </span>
            </button>
          </div>
          <!-- plan card with approval: two chips — "Plan freigeben" (the
               user checked the plan) and "Ausprobieren" (build now, review
               on the canvas; agent-pane-reset-scope-chips follow-up
               add-try-plan-and-loader-label, same write gate) -->
          <div v-if="m.plan?.length" class="plan">
            <ol>
              <li v-for="s in m.plan" :key="s.n">{{ s.detail }}</li>
            </ol>
            <button v-if="agent.pendingPlan && !agent.planApproved && !agent.running" class="approve" @click="approvePlan(m)">
              {{ locale === "de" ? "Plan freigeben" : "Approve plan" }}
            </button>
            <button
              v-if="agent.pendingPlan && !agent.planApproved && !agent.running"
              class="approve try"
              @click="tryApprovePlan(m)"
              :title="locale === 'de'
                ? 'Baut jetzt und du prüfst das Ergebnis auf der Leinwand (Korrekturen danach direkt schreiben).'
                : 'Builds now and you check the result on the canvas (corrections afterwards as regular messages).'"
            >
              {{ locale === "de" ? "Ausprobieren" : "Try it" }}
            </button>
            <span v-if="agent.tryApproved && !agent.pendingPlan" class="tryNote" role="status">
              {{ locale === "de"
                ? "Ausprobiert — Korrekturen einfach als Nachricht schreiben."
                : "Tried — send corrections as regular messages." }}
            </span>
          </div>
          <!-- dataset selection card (add-dataset-discovery-lock): the
               discovery stage's acceptance card — one line per resource,
               lock chip stores the run contract; discovery-only (no write
               gate). Pressing when a different lock stands REPLACES it. -->
          <div v-if="m.selection" class="plan selectionCard">
            <b>{{ m.selection.title }}</b>
            <span class="meta">{{ m.selection.portal }} · {{ m.selection.resources?.length ?? 0 }} resources</span>
            <ol class="selLines">
              <li v-for="(line, li) in selectionLines(m.selection)" :key="li">{{ line }}</li>
            </ol>
            <button v-if="!agent.running" class="approve" @click="lockSelection(m)">
              {{ locale === "de" ? "Datensatz übernehmen" : "Use this dataset" }}
            </button>
          </div>
        </div>
      </template>
      <p v-if="agent.budgetTruncated" class="budget">{{ texts.budgetStop }}</p>
    </div>

    <!-- scope + structured chip row (agent-pane-reset-scope-chips): one
         kategorie chip per search scope ("Portal (aus Datenbank)" =
         indexed corpus, "GovData (live)" = live CKAN, "Genesis" =
         destatis live) + the structured chip + reset. The former live
         toggle, live format/org facet chips and the DB portal facet
         rows are gone (spec: compact chip row). DB location/group
         facet chips stay below. -->
    <div v-if="open" class="agentFilters" role="group" :aria-label="i18n.t('searchFilters.scope')">
      <div class="fgroup">
        <button
          class="fchip"
          :class="{ on: filters.state.scope === 'db' }"
          :disabled="agent.running"
          @click="filters.setScope('db')"
          :title="i18n.t('searchFilters.scopeDbHint')"
        >{{ i18n.t("searchFilters.scopeDb") }}</button>
        <button
          class="fchip"
          :class="{ on: filters.state.scope === 'govdata' }"
          :disabled="agent.running"
          @click="filters.setScope('govdata')"
          :title="i18n.t('searchFilters.scopeGovdataHint')"
        >{{ i18n.t("searchFilters.scopeGovdata") }}</button>
        <button
          class="fchip"
          :class="{ on: filters.state.scope === 'genesis' }"
          :disabled="agent.running"
          @click="filters.setScope('genesis')"
          :title="i18n.t('searchFilters.scopeGenesisHint')"
        >{{ i18n.t("searchFilters.scopeGenesis") }}</button>
        <button
          class="fchip structured"
          :class="{ on: filters.state.structured, noEffect: filters.state.scope === 'genesis' }"
          :disabled="agent.running"
          @click="filters.setStructured(!filters.state.structured)"
          :title="structuredHint"
        >{{ i18n.t("searchFilters.structured") }}</button>
        <button class="fchip reset" @click="filters.clear()">✕ {{ i18n.t("searchFilters.reset") }}</button>
      </div>
      <div v-if="facetsState === 'ready' && facets.locations.length" class="fgroup">
        <span class="flabel">{{ i18n.t("searchFilters.location") }}</span>
        <button
          v-for="l in facets.locations"
          :key="'l' + l.value"
          class="fchip"
          :class="{ on: filters.state.locations.includes(l.value) }"
          @click="filters.toggleLocation(l.value)"
        >{{ l.value }} <small>{{ l.count }}</small></button>
      </div>
      <div v-if="facetsState === 'ready' && facets.groups.length" class="fgroup">
        <span class="flabel">{{ i18n.t("searchFilters.group") }}</span>
        <button
          v-for="g in facets.groups"
          :key="'g' + g.value"
          class="fchip"
          :class="{ on: filters.state.groups.includes(g.value) }"
          @click="filters.toggleGroup(g.value)"
        >{{ groupName(g.value) }} <small>{{ g.count }}</small></button>
      </div>
    </div>

    <div v-if="open" class="agentInput">
      <p v-if="agent.running" class="waitNote" role="status">
        {{
          locale === "de"
            ? "wartet auf Modellantwort …"
            : "waiting on the model …"
        }}
        {{ Math.max(0, Math.floor((nowTick - agent.runStartedAt) / 1000)) }}s
      </p>
      <textarea
        v-model="input"
        rows="2"
        :disabled="agent.running || disabled"
        :placeholder="locale === 'de' ? 'Frag die Assistenz …' : 'Ask the assistant …'"
        @keydown.enter.exact.prevent="send"
      />
      <va-button
        v-if="!agent.running"
        :disabled="disabled || !input.trim()"
        aria-label="send"
        @click="send"
      >
        <font-awesome-icon aria-hidden="true" :icon="['fas', 'paper-plane']" />
      </va-button>
      <va-button v-else :disabled="disabled" aria-label="stop" class="stopBtn" @click="agent.stop()">
        <font-awesome-icon aria-hidden="true" :icon="['fas', 'stop']" />
      </va-button>
    </div>
  </section>
</template>

<style scoped>
.stopBtn {
  color: var(--dc-danger);
}
.agentPane {
  /* overlay drawer pinned to the pane bottom: layout-stable by design —
     it can never push the canvas or grow with the conversation */
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  height: 45vh;
  border-top: 1px solid var(--dc-border);
  background: var(--dc-bg, #fff);
  display: flex;
  flex-direction: column;
  min-height: 0;
  overflow: hidden;
  z-index: var(--z-agent-drawer);
}
@media (max-width: 900px) {
  .agentPane {
    position: fixed;
    inset: auto 0 0 0;
    height: 85vh;
    background: var(--va-background-primary);
    box-shadow: 0 -4px 18px rgba(0, 0, 0, 0.25);
  }
}
.agentPane.collapsed {
  height: 2.4rem;
  cursor: pointer;
}
.agentHead {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.3rem 0.6rem;
  cursor: pointer;
  min-height: 2.4rem;
}
.agentHead .title {
  font-weight: 600;
  font-size: 0.9rem;
}
.agentHead .spacer {
  flex: 1;
}
.badge,
.chip,
.ghost {
  font-size: 0.72rem;
  border: 1px solid var(--dc-border);
  border-radius: 999px;
  padding: 0.05rem 0.5rem;
  background: transparent;
  color: inherit;
}
.ghost {
  cursor: pointer;
}
.ghost[disabled] {
  opacity: 0.4;
  cursor: default;
}
.robotToggle {
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
  background: transparent;
  border: none;
  color: inherit;
  font: inherit;
  cursor: pointer;
  padding: 0.25rem;
}
.agentOffline {
  padding: 0.4rem 0.8rem;
  font-size: 0.8rem;
  color: var(--dc-danger, #a33);
}
.agentList {
  flex: 1 1 auto;
  min-height: 0; /* the ONLY scroll region: the drawer never grows */
  overflow-y: auto;
  padding: 0.3rem 0.8rem;
}
.placeholder,
.budget {
  font-size: 0.8rem;
  opacity: 0.6;
}
.waitNote {
  grid-column: 1 / -1;
  margin: 0 0 0.25rem;
  font-size: 0.8rem;
  opacity: 0.65;
  font-variant-numeric: tabular-nums;
}
.trace {
  display: flex;
  flex-wrap: wrap;
  gap: 0.25rem;
  margin: 0.15rem 0;
}
.trace-chip {
  font-size: 0.68rem;
  border-radius: 999px;
  border: 1px solid var(--dc-border);
  padding: 0 0.45rem;
  opacity: 0.85;
}
.trace-chip.fail {
  color: var(--dc-danger, #a33);
  border-color: var(--dc-danger, #a33);
}
.trace-count {
  font-size: 0.68rem;
  color: var(--dc-text-soft);
  align-self: center;
}
.msg {
  display: flex;
  flex-direction: column;
  margin: 0.3rem 0;
  font-size: 0.85rem;
  white-space: pre-wrap;
}
.msg.user .body {
  align-self: flex-end;
  background: var(--dc-surface-light, #eef);
  border-radius: 8px 8px 2px 8px;
  padding: 0.35rem 0.6rem;
  max-width: 85%;
}
.msg.assistant .body {
  align-self: flex-start;
  border-radius: 8px 8px 8px 2px;
  padding: 0.35rem 0.6rem;
  max-width: 90%;
}
.cards,
.plan {
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
  margin: 0.3rem 0;
  align-self: flex-start;
  max-width: 90%;
}
.card,
.approve {
  text-align: left;
  border: 1px solid var(--dc-border);
  border-radius: 6px;
  background: transparent;
  color: inherit;
  padding: 0.35rem 0.6rem;
  font-size: 0.8rem;
  cursor: pointer;
  display: flex;
  flex-direction: column;
  gap: 0.1rem;
}
.card.recommended {
  border-color: var(--dc-accent, #2f6f4f);
}
.card .meta {
  font-size: 0.68rem;
  opacity: 0.7;
}
.approve {
  align-self: flex-start;
  font-weight: 600;
}
.approve.try {
  font-weight: 500;
  margin-left: 0.4rem;
}
/* dataset selection card + locked row (add-dataset-discovery-lock) */
.selectionCard .selLines {
  margin: 0.2rem 0 0.2rem 1.1rem;
  padding: 0;
  font-size: 0.68rem;
  opacity: 0.85;
  word-break: break-all;
}
.lockedDataset {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  margin: 0.2rem 0 0.4rem 0;
  padding: 0.25rem 0.5rem;
  border: 1px solid var(--dc-border);
  border-radius: 6px;
  font-size: 0.72rem;
  max-width: 90%;
}
.lockedDataset .lt {
  font-weight: 600;
}
.lockedDataset .meta {
  opacity: 0.7;
}
.lockedDataset .discard {
  margin-left: auto;
  border: 1px solid var(--dc-border);
  border-radius: 6px;
  background: transparent;
  color: inherit;
  padding: 0.15rem 0.45rem;
  font-size: 0.68rem;
  cursor: pointer;
}
.tryNote {
  align-self: flex-start;
  font-size: 0.72rem;
  opacity: 0.75;
}
.agentInput {
  flex: 0 0 auto;
  display: flex;
  gap: 0.4rem;
  padding: 0.4rem 0.6rem;
  border-top: 1px solid var(--dc-border);
}
/* facet filter chips (dataset-search change): ONE scrollable row family,
   same chip idiom as the trace chips — no layout push, no new dependency */
.agentFilters {
  flex: 0 0 auto;
  display: flex;
  flex-wrap: wrap;
  gap: 0.3rem 0.9rem;
  padding: 0.4rem 0.6rem;
  border-top: 1px solid var(--dc-border);
  background: var(--dc-surface-light, #fafbfd);
  max-height: 5.6rem;
  overflow-y: auto;
}
.fgroup {
  display: flex;
  flex-wrap: wrap;
  gap: 0.25rem;
  align-items: center;
}
.flabel {
  font-size: 0.62rem;
  text-transform: uppercase;
  letter-spacing: 0.4px;
  color: var(--dc-text-soft, #5b6472);
  margin-right: 0.1rem;
}
.fchip {
  font-size: 0.72rem;
  border: 1px solid var(--dc-border);
  border-radius: 999px;
  padding: 0.05rem 0.55rem;
  background: transparent;
  color: inherit;
  cursor: pointer;
}
.fchip small {
  opacity: 0.7;
  font-size: 0.62rem;
}
.fchip.on {
  background: var(--dc-accent, #2f6f4f);
  border-color: var(--dc-accent, #2f6f4f);
  color: #fff;
}
/* genesis scope: tables only — the structured chip cannot narrow there
   (spec: no-effect state), so it renders dimmed while still tappable */
.fchip.structured.noEffect {
  opacity: 0.55;
}
.fchip.reset {
  opacity: 0.75;
}
.agentInput textarea {
  flex: 1;
  resize: none;
  font: inherit;
  border: 1px solid var(--dc-border);
  border-radius: 6px;
  padding: 0.3rem 0.5rem;
  background: transparent;
  color: inherit;
}
</style>
