<script setup lang="ts">
// agent pane (phase 08): collapsible bottom-docked drawer in the workpane —
// scrollable message list, typed cards, per-call trace entries, input,
// undo button, model/tier badge and mode chip. On narrow screens the drawer
// covers the workpane (own screen without leaving the app).
// All labels/prompts come from the prompts JSON loader (spec contract).

import { computed, ref, nextTick, watch, onMounted, onUnmounted } from "vue";
import { useI18n } from "vue-i18n";
import { useAgent, type ChatMessage } from "@/services/agent";
import { useJournal } from "@/services/journal";
import { agentPrompts } from "@/services/agentPrompts";
import { UserStore } from "@/services/UserStore";
import { useRouter } from "vue-router";

const userStore = UserStore();
const agent = useAgent();
const journal = useJournal();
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

const modeChip = computed(() =>
  userStore.expert
    ? locale.value === "de"
      ? "Einzel-Prüfung"
      : "per-step review"
    : locale.value === "de"
      ? "direkt"
      : "direct"
);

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

// proactive reachability probe (stateless relay, no auto chatter)
const onOpen = () => {
  agent.probe();
  scrollBottom();
};
watch(open, (isOpen) => {
  if (isOpen) onOpen();
});

const scrollBottom = () => {
  nextTick(() => {
    listEl.value?.scrollTo({ top: listEl.value.scrollHeight, behavior: "smooth" });
  });
};
watch(() => agent.messages.length, scrollBottom);
watch(() => agent.messages.filter((m) => m.hidden).length, scrollBottom);

// greeting (owner rule): start immediately after app load / login when a
// valid token exists — deterministic locale text, no model round-trip
const tryGreet = () => {
  if (!userStore.exists()) return;
  agent.greet(locale.value === "de" ? "de" : "en");
};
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

// card interactions inject the canned answer as a normal user message
const chooseCard = (index: number) => {
  agent.send(locale.value === "de" ? `Ich nehme Nr. ${index}` : `I take #${index}`, locale.value);
};
const approvePlan = () => {
  agent.approvePlan();
  agent.send(locale.value === "de" ? "Soll ich bauen? Ja, baue den Plan." : "Shall I build it? Yes, build the plan.", locale.value);
};
const goLogin = () => {
  router.push("/login");
};
const undoStep = () => {
  journal.undo("user").then((ok) => {
    if (ok) {
      agent.push({
        role: "assistant",
        content: locale.value === "de" ? "Letzte Änderung zurückgenommen." : "Last change undone.",
      });
    }
  });
};
</script>

<template>
  <section class="agentPane" :class="{ collapsed: !open, fullscreen: open }">
    <header class="agentHead" @click="open = !open">
      <span class="title">
        <font-awesome-icon aria-hidden="true" :icon="['fas', 'robot']" />
        {{ i18n.t("titles.agent.title") }}
      </span>
      <span class="spacer" />
      <span class="badge">{{ badge }}</span>
      <span class="chip">{{ modeChip }}</span>
      <button
        v-if="open"
        class="undoBtn"
        :disabled="agent.running || !journal.canUndo"
        :title="journal.canUndo ? `undo: ${journal.tip?.label ?? ''}` : ''"
        aria-label="undo"
        @click.stop="undoStep"
      >
        <font-awesome-icon aria-hidden="true" :icon="['fas', 'arrow-rotate-left']" />
        <span>
          {{
            locale === "de"
              ? (journal.canUndo ? "Schritt zurück" : "nichts zurückzunehmen")
              : (journal.canUndo ? "Undo step" : "nothing to undo")
          }}
        </span>
      </button>
      <button class="ghost" :aria-label="'toggle'" @click.stop="open = !open">
        {{ open ? "▾" : "▴" }}
      </button>
    </header>

    <div v-if="disabled" class="agentOffline">{{ texts.noServer }}</div>
    <div v-if="needsLogin" class="agentOffline">
      {{ texts.loginNeeded }}
      <button class="ghost" @click="goLogin">
        {{ locale === "de" ? "Anmelden" : "Sign in" }}
      </button>
    </div>

    <div v-if="open" ref="listEl" class="agentList">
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
          <!-- dataset choice cards -->
          <div v-if="m.cards?.length" class="cards">
            <button
              v-for="(c, ci) in m.cards"
              :key="ci"
              class="card"
              :class="{ recommended: c.recommended }"
              @click="chooseCard(ci + 1)"
            >
              <b>{{ c.recommended ? "★ " : "" }}{{ c.title }}</b>
              <span v-if="c.notes">{{ c.notes }}</span>
              <span class="meta">{{ [c.license, c.format, c.portal].filter(Boolean).join(" · ") }}</span>
            </button>
          </div>
          <!-- plan card with approval -->
          <div v-if="m.plan?.length" class="plan">
            <ol>
              <li v-for="s in m.plan" :key="s.n">{{ s.detail }}</li>
            </ol>
            <button v-if="agent.pendingPlan && !agent.planApproved && !agent.running" class="approve" @click="approvePlan">
              {{ locale === "de" ? "Plan freigeben" : "Approve plan" }}
            </button>
          </div>
        </div>
      </template>
      <p v-if="agent.budgetTruncated" class="budget">{{ texts.budgetStop }}</p>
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
.undoBtn {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  font-size: 0.72rem;
  border: 1px solid var(--dc-border);
  border-radius: 999px;
  padding: 0.1rem 0.6rem;
  height: 1.55rem; /* same line height as badge/chip: usable touch target */
  background: transparent;
  color: inherit;
  cursor: pointer;
}
.undoBtn span {
  white-space: nowrap;
}
.undoBtn[disabled] {
  opacity: 0.4;
  cursor: default;
}
.agentOffline {
  padding: 0.4rem 0.8rem;
  font-size: 0.8rem;
  color: #a33;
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
  color: #a33;
  border-color: #a33;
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
.agentInput {
  flex: 0 0 auto;
  display: flex;
  gap: 0.4rem;
  padding: 0.4rem 0.6rem;
  border-top: 1px solid var(--dc-border);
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
