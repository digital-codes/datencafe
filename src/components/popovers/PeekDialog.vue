<template>
  <div v-if="modelValue" class="peek-panel" @click.stop>
    <div class="peek-head">
      <span class="peek-title">{{ title }}</span>
      <button class="peek-close" :aria-label="$t('flow.ctx.remove')" @click="emit('update:modelValue', false)">
        ✕
      </button>
    </div>
    <p v-if="rows.length === 0 || columns.length === 0" class="no-data">
      {{ $t("flow.peek.noData") }}
    </p>
    <div v-else class="peek-scroll">
      <table class="peek-table">
        <thead>
          <tr>
            <th v-for="c in columns" :key="c">{{ c }}</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="(r, i) in rows" :key="i">
            <td v-for="c in columns" :key="c">{{ (r as Record<string, unknown>)[c] }}</td>
          </tr>
        </tbody>
      </table>
      <p class="hint">{{ $t("flow.peek.bounded") }}</p>
    </div>
  </div>
</template>

<script lang="ts" setup>
defineProps<{
  title: string;
  columns: string[];
  rows: Array<Record<string, unknown>>;
}>();

const emit = defineEmits<{ (e: "update:modelValue", v: boolean): void }>();

const modelValue = defineModel<boolean>({ default: false });
</script>

<style scoped>
.peek-panel {
  /* fixed overlay: independent of every anchored dropdown and any
     overflow/stacking ancestor — pages/.flow panes clip absolutely
     positioned children (owner live report 2026-12-13) */
  position: fixed;
  top: 72px;
  right: 16px;
  z-index: var(--z-data-preview);
  max-width: min(560px, calc(100vw - 32px));
  background: var(--va-background-primary, #ffffff);
  border: 1px solid var(--va-background-border, #dee5ef);
  border-radius: 4px;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.18);
  padding: 0.6rem 0.75rem;
}

/* mobile: the panel is trapped in the flow pane's stacking context
   (flowArea gets z-index 2 on <=996px, the tab row sits at plane 5) —
   it can never paint above the tabs, so it moves BELOW them instead */
@media only screen and (max-width: 996px) {
  .peek-panel {
    top: 165px;
  }
}
.peek-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  margin-bottom: 0.4rem;
}
.peek-title {
  font-weight: 600;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.peek-close {
  border: none;
  background: transparent;
  cursor: pointer;
  font-size: 1rem;
  line-height: 1;
  padding: 0.15rem 0.4rem;
}
.peek-scroll {
  max-height: 55vh;
  overflow: auto;
}
.peek-table {
  border-collapse: collapse;
  width: 100%;
  font-size: 0.85rem;
}
.peek-table th,
.peek-table td {
  border: 1px solid var(--va-background-border, #dee5ef);
  padding: 0.25rem 0.5rem;
  text-align: left;
}
.peek-table th {
  background: var(--va-background-element, #f4f8fa);
}
.no-data {
  padding: 0.4rem 0.1rem;
}
.hint {
  margin-top: 0.45rem;
  font-size: 0.75rem;
}
</style>
